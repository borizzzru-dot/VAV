package app.vav;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** После перезагрузки телефона и обновления приложения возвращает связь в фоне, если она была включена. */
public class BootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        android.content.SharedPreferences p = c.getSharedPreferences("vav", Context.MODE_PRIVATE);
        if (!p.getBoolean("background", true) || p.getString("push_t", "").isEmpty()) return;
        try { c.startForegroundService(new Intent(c, LinkService.class)); } catch (Exception ignored) { }
    }
}
