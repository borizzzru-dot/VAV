package app.vav;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Environment;
import android.provider.MediaStore;
import android.webkit.MimeTypeMap;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONObject;

/** Файлы переписки во внутренней памяти приложения; наружу попадают только по просьбе пользователя. */
final class Vault {
    static final String ORIGIN = "https://app.vav/";
    private final Context context;
    final File root;
    private final Map<Integer, Open> open = new HashMap<>();
    private final Map<String, Uri> published = new HashMap<>();
    private int next = 1;

    private static final class Open { FileOutputStream out; File file; }

    Vault(Context context) {
        this.context = context;
        root = new File(context.getFilesDir(), "vav");
        root.mkdirs();
    }

    static String safeName(String name) {
        String s = name.substring(name.lastIndexOf('/') + 1).replaceAll("[\\\\/:*?\"<>|\\x00-\\x1f\\u202a-\\u202e\\u2066-\\u2069]", "_").replaceAll("^\\.+|[. ]+$", "");
        // предел имени в файловой системе — 255 байт, кириллица занимает по два
        while (s.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 200) s = s.substring(1);
        return s.isEmpty() ? "file" : s;
    }

    static String mimeOf(String name) {
        int dot = name.lastIndexOf('.');
        String ext = dot < 0 ? "" : name.substring(dot + 1).toLowerCase(java.util.Locale.ROOT);
        if (ext.equals("weba")) return "audio/webm";
        if (ext.equals("apk")) return "application/vnd.android.package-archive";
        String type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
        return type == null ? "application/octet-stream" : type;
    }

    File resolve(String path) throws IOException {
        File f = new File(root, path).getCanonicalFile();
        if (!f.getPath().startsWith(root.getCanonicalPath() + File.separator)) throw new IOException("outside");
        return f;
    }

    static String url(String path) { return ORIGIN + "f/" + Uri.encode(path, "/"); }

    synchronized JSONObject create(String kind, String name) throws Exception {
        String sub = kind.equals("record") ? "Записи" : kind.equals("shot") ? "Снимки" : kind.equals("sent") ? "Отправленные" : "Полученные";
        File dir = new File(root, sub);
        dir.mkdirs();
        String safe = safeName(name);
        int dot = safe.lastIndexOf('.');
        String stem = dot > 0 ? safe.substring(0, dot) : safe, ext = dot > 0 ? safe.substring(dot) : "";
        File f = new File(dir, safe);
        for (int i = 1; !f.createNewFile(); i++) f = new File(dir, stem + " (" + i + ")" + ext);
        Open o = new Open();
        o.file = f;
        o.out = new FileOutputStream(f);
        open.put(next, o);
        String path = sub + "/" + f.getName();
        return new JSONObject().put("h", next++).put("path", path).put("url", url(path));
    }

    synchronized void write(int h, byte[] data) throws IOException {
        Open o = open.get(h);
        if (o != null) o.out.write(data);
    }

    synchronized void close(int h) throws IOException {
        Open o = open.remove(h);
        if (o != null) o.out.close();
    }

    synchronized void abort(int h) throws IOException {
        Open o = open.remove(h);
        if (o != null) { o.out.close(); o.file.delete(); }
    }

    /** Копия в «Загрузки/VAV», чтобы файл был виден другим приложениям. */
    synchronized Uri publish(String path) throws Exception {
        File f = resolve(path);
        if (!f.isFile()) return null;
        String key = path + ":" + f.length();
        ContentResolver cr = context.getContentResolver();
        Uri known = published.get(key);
        if (known != null) {
            try (InputStream ignored = cr.openInputStream(known)) { return known; } catch (Exception gone) { published.remove(key); }
        }
        ContentValues v = new ContentValues();
        v.put(MediaStore.Downloads.DISPLAY_NAME, f.getName());
        v.put(MediaStore.Downloads.MIME_TYPE, mimeOf(f.getName()));
        v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/VAV");
        v.put(MediaStore.Downloads.IS_PENDING, 1);
        Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
        if (uri == null) return null;
        try (InputStream in = new FileInputStream(f); OutputStream out = cr.openOutputStream(uri)) {
            copy(in, out);
        } catch (Exception e) {
            cr.delete(uri, null, null);
            throw e;
        }
        v.clear();
        v.put(MediaStore.Downloads.IS_PENDING, 0);
        cr.update(uri, v, null, null);
        published.put(key, uri);
        return uri;
    }

    static void copy(InputStream in, OutputStream out) throws IOException {
        byte[] buf = new byte[65536];
        for (int n; (n = in.read(buf)) >= 0; ) out.write(buf, 0, n);
    }
}
