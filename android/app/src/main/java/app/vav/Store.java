package app.vav;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.KeyStore;
import java.security.SecureRandom;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONObject;

/** Данные приложения: ключ Android Keystore, либо пароль пользователя (scrypt + AES-256-GCM). */
final class Store {
    private final File file;
    private SecretKey passKey;
    private byte[] passSalt;

    Store(Context context) { file = new File(context.getFilesDir(), "data.bin"); }

    private static SecretKey deviceKey() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (!ks.containsAlias("vav")) {
            KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            g.init(new KeyGenParameterSpec.Builder("vav", KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
            g.generateKey();
        }
        return (SecretKey) ks.getKey("vav", null);
    }

    private static String b64(byte[] b) { return Base64.getEncoder().encodeToString(b); }
    private static byte[] unb64(String s) { return Base64.getDecoder().decode(s); }

    // формат тот же, что у программы для компьютера: метка подлинности отдельным полем
    private static JSONObject seal(String text, SecretKey key, JSONObject box) throws Exception {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, key);
        byte[] all = c.doFinal(text.getBytes(StandardCharsets.UTF_8));
        byte[] data = java.util.Arrays.copyOf(all, all.length - 16);
        byte[] tag = java.util.Arrays.copyOfRange(all, all.length - 16, all.length);
        return box.put("iv", b64(c.getIV())).put("tag", b64(tag)).put("data", b64(data));
    }

    private static String unseal(JSONObject box, SecretKey key) throws Exception {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, unb64(box.getString("iv"))));
        c.update(new byte[0]);
        byte[] data = unb64(box.getString("data")), tag = unb64(box.getString("tag"));
        byte[] all = java.util.Arrays.copyOf(data, data.length + tag.length);
        System.arraycopy(tag, 0, all, data.length, tag.length);
        return new String(c.doFinal(all), StandardCharsets.UTF_8);
    }

    private static byte[] salt() { byte[] s = new byte[16]; new SecureRandom().nextBytes(s); return s; }

    static String backup(String pass, String text) throws Exception {
        byte[] s = salt();
        return seal(text, new SecretKeySpec(Scrypt.derive(pass, s), "AES"), new JSONObject().put("mode", "pass").put("salt", b64(s))).toString();
    }

    static String restore(String pass, String json) throws Exception {
        JSONObject box = new JSONObject(json);
        return unseal(box, new SecretKeySpec(Scrypt.derive(pass, unb64(box.getString("salt"))), "AES"));
    }

    synchronized void save(String text) throws Exception {
        JSONObject box = passKey != null
                ? seal(text, passKey, new JSONObject().put("mode", "pass").put("salt", b64(passSalt)))
                : seal(text, deviceKey(), new JSONObject().put("mode", "os"));
        File tmp = new File(file.getPath() + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            out.write(box.toString().getBytes(StandardCharsets.UTF_8));
            out.getFD().sync();
        }
        Files.move(tmp.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
    }

    synchronized JSONObject load(String pass) throws Exception {
        if (!file.exists()) return new JSONObject().put("data", JSONObject.NULL);
        try {
            JSONObject box = new JSONObject(new String(Files.readAllBytes(file.toPath()), StandardCharsets.UTF_8));
            if (box.getString("mode").equals("pass")) {
                if (pass == null || pass.isEmpty()) return new JSONObject().put("locked", true);
                byte[] s = unb64(box.getString("salt"));
                SecretKey k = new SecretKeySpec(Scrypt.derive(pass, s), "AES");
                String data = unseal(box, k);
                passKey = k;
                passSalt = s;
                return new JSONObject().put("data", data).put("hasPassword", true);
            }
            return new JSONObject().put("data", unseal(box, deviceKey()));
        } catch (Exception e) {
            return pass != null && !pass.isEmpty() ? new JSONObject().put("locked", true).put("wrong", true) : new JSONObject().put("broken", true);
        }
    }

    synchronized void setPassword(String pass, String text) throws Exception {
        if (pass == null || pass.isEmpty()) passKey = null;
        else {
            passSalt = salt();
            passKey = new SecretKeySpec(Scrypt.derive(pass, passSalt), "AES");
        }
        save(text);
    }

    synchronized void wipe() {
        passKey = null;
        file.delete();
    }
}
