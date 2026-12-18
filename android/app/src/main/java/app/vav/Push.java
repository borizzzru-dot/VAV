package app.vav;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.PowerManager;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.URL;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.Base64;

import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/**
 * Свой push-канал, как у ntfy, но внутри VAV: служба держит соединение с сервером VAV
 * (отпечаток сертификата проверяется) и просыпается по сигналу собеседника.
 * В сигнале нет ни имени, ни текста: сообщения и звонки по-прежнему идут напрямую между устройствами.
 */
final class Push {
    private static Thread thread;
    private static volatile boolean stop;
    private static String running = "";

    static synchronized void start(Context app) {
        SharedPreferences p = app.getSharedPreferences("vav", Context.MODE_PRIVATE);
        String h = p.getString("push_h", ""), t = p.getString("push_t", "");
        String conf = h + "|" + p.getInt("push_p", 0) + "|" + p.getString("push_f", "") + "|" + p.getString("push_k", "") + "|" + t;
        if (h.isEmpty() || t.isEmpty()) { stop(); return; }
        if (thread != null && thread.isAlive() && conf.equals(running)) return;
        stop();
        running = conf;
        stop = false;
        Context c = app.getApplicationContext();
        thread = new Thread(() -> loop(c, h, p.getInt("push_p", 443), p.getString("push_f", ""), p.getString("push_k", ""), t), "vav-push");
        thread.setDaemon(true);
        thread.start();
    }

    static synchronized void stop() {
        stop = true;
        if (thread != null) thread.interrupt();
        thread = null;
        running = "";
    }

    private static void loop(Context c, String host, int port, String fp, String key, String topic) {
        int wait = 3000;
        while (!stop) {
            try {
                SSLContext ctx = SSLContext.getInstance("TLS");
                ctx.init(null, new TrustManager[] { new X509TrustManager() {
                    public void checkClientTrusted(X509Certificate[] x, String a) throws CertificateException { throw new CertificateException(); }
                    public void checkServerTrusted(X509Certificate[] chain, String a) throws CertificateException {
                        try {
                            String got = "sha256/" + Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-256").digest(chain[0].getEncoded()));
                            if (!got.equals(fp)) throw new CertificateException("fingerprint mismatch");
                        } catch (java.security.NoSuchAlgorithmException e) { throw new CertificateException(e); }
                    }
                    public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
                } }, null);
                HttpsURLConnection con = (HttpsURLConnection) new URL("https://" + host + ":" + port + "/vav/push?key=" + key + "&t=" + topic).openConnection();
                con.setSSLSocketFactory(ctx.getSocketFactory());
                con.setHostnameVerifier((n, s) -> true); // подлинность сервера держится на отпечатке сертификата
                con.setConnectTimeout(10000);
                con.setReadTimeout(70000); // сервер шлёт отметку каждые 25 с: тишина дольше — связь потеряна
                try (BufferedReader in = new BufferedReader(new InputStreamReader(con.getInputStream(), "UTF-8"))) {
                    wait = 3000;
                    for (String line; !stop && (line = in.readLine()) != null; ) {
                        if (line.startsWith("data:")) wake(c, line.contains("\"call\"") ? "call" : "msg");
                    }
                }
            } catch (Exception e) {
                if (stop) return;
            }
            try { Thread.sleep(wait); } catch (InterruptedException e) { return; }
            wait = Math.min(wait * 2, 60000);
        }
    }

    private static void wake(Context c, String kind) {
        PowerManager.WakeLock w = c.getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "vav:wake");
        w.acquire(15000);
        // приложение открыто и в фокусе: оно само уже на связи
        MainActivity a = MainActivity.instance;
        if (a != null && a.hasWindowFocus()) return;
        Notify.wake(c, "call".equals(kind));
    }
}
