package com.budgetme.app;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

/**
 * 5.0.0: reads payment notifications (InstaPay, bank apps) for drafts. Android only runs this after the user turns
 * on "Notification access" for Masrofy. Notifications from apps the user didn't pick are never stored; for "Pick
 * the app" only the package names of the last day's notifications are remembered, never their text.
 */
public class PaymentListenerService extends NotificationListenerService {
    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null) return;
        String pkg = sbn.getPackageName();
        if (pkg == null || pkg.equals(getPackageName())) return;
        Notification n = sbn.getNotification();
        if (n == null || sbn.isOngoing() || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
        CaptureStore.sawApp(this, pkg);
        if (!CaptureStore.watchesPackage(this, pkg)) return;
        Bundle x = n.extras;
        if (x == null) return;
        CharSequence title = x.getCharSequence(Notification.EXTRA_TITLE);
        CharSequence big = x.getCharSequence(Notification.EXTRA_BIG_TEXT);
        CharSequence text = x.getCharSequence(Notification.EXTRA_TEXT);
        CharSequence body = big != null && big.length() > 0 ? big : text;
        if (body == null || body.length() == 0) return;
        String all = (title != null && title.length() > 0 ? title + "\n" : "") + body;
        CaptureStore.add(this, "app", pkg, all);
    }
}
