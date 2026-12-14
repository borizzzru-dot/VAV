package app.vav;

import java.nio.charset.StandardCharsets;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** scrypt (RFC 7914) с теми же параметрами, что в программе для компьютера: копии и пароли совместимы. */
final class Scrypt {
    static byte[] derive(String password, byte[] salt) throws Exception {
        return derive(password.getBytes(StandardCharsets.UTF_8), salt, 32768, 8, 1, 32);
    }

    static byte[] derive(byte[] password, byte[] salt, int n, int r, int p, int length) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(password.length == 0 ? new byte[1] : password, "HmacSHA256"));
        byte[] b = pbkdf2(mac, salt, p * 128 * r);
        int words = 32 * r;
        int[] x = new int[words], y = new int[words];
        int[] v = new int[words * n];
        for (int i = 0; i < p; i++) {
            int off = i * 128 * r;
            for (int k = 0; k < words; k++) {
                int q = off + 4 * k;
                x[k] = (b[q] & 255) | (b[q + 1] & 255) << 8 | (b[q + 2] & 255) << 16 | (b[q + 3] & 255) << 24;
            }
            for (int j = 0; j < n; j++) {
                System.arraycopy(x, 0, v, j * words, words);
                mix(x, y, r);
            }
            for (int j = 0; j < n; j++) {
                int at = (x[(2 * r - 1) * 16] & (n - 1)) * words;
                for (int k = 0; k < words; k++) x[k] ^= v[at + k];
                mix(x, y, r);
            }
            for (int k = 0; k < words; k++) {
                int q = off + 4 * k;
                b[q] = (byte) x[k];
                b[q + 1] = (byte) (x[k] >>> 8);
                b[q + 2] = (byte) (x[k] >>> 16);
                b[q + 3] = (byte) (x[k] >>> 24);
            }
        }
        return pbkdf2(mac, b, length);
    }

    private static byte[] pbkdf2(Mac mac, byte[] salt, int length) {
        byte[] out = new byte[length];
        for (int block = 1, at = 0; at < length; block++) {
            mac.update(salt);
            mac.update(new byte[] { (byte) (block >>> 24), (byte) (block >>> 16), (byte) (block >>> 8), (byte) block });
            byte[] u = mac.doFinal();
            int take = Math.min(u.length, length - at);
            System.arraycopy(u, 0, out, at, take);
            at += take;
        }
        return out;
    }

    private static void mix(int[] b, int[] y, int r) {
        int[] x = new int[16], t = new int[16];
        System.arraycopy(b, (2 * r - 1) * 16, x, 0, 16);
        for (int i = 0; i < 2 * r; i++) {
            for (int k = 0; k < 16; k++) x[k] ^= b[i * 16 + k];
            salsa(x, t);
            System.arraycopy(x, 0, y, (i / 2 + (i & 1) * r) * 16, 16);
        }
        System.arraycopy(y, 0, b, 0, 32 * r);
    }

    private static void salsa(int[] b, int[] x) {
        System.arraycopy(b, 0, x, 0, 16);
        for (int i = 0; i < 8; i += 2) {
            quarter(x, 4, 0, 12, 8); quarter(x, 9, 5, 1, 13); quarter(x, 14, 10, 6, 2); quarter(x, 3, 15, 11, 7);
            quarter(x, 1, 0, 3, 2); quarter(x, 6, 5, 4, 7); quarter(x, 11, 10, 9, 8); quarter(x, 12, 15, 14, 13);
        }
        for (int i = 0; i < 16; i++) b[i] += x[i];
    }

    // четверть раунда: a ^= R(b+c,7); d ^= R(a+b,9); c ^= R(d+a,13); b ^= R(c+d,18)
    private static void quarter(int[] x, int a, int b, int c, int d) {
        x[a] ^= Integer.rotateLeft(x[b] + x[c], 7);
        x[d] ^= Integer.rotateLeft(x[a] + x[b], 9);
        x[c] ^= Integer.rotateLeft(x[d] + x[a], 13);
        x[b] ^= Integer.rotateLeft(x[c] + x[d], 18);
    }
}
