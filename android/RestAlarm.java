package com.voypoka.musclemap;

import android.app.*;
import android.content.*;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

/** Main-thread entry points shared by the workout and the system wakeup receiver. */
public final class RestAlarm extends BroadcastReceiver {
    static final String CHANNEL = "rest_end";
    static final String OPEN = "com.voypoka.musclemap.OPEN_WORKOUT";
    private static final String FIRE = "com.voypoka.musclemap.REST_DONE";
    private static final int ID = 52;

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("rest_alarm", Context.MODE_PRIVATE);
    }

    static void createChannel(Context c) {
        NotificationChannel channel = new NotificationChannel(CHANNEL,
                "Конец отдыха", NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("Сигнал перед следующим подходом");
        channel.setVibrationPattern(new long[]{0, 250, 140, 350});
        channel.enableVibration(true);
        channel.setSound(Settings.System.DEFAULT_NOTIFICATION_URI,
                new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        c.getSystemService(NotificationManager.class).createNotificationChannel(channel);
    }

    static boolean exact(Context c) {
        return Build.VERSION.SDK_INT < 31 || c.getSystemService(AlarmManager.class).canScheduleExactAlarms();
    }

    static String status(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (!nm.areNotificationsEnabled()) return "blocked";
        NotificationChannel ch = nm.getNotificationChannel(CHANNEL);
        if (ch == null || ch.getImportance() == NotificationManager.IMPORTANCE_NONE) return "disabled";
        if (!exact(c)) return "inexact";
        if (ch.getSound() == null || !ch.shouldVibrate()
                || ch.getImportance() < NotificationManager.IMPORTANCE_DEFAULT) return "quiet";
        return "ready";
    }

    // Distinct URIs keep a broadcast already in flight from firing a replacement timer.
    private static PendingIntent alarm(Context c, long until) {
        Intent i = new Intent(c, RestAlarm.class).setAction(FIRE)
                .setData(Uri.parse("musclemap:rest/" + until)).putExtra("until", until);
        return PendingIntent.getBroadcast(c, ID, i, PendingIntent.FLAG_IMMUTABLE);
    }

    static void schedule(Context c, long until) {
        SharedPreferences p = prefs(c);
        long old = p.getLong("until", 0);
        AlarmManager alarms = c.getSystemService(AlarmManager.class);
        if (old != 0 && old != until) alarms.cancel(alarm(c, old));
        if (old != until || until == 0) c.getSystemService(NotificationManager.class).cancel(ID);
        if (until == 0) {
            p.edit().remove("until").apply();
            return;
        }
        p.edit().putLong("until", until).apply();
        if (until <= System.currentTimeMillis()) {
            finish(c, until);
            return;
        }
        PendingIntent pi = alarm(c, until);
        if (exact(c)) {
            try {
                alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, until, pi);
                return;
            } catch (SecurityException ignored) {
                // A permission change may race the call.
            }
        }
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, until, pi);
    }

    static void restore(Context c) {
        long until = prefs(c).getLong("until", 0);
        if (until > 0) schedule(c, until);
    }

    static void finish(Context c, long until) {
        // The visible countdown and AlarmManager may both finish on the same tick.
        if (until <= 0 || prefs(c).getLong("until", 0) != until) return;
        long late = System.currentTimeMillis() - until;
        if (late < 0) return;
        prefs(c).edit().remove("until").apply();
        c.getSystemService(AlarmManager.class).cancel(alarm(c, until));
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (late > 60000 || !nm.areNotificationsEnabled()) return;
        Intent open = new Intent(c, MainActivity.class).setAction(OPEN)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        Notification notification = new Notification.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.rest_timer)
                .setColor(0xff2f5d4b)
                .setContentTitle("Отдых закончен")
                .setContentText("Время следующего подхода")
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setCategory(Notification.CATEGORY_REMINDER)
                .setContentIntent(PendingIntent.getActivity(c, ID, open, PendingIntent.FLAG_IMMUTABLE))
                .setAutoCancel(true)
                .setTimeoutAfter(120000)
                .build();
        try { nm.notify(ID, notification); } catch (SecurityException ignored) {}
    }

    @Override public void onReceive(Context c, Intent i) {
        if (FIRE.equals(i.getAction())) finish(c, i.getLongExtra("until", 0));
        else if (AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED.equals(i.getAction()))
            restore(c);
    }
}
