package app.vav;

import android.Manifest;
import android.app.Notification;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

/** Пока служба работает, система не выгружает приложение и сообщения со звонками доходят в фоне. */
public class LinkService extends Service {
    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        boolean call = intent != null && intent.getBooleanExtra("call", false);
        boolean video = intent != null && intent.getBooleanExtra("video", false);
        Notify.channels(this);
        PendingIntent tap = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(this, call ? Notify.CALL_NOW : Notify.LINK)
                .setSmallIcon(R.drawable.ic_stat)
                .setContentTitle(call ? "Идёт звонок" : "VAV на связи")
                .setContentText(call ? "Нажмите, чтобы вернуться к разговору" : "Сообщения и звонки доходят")
                .setContentIntent(tap).setOngoing(true).build();
        int type = 0;
        if (Build.VERSION.SDK_INT >= 34) type = ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE;
        if (call && Build.VERSION.SDK_INT >= 30) {
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) type |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
            if (video && checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) type |= ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA;
        }
        try {
            startForeground(1, n, type);
        } catch (Exception e) {
            // из фона микрофон и камеру службе не дают — остаёмся обычной службой связи
            try { startForeground(1, n, Build.VERSION.SDK_INT >= 34 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE : 0); }
            catch (Exception ignored) { stopSelf(); }
        }
        // в фоне служба держит push-канал; без звонка система может перезапустить её после нехватки памяти
        if (!call) Push.start(this);
        return call ? START_NOT_STICKY : START_STICKY;
    }

    @Override public void onTaskRemoved(Intent rootIntent) {
        // смахнули приложение из недавних: с включённой работой в фоне служба и push-канал остаются
        if (!getSharedPreferences("vav", MODE_PRIVATE).getBoolean("background", true)) stopSelf();
    }

    @Override public void onDestroy() { Push.stop(); super.onDestroy(); }
}
