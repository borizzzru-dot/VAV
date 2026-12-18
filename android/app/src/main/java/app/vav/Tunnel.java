package app.vav;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.Base64;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/**
 * Свой сервер пользуется самоподписанным сертификатом, а WebView такому не доверяет.
 * Туннель слушает только внутри телефона и пропускает соединение лишь к серверу
 * с тем отпечатком сертификата, что записан в строке подключения.
 */
final class Tunnel {
    private ServerSocket server;
    private String key = "";

    synchronized int open(String host, int port, String fingerprint) throws Exception {
        // тот же сервер уже открыт: порт не меняем, иначе уже работающее соединение потеряет туннель при повторном вызове
        if (server != null && !server.isClosed() && key.equals(host + ":" + port + ":" + fingerprint)) return server.getLocalPort();
        close();
        key = host + ":" + port + ":" + fingerprint;
        X509TrustManager trust = new X509TrustManager() {
            public void checkClientTrusted(X509Certificate[] c, String a) throws CertificateException { throw new CertificateException(); }
            public void checkServerTrusted(X509Certificate[] chain, String a) throws CertificateException {
                try {
                    String got = "sha256/" + Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-256").digest(chain[0].getEncoded()));
                    if (!got.equals(fingerprint)) throw new CertificateException("fingerprint mismatch");
                } catch (java.security.NoSuchAlgorithmException e) { throw new CertificateException(e); }
            }
            public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
        };
        SSLContext context = SSLContext.getInstance("TLS");
        context.init(null, new TrustManager[] { trust }, null);
        ServerSocket s = server = new ServerSocket(0, 16, InetAddress.getByName("127.0.0.1"));
        Thread t = new Thread(() -> {
            while (!s.isClosed()) {
                try {
                    Socket local = s.accept();
                    new Thread(() -> connect(context, host, port, local)).start();
                } catch (Exception e) { return; }
            }
        });
        t.setDaemon(true);
        t.start();
        return s.getLocalPort();
    }

    private void connect(SSLContext context, String host, int port, Socket local) {
        try {
            Socket raw = new Socket();
            raw.connect(new InetSocketAddress(host, port), 10000);
            SSLSocket remote = (SSLSocket) context.getSocketFactory().createSocket(raw, host, port, true);
            remote.startHandshake();
            pipe(local, remote);
            pipe(remote, local);
        } catch (Exception e) {
            quiet(local);
        }
    }

    private void pipe(Socket from, Socket to) {
        Thread t = new Thread(() -> {
            try {
                InputStream in = from.getInputStream();
                OutputStream out = to.getOutputStream();
                byte[] buf = new byte[16384];
                for (int n; (n = in.read(buf)) >= 0; ) { out.write(buf, 0, n); out.flush(); }
            } catch (Exception ignored) {
            } finally {
                quiet(from);
                quiet(to);
            }
        });
        t.setDaemon(true);
        t.start();
    }

    private static void quiet(Socket s) { try { s.close(); } catch (Exception ignored) { } }

    synchronized void close() {
        try { if (server != null) server.close(); } catch (Exception ignored) { }
        server = null;
        key = "";
    }
}
