package com.budgetme.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Iterator;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 5.0.0 payment alerts: the raw text of payment notifications and SMS from the apps and senders the user picked,
 * kept on the phone only (SharedPreferences "budget_capture", excluded from backups by data_extraction_rules.xml)
 * until the web app turns them into drafts the user confirms or dismisses. At most 200 items, none older than
 * 30 days. Nothing here is ever sent anywhere; the web app parses the text and only sends the expense the user saves.
 */
final class CaptureStore {
    private static final String PREFS = "budget_capture";
    private static final int MAX_ITEMS = 200;
    private static final long KEEP_MS = 30L * 24 * 60 * 60 * 1000;
    private static final long SAME_MS = 10L * 60 * 1000;
    private static final long SEEN_MS = 24L * 60 * 60 * 1000;
    static final String CHANNEL = "payments_found";
    private static final int NOTIFICATION_ID = 3_000_000;

    /** Set by BudgetNativePlugin while the app is on screen (no phone notification then, the list updates). */
    static volatile boolean foreground = false;
    /** Told about new items while the plugin is loaded. */
    interface Listener { void onCaptured(int pending); }
    static volatile Listener listener = null;

    private CaptureStore() {}

    private static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static JSONArray array(SharedPreferences p, String key) {
        try {
            return new JSONArray(p.getString(key, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    // ---------- sources (set by the web app) ----------

    static synchronized void setSources(Context c, JSONArray packages, JSONArray senders, boolean hideAmounts, JSONObject texts) {
        prefs(c).edit()
            .putString("packages", packages.toString())
            .putString("senders", senders.toString())
            .putBoolean("hideAmounts", hideAmounts)
            .putString("texts", texts == null ? "{}" : texts.toString())
            .apply();
    }

    static boolean watchesPackage(Context c, String pkg) {
        JSONArray a = array(prefs(c), "packages");
        for (int i = 0; i < a.length(); i++) if (pkg.equals(a.optString(i))) return true;
        return false;
    }

    /** "VF-Cash", "vfcash" and "VF Cash" are the same sender; phone numbers match on their last 8 digits. */
    static String senderKey(String s) {
        String k = s == null ? "" : s.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9\\u0600-\\u06ff]", "");
        if (k.matches("\\d{8,}")) k = k.substring(k.length() - 8);
        return k;
    }

    static boolean watchesSender(Context c, String sender) {
        String k = senderKey(sender);
        if (k.isEmpty()) return false;
        JSONArray a = array(prefs(c), "senders");
        for (int i = 0; i < a.length(); i++) if (k.equals(senderKey(a.optString(i)))) return true;
        return false;
    }

    /** Package names only (never any text) of apps that posted a notification in the last 24 hours, for "Pick the app". */
    static synchronized void sawApp(Context c, String pkg) {
        SharedPreferences p = prefs(c);
        JSONObject seen;
        try {
            seen = new JSONObject(p.getString("seen", "{}"));
        } catch (JSONException e) {
            seen = new JSONObject();
        }
        long now = System.currentTimeMillis();
        try {
            seen.put(pkg, now);
            Iterator<String> keys = seen.keys();
            JSONObject kept = new JSONObject();
            while (keys.hasNext()) {
                String k = keys.next();
                if (now - seen.optLong(k) < SEEN_MS) kept.put(k, seen.optLong(k));
            }
            p.edit().putString("seen", kept.toString()).apply();
        } catch (JSONException ignored) {
        }
    }

    static JSONObject seenApps(Context c) {
        try {
            return new JSONObject(prefs(c).getString("seen", "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    // ---------- items ----------

    /** Adds one alert (kind "app" or "sms"); skips the same text from the same source within 10 minutes. */
    static void add(Context c, String kind, String source, String text) {
        if (text == null) return;
        String body = text.trim();
        if (body.isEmpty() || body.length() > 2000) return;
        long now = System.currentTimeMillis();
        int pending;
        synchronized (CaptureStore.class) {
            SharedPreferences p = prefs(c);
            JSONArray old = array(p, "items");
            JSONArray items = new JSONArray();
            for (int i = 0; i < old.length(); i++) {
                JSONObject it = old.optJSONObject(i);
                if (it == null || now - it.optLong("time") > KEEP_MS) continue;
                if (source.equals(it.optString("source")) && body.equals(it.optString("text")) && now - it.optLong("time") < SAME_MS) return;
                items.put(it);
            }
            try {
                JSONObject it = new JSONObject();
                it.put("id", now + "-" + Integer.toHexString((source + "|" + body).hashCode()));
                it.put("kind", kind);
                it.put("source", source);
                it.put("text", body);
                it.put("time", now);
                items.put(it);
            } catch (JSONException e) {
                return;
            }
            while (items.length() > MAX_ITEMS) items.remove(0);
            p.edit().putString("items", items.toString()).apply();
            pending = items.length();
        }
        Listener l = listener;
        if (l != null) l.onCaptured(pending);
        if (!foreground) notifyFound(c, body);
    }

    static synchronized JSONArray items(Context c) {
        return array(prefs(c), "items");
    }

    static synchronized void remove(Context c, JSONArray ids) {
        SharedPreferences p = prefs(c);
        JSONArray old = array(p, "items");
        JSONArray kept = new JSONArray();
        for (int i = 0; i < old.length(); i++) {
            JSONObject it = old.optJSONObject(i);
            if (it == null) continue;
            boolean drop = false;
            for (int j = 0; j < ids.length(); j++) if (ids.optString(j).equals(it.optString("id"))) drop = true;
            if (!drop) kept.put(it);
        }
        p.edit().putString("items", kept.toString()).apply();
    }

    static synchronized void clear(Context c) {
        prefs(c).edit().remove("items").apply();
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(NOTIFICATION_ID);
    }

    // ---------- the phone notification ----------

    private static final Pattern AMOUNT = Pattern.compile(
        "(?:egp|l\\.?e\\.?|جنيه|ج\\.م\\.?)\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)|([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*(?:egp|l\\.?e\\.?|جنيه|ج\\.م)",
        Pattern.CASE_INSENSITIVE);

    /** The first "EGP 250" / "250 جنيه" in the text, for the notification only (the web app does the real reading). */
    static String amountOf(String text) {
        StringBuilder sb = new StringBuilder(text.length());
        for (char ch : text.toCharArray()) {
            if (ch >= '٠' && ch <= '٩') sb.append((char) ('0' + (ch - '٠')));
            else if (ch >= '۰' && ch <= '۹') sb.append((char) ('0' + (ch - '۰')));
            else if (ch == '٫') sb.append('.');
            else if (ch == '٬') sb.append(',');
            else sb.append(ch);
        }
        Matcher m = AMOUNT.matcher(sb.toString());
        if (!m.find()) return null;
        return m.group(1) != null ? m.group(1) : m.group(2);
    }

    private static void notifyFound(Context c, String body) {
        SharedPreferences p = prefs(c);
        JSONObject texts;
        try {
            texts = new JSONObject(p.getString("texts", "{}"));
        } catch (JSONException e) {
            texts = new JSONObject();
        }
        String title = texts.optString("title", "New payment found");
        String amount = p.getBoolean("hideAmounts", false) ? null : amountOf(body);
        String line = amount == null
            ? texts.optString("bodyHidden", "Tap to review it in Masrofy.")
            : texts.optString("body", "{amount} EGP. Tap to add it.").replace("{amount}", amount);
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null) {
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, texts.optString("channel", "Payments found"), NotificationManager.IMPORTANCE_DEFAULT));
        }
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse("budgetme://drafts")).setPackage(c.getPackageName()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent pi = PendingIntent.getActivity(c, 3001, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CHANNEL) : new Notification.Builder(c);
        b.setSmallIcon(R.drawable.ic_stat_budget)
            .setContentTitle(title)
            .setContentText(line)
            .setContentIntent(pi)
            .setAutoCancel(true)
            .setOnlyAlertOnce(false);
        if (Build.VERSION.SDK_INT >= 21) b.setVisibility(Notification.VISIBILITY_PRIVATE);
        try {
            nm.notify(NOTIFICATION_ID, b.build());
        } catch (SecurityException ignored) {
            // Notifications not allowed (Android 13+ permission off): the drafts still wait in the app.
        }
    }
}
