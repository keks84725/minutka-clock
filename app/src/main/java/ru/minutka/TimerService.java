package ru.minutka;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

public class TimerService extends Service {

    private PowerManager.WakeLock lock;

    @Override
    public void onCreate() {
        super.onCreate();
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel("timer", "Таймер", NotificationManager.IMPORTANCE_LOW);
            nm.createNotificationChannel(ch);
        }
        PowerManager pm = getSystemService(PowerManager.class);
        lock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "minutka:timer");
        lock.acquire(10 * 60 * 1000L);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(this, "timer")
                : new Notification.Builder(this);
        b.setContentTitle("Минутка")
                .setContentText("Идёт отсчёт — сигнал прозвучит сам")
                .setSmallIcon(R.drawable.icon)
                .setOngoing(true);
        startForeground(1, b.build());
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        if (lock != null && lock.isHeld()) lock.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}