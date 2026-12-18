package app.vav;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Person;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

final class Notify {
    static final String LINK = "link", MESSAGES = "messages", CALLS = "calls", CALL_NOW = "callnow";
    private static final int INCOMING = 2;

    static void channels(Context c) {
        NotificationManager m = c.getSystemService(NotificationManager.class);
        channel(m, LINK, "Связь в фоне", NotificationManager.IMPORTANCE_MIN, true);
        channel(m, CALL_NOW, "Идущий звонок", NotificationManager.IMPORTANCE_LOW, true);
        channel(m, MESSAGES, "Сообщения", NotificationManager.IMPORTANCE_HIGH, false);
        // сигнал играет само приложение, чтобы он прекращался вместе с вызовом
        channel(m, CALLS, "Входящие звонки", NotificationManager.IMPORTANCE_HIGH, true);
    }

    private static void channel(NotificationManager m, String id, String name, int importance, boolean silent) {
        NotificationChannel ch = new NotificationChannel(id, name, importance);
        if (silent) { ch.setSound(null, null); ch.enableVibration(false); }
        m.createNotificationChannel(ch);
    }

    private static PendingIntent intent(Context c, int code, String action, String contact) {
        Intent i = new Intent(c, MainActivity.class).setAction("app.vav." + action).putExtra("contact", contact)
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    static void message(Context c, String title, String body, String contact) {
        channels(c);
        Notification n = new Notification.Builder(c, MESSAGES).setSmallIcon(R.drawable.ic_stat)
                .setContentTitle(title).setContentText(body).setAutoCancel(true)
                .setCategory(Notification.CATEGORY_MESSAGE).setVisibility(Notification.VISIBILITY_PRIVATE)
                .setContentIntent(intent(c, contact.hashCode(), "open", contact)).build();
        c.getSystemService(NotificationManager.class).notify(contact.hashCode() | 16, n);
    }

    /** Сигнал от push-канала: приложение было закрыто. Имён и текста в сигнале нет, их приложение получит напрямую. */
    static void wake(Context c, boolean call) {
        channels(c);
        PendingIntent show = intent(c, 20, "show", "");
        Notification.Builder b = new Notification.Builder(c, call ? CALLS : MESSAGES).setSmallIcon(R.drawable.ic_stat)
                .setContentTitle(call ? "Вам звонят" : "Новое сообщение").setContentText(call ? "Нажмите, чтобы ответить в VAV" : "Откройте VAV")
                .setAutoCancel(true).setContentIntent(show)
                .setCategory(call ? Notification.CATEGORY_CALL : Notification.CATEGORY_MESSAGE).setVisibility(Notification.VISIBILITY_PRIVATE);
        if (call) b.setFullScreenIntent(show, true);
        try {
            c.getSystemService(NotificationManager.class).notify(call ? 3 : 4, b.build());
        } catch (Exception e) {
            b.setFullScreenIntent(null, false);
            c.getSystemService(NotificationManager.class).notify(call ? 3 : 4, b.build());
        }
    }

    static void clearWake(Context c) {
        NotificationManager m = c.getSystemService(NotificationManager.class);
        m.cancel(3); m.cancel(4);
    }

    static void clearMessage(Context c, String contact) {
        c.getSystemService(NotificationManager.class).cancel(contact.hashCode() | 16);
    }

    static void incoming(Context c, String name, boolean video) {
        channels(c);
        PendingIntent show = intent(c, 10, "show", ""), yes = intent(c, 11, "answer", ""), no = intent(c, 12, "decline", "");
        Notification.Builder b = new Notification.Builder(c, CALLS).setSmallIcon(R.drawable.ic_stat)
                .setContentTitle(name).setContentText(video ? "Видеозвонок" : "Аудиозвонок")
                .setCategory(Notification.CATEGORY_CALL).setOngoing(true)
                .setContentIntent(show).setFullScreenIntent(show, true);
        if (Build.VERSION.SDK_INT >= 31) {
            b.setStyle(Notification.CallStyle.forIncomingCall(new Person.Builder().setName(name).setImportant(true).build(), no, yes));
        } else {
            b.addAction(new Notification.Action.Builder(null, "Отклонить", no).build());
            b.addAction(new Notification.Action.Builder(null, "Ответить", yes).build());
        }
        try {
            c.getSystemService(NotificationManager.class).notify(INCOMING, b.build());
        } catch (Exception e) {
            // без разрешения на полноэкранный вызов система не принимает CallStyle
            b.setStyle(null).setFullScreenIntent(null, false);
            c.getSystemService(NotificationManager.class).notify(INCOMING, b.build());
        }
    }

    static void incomingDone(Context c) { c.getSystemService(NotificationManager.class).cancel(INCOMING); }
}
