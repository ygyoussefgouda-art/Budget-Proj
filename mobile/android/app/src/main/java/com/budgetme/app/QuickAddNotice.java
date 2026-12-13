package com.budgetme.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

/**
 * 5.6.0 (optional, Settings → Reminders): a quiet notification that stays in the shade with an "Add expense"
 * button, so an expense is two taps away from anywhere. Silent (low importance), shows no amounts, and comes back
 * after a restart or an app update (the receiver below). The texts are the app's, in the user's app language.
 */
public class QuickAddNotice extends BroadcastReceiver {
    static final String CHANNEL = "quick_add";
    static final int ID = 3101;
    private static final String PREFS = "budget_quick_add";

    /** Turns it on (with these texts) or off. Returns whether it is showing now. */
    static boolean set(Context c, boolean on, String title, String text, String action, String channel) {
        SharedPreferences.Editor e = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit();
        e.putBoolean("on", on);
        if (on) e.putString("title", cap(title)).putString("text", cap(text)).putString("action", cap(action)).putString("channel", cap(channel));
        e.apply();
        if (!on) {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.cancel(ID);
            return false;
        }
        return show(c);
    }

    private static String cap(String s) {
        if (s == null) return "";
        return s.length() > 80 ? s.substring(0, 80) : s;
    }

    static boolean show(Context c) {
        SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        if (!p.getBoolean("on", false)) return false;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return false;
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, orDefault(p.getString("channel", ""), "Quick add"), NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        PendingIntent add = BudgetWidget.openLink(c, "budgetme://add-expense", 22);
        String action = orDefault(p.getString("action", ""), c.getString(R.string.shortcut_add_expense));
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CHANNEL) : new Notification.Builder(c);
        b.setSmallIcon(R.drawable.ic_stat_budget)
            .setContentTitle(orDefault(p.getString("title", ""), c.getString(R.string.app_name)))
            .setContentText(orDefault(p.getString("text", ""), action))
            .setContentIntent(add)
            .setOngoing(true)
            .setShowWhen(false)
            .setOnlyAlertOnce(true)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .addAction(new Notification.Action.Builder((android.graphics.drawable.Icon) null, action, add).build());
        if (Build.VERSION.SDK_INT < 26) b.setPriority(Notification.PRIORITY_LOW);
        try {
            nm.notify(ID, b.build());
            return true;
        } catch (SecurityException ignored) {
            return false; // notifications not allowed (Android 13+ permission off)
        }
    }

    private static String orDefault(String s, String d) {
        return s == null || s.isEmpty() ? d : s;
    }

    /** After a restart or an app update: show it again if the user had it on. */
    @Override
    public void onReceive(Context c, Intent i) {
        String a = i.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) show(c);
    }
}
