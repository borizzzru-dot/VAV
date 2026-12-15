package app.vav;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import org.json.JSONArray;
import org.json.JSONObject;

/** Обновление из выпусков на GitHub: берётся самый новый выпуск, в котором есть VAV.apk. */
final class Updater {
    static final String REPO = "borizzzru-dot/VAV", ASSET = "VAV.apk";
    private JSONObject asset;

    interface Progress { void at(int percent); }

    private static HttpURLConnection get(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        c.setRequestProperty("User-Agent", "VAV-Android");
        c.setRequestProperty("Accept", url.contains("api.github.com") ? "application/vnd.github+json" : "application/octet-stream");
        return c;
    }

    static boolean newer(String a, String b) {
        String[] x = a.split("\\."), y = b.split("\\.");
        for (int i = 0; i < Math.max(x.length, y.length); i++) {
            int p = i < x.length ? Integer.parseInt(x[i]) : 0, q = i < y.length ? Integer.parseInt(y[i]) : 0;
            if (p != q) return p > q;
        }
        return false;
    }

    synchronized JSONObject check(String current) throws Exception {
        asset = null;
        try {
            HttpURLConnection c = get("https://api.github.com/repos/" + REPO + "/releases?per_page=15");
            if (c.getResponseCode() != 200) return new JSONObject().put("error", "GitHub ответил ошибкой " + c.getResponseCode() + ", попробуйте позже.");
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            try (InputStream in = c.getInputStream()) { Vault.copy(in, bytes); }
            JSONArray list = new JSONArray(bytes.toString("UTF-8"));
            for (int i = 0; i < list.length(); i++) {
                JSONObject r = list.getJSONObject(i);
                String version = r.getString("tag_name").replaceAll("^\\D+", "");
                if (r.optBoolean("draft") || r.optBoolean("prerelease") || !version.matches("\\d+(\\.\\d+)*")) continue;
                JSONArray files = r.getJSONArray("assets");
                for (int k = 0; k < files.length(); k++) {
                    JSONObject a = files.getJSONObject(k);
                    if (!a.getString("name").equals(ASSET)) continue;
                    asset = a;
                    boolean isNew = newer(version, current);
                    return new JSONObject().put("version", version).put("newer", isNew).put("hasFile", true)
                            .put("canInstall", true).put("size", a.getLong("size")).put("notes", r.optString("body", ""));
                }
            }
            return new JSONObject().put("none", true);
        } catch (java.io.IOException e) {
            return new JSONObject().put("error", "Нет связи с GitHub. Проверьте интернет.");
        }
    }

    volatile boolean busy; // пока идёт загрузка, очистка кэша не трогает файл

    synchronized JSONObject install(Context context, Progress progress) throws Exception {
        if (asset == null) return new JSONObject().put("error", "Сначала проверьте обновления.");
        if (!context.getPackageManager().canRequestPackageInstalls()) {
            context.startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    android.net.Uri.parse("package:" + context.getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            return new JSONObject().put("error", "Разрешите VAV устанавливать обновления и нажмите кнопку ещё раз.");
        }
        File file = new File(context.getCacheDir(), ASSET);
        busy = true;
        try {
            String url = asset.getString("browser_download_url");
            if (!url.startsWith("https://github.com/")) return new JSONObject().put("error", "Неожиданный адрес файла.");
            long size = asset.getLong("size"), got = 0;
            MessageDigest sha = MessageDigest.getInstance("SHA-256");
            HttpURLConnection c = get(url);
            try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(file)) {
                byte[] buf = new byte[65536];
                int shown = -1;
                for (int n; (n = in.read(buf)) >= 0; ) {
                    out.write(buf, 0, n);
                    sha.update(buf, 0, n);
                    got += n;
                    int pct = (int) (got * 100 / Math.max(1, size));
                    if (pct != shown) progress.at(shown = pct);
                }
            }
            if (got != size) return new JSONObject().put("error", "Файл скачался не полностью, повторите.");
            String digest = asset.optString("digest", "");
            if (digest.startsWith("sha256:")) {
                StringBuilder hex = new StringBuilder();
                for (byte b : sha.digest()) hex.append(String.format("%02x", b & 255));
                if (!digest.substring(7).equalsIgnoreCase(hex.toString())) return new JSONObject().put("error", "Контрольная сумма не совпала, файл отброшен.");
            }
            PackageInstaller installer = context.getPackageManager().getPackageInstaller();
            PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            params.setAppPackageName(context.getPackageName());
            int id = installer.createSession(params);
            try (PackageInstaller.Session s = installer.openSession(id)) {
                try (InputStream in = new FileInputStream(file); OutputStream out = s.openWrite("vav", 0, size)) {
                    Vault.copy(in, out);
                    s.fsync(out);
                }
                // подпись нового файла система сверит с подписью установленного приложения
                PendingIntent done = PendingIntent.getBroadcast(context, id, new Intent(context, InstallReceiver.class),
                        PendingIntent.FLAG_UPDATE_CURRENT | (android.os.Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0));
                s.commit(done.getIntentSender());
            }
            return new JSONObject();
        } catch (java.io.IOException e) {
            return new JSONObject().put("error", "Не удалось скачать или сохранить файл.");
        } finally {
            busy = false;
            file.delete();
        }
    }
}
