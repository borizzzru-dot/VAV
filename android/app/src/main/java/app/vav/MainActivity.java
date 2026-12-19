package app.vav;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import android.Manifest;
import android.app.Activity;
import android.app.KeyguardManager;
import android.app.PictureInPictureParams;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.pdf.PdfRenderer;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.os.PowerManager;
import android.app.NotificationManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;
import android.util.Rational;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends Activity {
    private static final int PICK = 1, SAVE_BACKUP = 2, OPEN_BACKUP = 3, UNLOCK = 4;
    static MainActivity instance;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final ExecutorService net = Executors.newSingleThreadExecutor();
    private final Tunnel tunnel = new Tunnel();
    private final Updater updater = new Updater();
    private Store store;
    private Vault vault;
    private SharedPreferences prefs;
    private WebView web;
    private View top, bottom;
    private LinearLayout rootBox;
    private boolean fullBleed; // видеозвонок: картинка идёт под вырезом камеры и системными панелями
    private ValueCallback<Uri[]> picking;
    private PermissionRequest waiting;
    private int backupId;
    private String backupText, backupPass;
    private boolean ready, foreground, inCall, videoCall, locked;
    private long leftAt;
    private final List<String> queue = new ArrayList<>();
    private Ringtone ringtone;
    private PowerManager.WakeLock proximity, cpu;

    private final android.content.BroadcastReceiver unlocked = new android.content.BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) { guard(); }
    };

    static void js(String code) {
        MainActivity a = instance;
        if (a != null) a.run(code);
    }

    private void run(String code) {
        main.post(() -> { if (web != null) web.evaluateJavascript(code, null); });
    }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        instance = this;
        store = new Store(this);
        vault = new Vault(this);
        prefs = getSharedPreferences("vav", MODE_PRIVATE);
        Notify.channels(this);
        registerReceiver(unlocked, new android.content.IntentFilter(Intent.ACTION_USER_PRESENT));
        build();
        // разрешения теперь просит экран первого запуска (android/web/mobile.js), с объяснением каждого
        if (prefs.getBoolean("background", true)) link(false, false);
        locked = prefs.getBoolean("lock", false);
        handle(getIntent());
    }

    private void build() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        top = new View(this);
        bottom = new View(this);
        // WebView всегда считает себя видимым: иначе в фоне замирают таймеры связи
        web = new WebView(this) {
            @Override protected void onWindowVisibilityChanged(int visibility) { super.onWindowVisibilityChanged(View.VISIBLE); }
        };
        box.addView(top, new LinearLayout.LayoutParams(-1, 0));
        box.addView(web, new LinearLayout.LayoutParams(-1, 0, 1));
        box.addView(bottom, new LinearLayout.LayoutParams(-1, 0));
        rootBox = box;
        setContentView(box);
        if (Build.VERSION.SDK_INT >= 30) getWindow().getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
        else if (Build.VERSION.SDK_INT >= 28) getWindow().getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        // от края до края: сами отступаем под системные панели, вырез и клавиатуру
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            box.setOnApplyWindowInsetsListener((v, insets) -> {
                Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                Insets ime = insets.getInsets(WindowInsets.Type.ime());
                float d = getResources().getDisplayMetrics().density;
                Insets cut = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                if (fullBleed) { // во весь экран: отступы отдаём странице, она сама уводит кнопки из-под выреза
                    height(top, 0); height(bottom, ime.bottom); box.setPadding(0, 0, 0, 0);
                } else {
                    height(top, bars.top);
                    height(bottom, Math.max(bars.bottom, ime.bottom));
                    box.setPadding(bars.left, 0, bars.right, 0);
                }
                final String js = "(function(){var s=document.documentElement.style;s.setProperty('--sat','" + (fullBleed ? Math.round(cut.top / d) : 0) + "px');s.setProperty('--sab','" + (fullBleed ? Math.round(cut.bottom / d) : 0) + "px');s.setProperty('--sal','" + (fullBleed ? Math.round(cut.left / d) : 0) + "px');s.setProperty('--sar','" + (fullBleed ? Math.round(cut.right / d) : 0) + "px');})()";
                if (web != null) web.evaluateJavascript(js, null);
                return WindowInsets.CONSUMED;
            });
        }
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportMultipleWindows(false);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }
        web.addJavascriptInterface(new Bridge(), "AndroidVAV");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return serve(r); }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                web = null;
                ready = false;
                recreate();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest r) { main.post(() -> permit(r)); }
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (picking != null) picking.onReceiveValue(null);
                picking = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                        .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                String[] types = p.getAcceptTypes();
                if (types.length > 0 && types[0].contains("/")) i.setType(types[0]);
                // «Фото и видео»: несколько типов сразу
                if (types.length > 1) { i.setType("*/*"); i.putExtra(Intent.EXTRA_MIME_TYPES, types); }
                try { startActivityForResult(i, PICK); }
                catch (ActivityNotFoundException e) { picking = null; return false; }
                return true;
            }
        });
        web.loadUrl(Vault.ORIGIN + "index.html");
    }

    private static void height(View v, int h) {
        if (v.getLayoutParams().height != h) { v.getLayoutParams().height = h; v.requestLayout(); }
    }

    // ---------- что отдаётся странице ----------
    private WebResourceResponse serve(WebResourceRequest r) {
        Uri u = r.getUrl();
        if (!"app.vav".equals(u.getHost()) || !"https".equals(u.getScheme())) return null;
        try {
            String path = u.getPath() == null ? "" : u.getPath().substring(1);
            if (path.startsWith("f/")) return file(vault.resolve(path.substring(2)), r.getRequestHeaders().get("Range"));
            if (path.startsWith("pdf/")) return pdfPage(path.substring(4), Integer.parseInt(u.getQueryParameter("p")));
            String type = path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css" : path.endsWith(".png") ? "image/png" : "text/html";
            return new WebResourceResponse(type, "utf-8", getAssets().open("web/" + path));
        } catch (Exception e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", new HashMap<>(), new ByteArrayInputStream(new byte[0]));
        }
    }

    private WebResourceResponse file(File f, String range) throws IOException {
        long length = f.length(), from = 0, to = length - 1;
        String mime = Vault.mimeOf(f.getName());
        // полученный файл не должен открыться как страница приложения
        if (!mime.startsWith("image/") && !mime.startsWith("audio/") && !mime.startsWith("video/") || mime.contains("svg")) mime = "application/octet-stream";
        Map<String, String> h = new HashMap<>();
        h.put("X-Content-Type-Options", "nosniff");
        h.put("Content-Security-Policy", "sandbox");
        h.put("Accept-Ranges", "bytes");
        boolean partial = false;
        if (range != null && range.startsWith("bytes=") && length > 0) {
            String[] p = range.substring(6).split("-", -1);
            if (!p[0].isEmpty()) from = Long.parseLong(p[0]);
            if (p.length > 1 && !p[1].isEmpty()) to = Math.min(to, Long.parseLong(p[1]));
            partial = from <= to;
            if (partial) h.put("Content-Range", "bytes " + from + "-" + to + "/" + length);
            else { from = 0; to = length - 1; }
        }
        h.put("Content-Length", String.valueOf(to - from + 1));
        FileInputStream in = new FileInputStream(f);
        in.getChannel().position(from);
        final long count = to - from + 1;
        InputStream body = new FilterInputStream(in) {
            long left = count;
            @Override public int read() throws IOException { if (left <= 0) return -1; left--; return super.read(); }
            @Override public int read(byte[] b, int off, int len) throws IOException {
                if (left <= 0) return -1;
                int n = super.read(b, off, (int) Math.min(len, left));
                if (n > 0) left -= n;
                return n;
            }
        };
        return new WebResourceResponse(mime, null, partial ? 206 : 200, partial ? "Partial Content" : "OK", h, body);
    }

    private WebResourceResponse pdfPage(String path, int page) throws Exception {
        try (ParcelFileDescriptor fd = ParcelFileDescriptor.open(vault.resolve(path), ParcelFileDescriptor.MODE_READ_ONLY);
             PdfRenderer pdf = new PdfRenderer(fd);
             PdfRenderer.Page p = pdf.openPage(page)) {
            int w = Math.min(1600, getResources().getDisplayMetrics().widthPixels * 3 / 2);
            int h = Math.min(4000, Math.max(1, w * p.getHeight() / Math.max(1, p.getWidth())));
            Bitmap bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
            bmp.eraseColor(Color.WHITE);
            p.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            bmp.compress(Bitmap.CompressFormat.PNG, 100, out);
            bmp.recycle();
            return new WebResourceResponse("image/png", null, new ByteArrayInputStream(out.toByteArray()));
        }
    }

    // ---------- разрешения ----------
    private void askPermissions() {
        List<String> need = new ArrayList<>();
        need.add(Manifest.permission.CAMERA);
        need.add(Manifest.permission.RECORD_AUDIO);
        if (Build.VERSION.SDK_INT >= 31) need.add(Manifest.permission.BLUETOOTH_CONNECT);
        if (Build.VERSION.SDK_INT >= 33) need.add(Manifest.permission.POST_NOTIFICATIONS);
        need.removeIf(p -> checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED);
        if (!need.isEmpty()) requestPermissions(need.toArray(new String[0]), 1);
    }

    private void permit(PermissionRequest r) {
        if (!r.getOrigin().toString().startsWith("https://app.vav")) { r.deny(); return; }
        List<String> need = new ArrayList<>();
        for (String res : r.getResources()) {
            String p = res.equals(PermissionRequest.RESOURCE_VIDEO_CAPTURE) ? Manifest.permission.CAMERA
                    : res.equals(PermissionRequest.RESOURCE_AUDIO_CAPTURE) ? Manifest.permission.RECORD_AUDIO : null;
            if (p != null && checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) need.add(p);
        }
        if (need.isEmpty()) { r.grant(r.getResources()); return; }
        waiting = r;
        requestPermissions(need.toArray(new String[0]), 2);
    }

    @Override public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        if (code != 2 || waiting == null) return;
        boolean all = results.length > 0;
        for (int x : results) all &= x == PackageManager.PERMISSION_GRANTED;
        if (all) waiting.grant(waiting.getResources()); else waiting.deny();
        waiting = null;
    }

    // ---------- жизненный цикл ----------
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handle(intent);
    }

    @SuppressWarnings("deprecation")
    private void handle(Intent i) {
        if (i == null || i.getAction() == null || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        String action = i.getAction();
        if (action.startsWith("app.vav.")) {
            String what = action.substring(8);
            if (what.equals("answer") || what.equals("decline") || what.equals("show")) showOverLock(true);
            later("window.vavAction && vavAction(" + JSONObject.quote(what) + "," + JSONObject.quote(String.valueOf(i.getStringExtra("contact"))) + ")");
        } else if (action.equals(Intent.ACTION_SEND) || action.equals(Intent.ACTION_SEND_MULTIPLE)) {
            ArrayList<Uri> uris = new ArrayList<>();
            if (action.equals(Intent.ACTION_SEND)) {
                Uri u = i.getParcelableExtra(Intent.EXTRA_STREAM);
                if (u != null) uris.add(u);
            } else {
                ArrayList<Uri> many = i.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                if (many != null) uris.addAll(many);
            }
            String text = i.getStringExtra(Intent.EXTRA_TEXT);
            io.execute(() -> receive(uris, text));
        }
        i.setAction(Intent.ACTION_MAIN);
    }

    // то, чем поделились из другого приложения
    private void receive(List<Uri> uris, String text) {
        try {
            JSONArray files = new JSONArray();
            for (Uri u : uris) {
                // только чужие content-ссылки: собственные файлы приложения так отправить нельзя
                if (!"content".equals(u.getScheme())) continue;
                String name = "file";
                try (Cursor c = getContentResolver().query(u, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
                    if (c != null && c.moveToFirst() && c.getString(0) != null) name = c.getString(0);
                }
                JSONObject f = vault.create("sent", name);
                int h = f.getInt("h");
                try (InputStream in = getContentResolver().openInputStream(u)) {
                    byte[] buf = new byte[262144];
                    for (int n; (n = in.read(buf)) >= 0; ) vault.write(h, java.util.Arrays.copyOf(buf, n));
                }
                vault.close(h);
                files.put(f.put("name", Vault.safeName(name)));
            }
            JSONObject all = new JSONObject().put("files", files).put("text", uris.isEmpty() && text != null ? text : "");
            later("window.vavShare && vavShare(" + all + ")");
        } catch (Exception e) {
            later("window.toast && toast('Не удалось получить файл')");
        }
    }

    private void later(String code) {
        main.post(() -> { if (ready) run(code); else queue.add(code); });
    }

    @Override protected void onResume() {
        super.onResume();
        foreground = true;
        Notify.clearWake(this);
        guard();
        if (locked || prefs.getBoolean("lock", false) && leftAt > 0 && System.currentTimeMillis() - leftAt > 30000 && !inCall) unlock();
        leftAt = 0;
        run("window.vavForeground && vavForeground(true)");
    }

    @Override protected void onPause() {
        super.onPause();
        foreground = false;
        run("window.vavForeground && vavForeground(false)");
    }

    @Override protected void onStop() {
        super.onStop();
        leftAt = System.currentTimeMillis();
        showOverLock(false);
    }

    @Override protected void onDestroy() {
        instance = null;
        unregisterReceiver(unlocked);
        ringStop();
        audio(false, false);
        tunnel.close();
        // с включённой работой в фоне и push-каналом служба живёт после закрытия приложения
        if (prefs.getBoolean("background", true) && !prefs.getString("push_t", "").isEmpty()) link(false, false);
        else stopService(new Intent(this, LinkService.class));
        if (web != null) web.destroy();
        web = null;
        super.onDestroy();
    }

    @Override @SuppressWarnings("deprecation") public void onBackPressed() {
        if (web == null) { super.onBackPressed(); return; }
        web.evaluateJavascript("window.vavBack ? vavBack() : false", handled -> { if (!"true".equals(handled)) moveTaskToBack(true); });
    }

    @Override public void onUserLeaveHint() {
        if (inCall && videoCall && getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)) {
            try { enterPictureInPictureMode(new PictureInPictureParams.Builder().setAspectRatio(new Rational(3, 4)).build()); }
            catch (Exception ignored) { }
        }
    }

    @Override public void onPictureInPictureModeChanged(boolean pip, Configuration c) {
        super.onPictureInPictureModeChanged(pip, c);
        run("document.body.classList.toggle('pip'," + pip + ")");
    }

    @Override public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        run("window.vavSystemTheme && vavSystemTheme()");
    }

    private void showOverLock(boolean on) {
        setShowWhenLocked(on);
        setTurnScreenOn(on);
        guard();
    }

    // пока телефон заблокирован, странице оставлен только звонок
    private void guard() {
        run("document.body && document.body.classList.toggle('overlock'," + getSystemService(KeyguardManager.class).isKeyguardLocked() + ")");
    }

    @SuppressWarnings("deprecation")
    private void unlock() {
        KeyguardManager k = getSystemService(KeyguardManager.class);
        Intent i = k.createConfirmDeviceCredentialIntent("VAV", "Подтвердите, что это вы");
        if (i == null) { locked = false; web.setAlpha(1); return; }
        locked = true;
        web.setAlpha(0);
        startActivityForResult(i, UNLOCK);
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        if (request == UNLOCK) {
            if (result == RESULT_OK) { locked = false; leftAt = 0; web.setAlpha(1); }
            else moveTaskToBack(true);
        } else if (request == PICK && picking != null) {
            Uri[] out = null;
            if (result == RESULT_OK && data != null) {
                ClipData c = data.getClipData();
                if (c != null) { out = new Uri[c.getItemCount()]; for (int i = 0; i < out.length; i++) out[i] = c.getItemAt(i).getUri(); }
                else if (data.getData() != null) out = new Uri[] { data.getData() };
            }
            picking.onReceiveValue(out);
            picking = null;
        } else if (request == SAVE_BACKUP || request == OPEN_BACKUP) {
            Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
            int id = backupId;
            String text = backupText, pass = backupPass;
            backupText = backupPass = null;
            io.execute(() -> {
                try {
                    if (request == SAVE_BACKUP) {
                        if (uri == null) { resolve(id, false); return; }
                        try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) { out.write(Store.backup(pass, text).getBytes(StandardCharsets.UTF_8)); }
                        resolve(id, true);
                    } else {
                        if (uri == null) { resolve(id, new JSONObject().put("canceled", true)); return; }
                        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                        try (InputStream in = getContentResolver().openInputStream(uri)) { Vault.copy(in, bytes); }
                        resolve(id, new JSONObject().put("data", Store.restore(pass, bytes.toString("UTF-8"))));
                    }
                } catch (Exception e) {
                    try { resolve(id, request == SAVE_BACKUP ? Boolean.FALSE : new JSONObject().put("error", true)); } catch (Exception ignored) { }
                }
            });
        }
    }

    // ---------- звонок ----------
    private void link(boolean call, boolean video) {
        Intent i = new Intent(this, LinkService.class).putExtra("call", call).putExtra("video", video);
        try { startForegroundService(i); } catch (Exception ignored) { }
    }

    private static long dirSize(File f) {
        File[] files = f.listFiles();
        if (files == null) return f.isFile() ? f.length() : 0;
        long sum = 0;
        for (File child : files) sum += dirSize(child);
        return sum;
    }

    private static void delete(File f) {
        File[] files = f.listFiles();
        if (files != null) for (File child : files) delete(child);
        f.delete();
    }

    /** Во весь экран на время видеозвонка: строка состояния и кнопки возвращаются свайпом от края. */
    @SuppressWarnings("deprecation")
    private void immersive(boolean on) {
        if (!on && fullBleed) return; // в видеозвонке панели остаются скрытыми
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = getWindow().getInsetsController();
            if (c == null) return;
            if (on) {
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                c.hide(WindowInsets.Type.systemBars());
            } else c.show(WindowInsets.Type.systemBars());
        } else {
            View decor = getWindow().getDecorView();
            int full = View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY;
            decor.setSystemUiVisibility(on ? decor.getSystemUiVisibility() | full : decor.getSystemUiVisibility() & ~full);
        }
    }

    private void callState(boolean on, boolean video) {
        boolean changed = on != inCall || video != videoCall;
        inCall = on;
        videoCall = video;
        if (!changed) return;
        boolean bleed = on && video;
        if (bleed != fullBleed) { fullBleed = bleed; immersive(bleed); if (rootBox != null) rootBox.requestApplyInsets(); }
        if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else {
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            showOverLock(false);
        }
        if (on) link(true, video);
        else if (prefs.getBoolean("background", true)) link(false, false);
        else stopService(new Intent(this, LinkService.class));
    }

    @SuppressWarnings("deprecation")
    private void audio(boolean on, boolean speaker) {
        AudioManager am = getSystemService(AudioManager.class);
        PowerManager pm = getSystemService(PowerManager.class);
        if (proximity != null && proximity.isHeld()) proximity.release();
        if (cpu != null && cpu.isHeld()) cpu.release();
        if (!on) {
            if (Build.VERSION.SDK_INT >= 31) am.clearCommunicationDevice(); else am.setSpeakerphoneOn(false);
            am.setMode(AudioManager.MODE_NORMAL);
            return;
        }
        am.setMode(AudioManager.MODE_IN_COMMUNICATION);
        boolean headset = false;
        if (Build.VERSION.SDK_INT >= 31) {
            AudioDeviceInfo pick = null;
            for (AudioDeviceInfo d : am.getAvailableCommunicationDevices()) {
                int t = d.getType();
                if (t == AudioDeviceInfo.TYPE_BLUETOOTH_SCO || t == AudioDeviceInfo.TYPE_BLE_HEADSET || t == AudioDeviceInfo.TYPE_WIRED_HEADSET || t == AudioDeviceInfo.TYPE_WIRED_HEADPHONES || t == AudioDeviceInfo.TYPE_USB_HEADSET) { if (!speaker) { pick = d; headset = true; } }
                else if (!headset && t == (speaker ? AudioDeviceInfo.TYPE_BUILTIN_SPEAKER : AudioDeviceInfo.TYPE_BUILTIN_EARPIECE)) pick = d;
            }
            if (pick != null) am.setCommunicationDevice(pick);
        } else am.setSpeakerphoneOn(speaker);
        cpu = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "vav:call");
        cpu.acquire(4 * 3600 * 1000L);
        // разговор у уха: экран гаснет по датчику приближения
        if (!speaker && !headset && pm.isWakeLockLevelSupported(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK)) {
            proximity = pm.newWakeLock(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK, "vav:near");
            proximity.acquire(4 * 3600 * 1000L);
        }
    }

    private void ringStart() {
        ringStop();
        AudioManager am = getSystemService(AudioManager.class);
        if (am.getRingerMode() == AudioManager.RINGER_MODE_NORMAL) {
            ringtone = RingtoneManager.getRingtone(this, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE));
            if (ringtone != null) { ringtone.setLooping(true); ringtone.play(); }
        }
        vibrate();
        main.postDelayed(this::ringStop, 50000);
    }

    @SuppressWarnings("deprecation")
    private void vibrate() {
        Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
        if (getSystemService(AudioManager.class).getRingerMode() != AudioManager.RINGER_MODE_SILENT)
            v.vibrate(VibrationEffect.createWaveform(new long[] { 0, 600, 900 }, 0));
    }

    @SuppressWarnings("deprecation")
    private void ringStop() {
        if (ringtone != null) ringtone.stop();
        ringtone = null;
        ((Vibrator) getSystemService(Context.VIBRATOR_SERVICE)).cancel();
    }

    private void resolve(int id, Object value) {
        String v = value == null ? "null" : value instanceof String ? JSONObject.quote((String) value) : String.valueOf(value);
        run("vavResolve(" + id + "," + v + ")");
    }

    // ---------- мост между страницей и системой ----------
    private final class Bridge {
        @JavascriptInterface public boolean save(String text) {
            try { store.save(text); return true; } catch (Exception e) { return false; }
        }

        @JavascriptInterface public String version() {
            try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return "0"; }
        }

        /** Долгие действия: ответ приходит в vavResolve. Порядок операций с файлами сохраняется. */
        @JavascriptInterface public void call(int id, String name, String json) {
            boolean network = name.equals("updateCheck") || name.equals("updateInstall");
            (network ? net : io).execute(() -> {
                try {
                    act(id, name, new JSONArray(json));
                } catch (Exception e) {
                    run("vavReject(" + id + "," + JSONObject.quote(String.valueOf(e.getMessage())) + ")");
                }
            });
        }

        private void act(int id, String name, JSONArray a) throws Exception {
            switch (name) {
                case "load": resolve(id, store.load(a.optString(0, ""))); break;
                case "setPassword": store.setPassword(a.getString(0), a.getString(1)); resolve(id, null); break;
                case "wipe": store.wipe(); resolve(id, null); break;
                case "backupExport":
                    backupId = id; backupPass = a.getString(0); backupText = a.getString(1);
                    main.post(() -> startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                            .setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE, "vav-backup.pbk"), SAVE_BACKUP));
                    break;
                case "backupImport":
                    backupId = id; backupPass = a.getString(0);
                    main.post(() -> startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), OPEN_BACKUP));
                    break;
                case "fileCreate": resolve(id, vault.create(a.getString(0), a.getString(1))); break;
                case "fileWrite": vault.write(a.getInt(0), Base64.decode(a.getString(1), Base64.NO_WRAP)); resolve(id, null); break;
                case "fileClose": vault.close(a.getInt(0)); resolve(id, null); break;
                case "fileAbort": vault.abort(a.getInt(0)); resolve(id, null); break;
                case "fileSave": resolve(id, vault.publish(a.getString(0)) != null); break;
                case "fileShow": {
                    Uri uri = vault.publish(a.getString(0));
                    if (uri == null) { resolve(id, false); break; }
                    Intent view = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, Vault.mimeOf(a.getString(0))).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    main.post(() -> { try { startActivity(Intent.createChooser(view, "Открыть")); } catch (Exception ignored) { } });
                    resolve(id, true);
                    break;
                }
                case "pdfPages": {
                    try (ParcelFileDescriptor fd = ParcelFileDescriptor.open(vault.resolve(a.getString(0)), ParcelFileDescriptor.MODE_READ_ONLY);
                         PdfRenderer pdf = new PdfRenderer(fd)) {
                        resolve(id, pdf.getPageCount());
                    }
                    break;
                }
                case "pin": {
                    String host = a.getString(0);
                    if (host.isEmpty()) { tunnel.close(); resolve(id, 0); }
                    else resolve(id, tunnel.open(host, a.getInt(1), a.getString(2)));
                    break;
                }
                case "pushConfig": {
                    SharedPreferences.Editor e = prefs.edit();
                    e.putString("push_h", a.getString(0)).putInt("push_p", a.getInt(1)).putString("push_f", a.getString(2))
                            .putString("push_k", a.getString(3)).putString("push_t", a.getString(4)).apply();
                    if (prefs.getBoolean("background", true)) main.post(() -> link(false, false));
                    resolve(id, null);
                    break;
                }
                case "permState": {
                    PowerManager pm = getSystemService(PowerManager.class);
                    NotificationManager nm = getSystemService(NotificationManager.class);
                    resolve(id, new JSONObject()
                            .put("camera", checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED)
                            .put("mic", checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED)
                            .put("notif", Build.VERSION.SDK_INT < 33 || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED)
                            .put("bt", Build.VERSION.SDK_INT < 31 || checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED)
                            .put("battery", pm.isIgnoringBatteryOptimizations(getPackageName()))
                            .put("fsi", Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent()));
                    break;
                }
                case "askPerm": {
                    String what = a.getString(0);
                    main.post(() -> {
                        try {
                            String perm = what.equals("camera") ? Manifest.permission.CAMERA : what.equals("mic") ? Manifest.permission.RECORD_AUDIO
                                    : what.equals("notif") && Build.VERSION.SDK_INT >= 33 ? Manifest.permission.POST_NOTIFICATIONS
                                    : what.equals("bt") && Build.VERSION.SDK_INT >= 31 ? Manifest.permission.BLUETOOTH_CONNECT : null;
                            if (perm != null) requestPermissions(new String[] { perm }, 3);
                            else if (what.equals("battery")) startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())));
                            else if (what.equals("fsi") && Build.VERSION.SDK_INT >= 34) startActivity(new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:" + getPackageName())));
                        } catch (Exception ignored) { }
                    });
                    resolve(id, null);
                    break;
                }
                case "prefs": {
                    PowerManager pm = getSystemService(PowerManager.class);
                    resolve(id, new JSONObject().put("background", prefs.getBoolean("background", true)).put("lock", prefs.getBoolean("lock", false))
                            .put("battery", pm.isIgnoringBatteryOptimizations(getPackageName())));
                    break;
                }
                case "setPrefs": {
                    JSONObject p = a.getJSONObject(0);
                    SharedPreferences.Editor e = prefs.edit();
                    for (String k : new String[] { "background", "lock" }) if (p.has(k)) e.putBoolean(k, p.getBoolean(k));
                    e.apply();
                    if (p.has("background") && !inCall) {
                        if (p.getBoolean("background")) main.post(() -> link(false, false));
                        else stopService(new Intent(MainActivity.this, LinkService.class));
                    }
                    resolve(id, null);
                    break;
                }
                case "cacheSize": resolve(id, dirSize(getCacheDir())); break;
                case "cacheClear": {
                    long before = dirSize(getCacheDir());
                    CountDownLatch cleared = new CountDownLatch(1);
                    main.post(() -> { try { if (web != null) web.clearCache(true); } finally { cleared.countDown(); } });
                    cleared.await(5, TimeUnit.SECONDS);
                    // папку WebView чистит он сам; остальное — временные файлы, их можно удалить
                    File[] files = getCacheDir().listFiles();
                    if (files != null) for (File f : files)
                        if (!f.getName().equals("WebView") && !(updater.busy && f.getName().equals("VAV.apk"))) delete(f);
                    Thread.sleep(400);
                    resolve(id, new JSONObject().put("freed", Math.max(0, before - dirSize(getCacheDir()))).put("size", dirSize(getCacheDir())));
                    break;
                }
                case "updateCheck": resolve(id, updater.check(version())); break;
                case "updateInstall": resolve(id, updater.install(MainActivity.this, pct -> run("window.vavProgress && vavProgress(" + pct + ")"))); break;
                default: resolve(id, null);
            }
        }

        @JavascriptInterface public void ready() {
            main.post(() -> {
                ready = true;
                guard();
                for (String code : queue) run(code);
                queue.clear();
                run("window.vavForeground && vavForeground(" + foreground + ")");
            });
        }

        @JavascriptInterface public void notifyMessage(String title, String body, String contact) {
            main.post(() -> { if (!foreground) Notify.message(MainActivity.this, title, body, contact); });
        }

        @JavascriptInterface public void clearNotify(String contact) { Notify.clearMessage(MainActivity.this, contact); }

        @JavascriptInterface public void incoming(String name, boolean video) {
            main.post(() -> { showOverLock(true); if (!foreground) Notify.incoming(MainActivity.this, name, video); });
        }

        @JavascriptInterface public void incomingDone(boolean answered) {
            // после ответа окно остаётся поверх блокировки до конца разговора
            main.post(() -> { Notify.incomingDone(MainActivity.this); ringStop(); if (!inCall && !answered) showOverLock(false); });
        }

        @JavascriptInterface public void ring(boolean on) { main.post(() -> { if (on) ringStart(); else ringStop(); }); }

        @JavascriptInterface public void callState(boolean on, boolean video) { main.post(() -> MainActivity.this.callState(on, video)); }

        @JavascriptInterface public void audioRoute(boolean on, boolean speaker) { main.post(() -> audio(on, speaker)); }

        @JavascriptInterface public void haptic() {
            main.post(() -> { if (web != null) web.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS); });
        }

        @JavascriptInterface public void clip(String text) {
            main.post(() -> getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("VAV", text)));
        }

        @JavascriptInterface public void share(String text) {
            main.post(() -> startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), "Поделиться")));
        }

        @JavascriptInterface public void openUrl(String which) {
            String url = "https://github.com/" + Updater.REPO + (which.equals("releases") ? "/releases" : "");
            main.post(() -> { try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception ignored) { } });
        }

        @JavascriptInterface public void openLink(String url) {
            main.post(() -> {
                try {
                    Uri u = Uri.parse(url);
                    String sch = u.getScheme();
                    if (sch == null || !(sch.equals("https") || sch.equals("http")) || u.getHost() == null) return;
                    startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE));
                } catch (Exception ignored) { }
            });
        }

        @JavascriptInterface public void battery() {
            main.post(() -> {
                try { startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName()))); }
                catch (Exception ignored) { }
            });
        }

        @JavascriptInterface public void immersive(boolean on) { main.post(() -> MainActivity.this.immersive(on)); }

        @JavascriptInterface public void textSize(int percent) {
            main.post(() -> { if (web != null) web.getSettings().setTextZoom(Math.max(80, Math.min(160, percent))); });
        }

        @JavascriptInterface public void bars(String topColor, String bottomColor, boolean lightTop, boolean lightBottom) {
            main.post(() -> {
                try {
                    top.setBackgroundColor(Color.parseColor(topColor));
                    bottom.setBackgroundColor(Color.parseColor(bottomColor));
                    ((View) top.getParent()).setBackgroundColor(Color.parseColor(topColor));
                    if (Build.VERSION.SDK_INT >= 30) {
                        WindowInsetsController c = getWindow().getInsetsController();
                        if (c != null) c.setSystemBarsAppearance(
                                (lightTop ? WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS : 0) | (lightBottom ? WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS : 0),
                                WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
                    }
                } catch (IllegalArgumentException ignored) { }
            });
        }

        /** Цвет из обоев телефона (Material You), Android 12 и новее. */
        @JavascriptInterface public String systemAccent() {
            if (Build.VERSION.SDK_INT < 31) return "";
            return String.format("#%06x", getColor(android.R.color.system_accent1_500) & 0xffffff);
        }
    }
}
