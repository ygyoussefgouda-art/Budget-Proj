package com.budgetme.app;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.webkit.CookieManager;

import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.fragment.app.FragmentActivity;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Masrofy's own native features, kept small and free of third-party code:
 *  - self-update: download the APK named in latest.json, check size + SHA-256 + package name +
 *    a higher versionCode, then hand it to Android's installer (docs/ANDROID_SELF_UPDATE.md);
 *  - fingerprint / face unlock for the app lock (the PIN stays as the fallback);
 *  - open this app's system settings (permissions that were permanently denied);
 *  - the home-screen widget's text (BudgetWidget);
 *  - 3.0.0: receiving one shared picture (a transfer screenshot) for a loan request;
 *  - 3.11.0: handing a planned expense to the phone's calendar app (no calendar permission);
 *  - 5.0.0: payment alerts: notifications and SMS from the apps and senders the user picked, kept on the phone
 *    for drafts (CaptureStore, PaymentListenerService, SmsReceiver). RECEIVE_SMS only, never the SMS inbox.
 */
@CapacitorPlugin(name = "BudgetNative", permissions = { @Permission(alias = "sms", strings = { Manifest.permission.RECEIVE_SMS }) })
public class BudgetNativePlugin extends Plugin {
    private static final String APK_MIME = "application/vnd.android.package-archive";
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private volatile boolean cancelled = false;

    private File updatesDir() {
        File dir = new File(getContext().getCacheDir(), "updates");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    private long installedVersionCode() throws PackageManager.NameNotFoundException {
        PackageInfo pi = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
        return Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode;
    }

    // ---------- version + install permission ----------

    @PluginMethod
    public void getInstalledVersion(PluginCall call) {
        try {
            PackageInfo pi = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            JSObject r = new JSObject();
            r.put("versionCode", installedVersionCode());
            r.put("versionName", pi.versionName);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Could not read the app version.", "version", e);
        }
    }

    @PluginMethod
    public void canInstall(PluginCall call) {
        boolean ok = Build.VERSION.SDK_INT < 26 || getContext().getPackageManager().canRequestPackageInstalls();
        JSObject r = new JSObject();
        r.put("value", ok);
        call.resolve(r);
    }

    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 26) {
            Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
        }
        call.resolve();
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    // ---------- 3.11.0: phone calendar ----------

    /**
     * Opens the phone's own calendar app on a new all-day event, filled in (title, day, notes). The user saves it
     * there. No calendar permission: Masrofy never reads or writes the calendar itself. Resolves { opened: false }
     * when no calendar app can take it.
     */
    @PluginMethod
    public void addCalendarEvent(PluginCall call) {
        String title = call.getString("title", "");
        String date = call.getString("date", "");
        String notes = call.getString("notes", "");
        if (!date.matches("\\d{4}-\\d{2}-\\d{2}")) {
            call.reject("The date is not valid.", "date");
            return;
        }
        // All-day events are stored at UTC midnight.
        java.util.Calendar c = java.util.Calendar.getInstance(java.util.TimeZone.getTimeZone("UTC"));
        c.clear();
        c.set(Integer.parseInt(date.substring(0, 4)), Integer.parseInt(date.substring(5, 7)) - 1, Integer.parseInt(date.substring(8, 10)));
        long start = c.getTimeInMillis();
        Intent i = new Intent(Intent.ACTION_INSERT)
            .setData(android.provider.CalendarContract.Events.CONTENT_URI)
            .putExtra(android.provider.CalendarContract.Events.TITLE, title)
            .putExtra(android.provider.CalendarContract.Events.DESCRIPTION, notes)
            .putExtra(android.provider.CalendarContract.EXTRA_EVENT_ALL_DAY, true)
            .putExtra(android.provider.CalendarContract.EXTRA_EVENT_BEGIN_TIME, start)
            .putExtra(android.provider.CalendarContract.EXTRA_EVENT_END_TIME, start + 24L * 60 * 60 * 1000);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        JSObject r = new JSObject();
        try {
            getContext().startActivity(i);
            r.put("opened", true);
        } catch (android.content.ActivityNotFoundException e) {
            r.put("opened", false);
        }
        call.resolve(r);
    }

    // ---------- home-screen widget ----------

    /** New text for the widget (sent by the web app, already translated; no amounts while App lock is on). */
    @PluginMethod
    public void updateWidget(PluginCall call) {
        java.util.Map<String, String> text = new java.util.HashMap<>();
        for (String[] f : BudgetWidget.FIELDS) text.put(f[0], call.getString(f[0], ""));
        if (text.get("title").isEmpty()) text.put("title", "Masrofy");
        BudgetWidget.save(getContext(), text, call.getInt("mPct", -1));
        call.resolve();
    }

    // ---------- 5.6.0 quick add from anywhere ----------

    /** The quiet "Add expense" notification on or off (QuickAddNotice). Resolves { shown }. */
    @PluginMethod
    public void setQuickAddNotice(PluginCall call) {
        boolean shown = QuickAddNotice.set(
            getContext(),
            Boolean.TRUE.equals(call.getBoolean("on", false)),
            call.getString("title", ""),
            call.getString("text", ""),
            call.getString("action", ""),
            call.getString("channel", "")
        );
        JSObject r = new JSObject();
        r.put("shown", shown);
        call.resolve(r);
    }

    /**
     * Android 13+: the system's own "Add this tile to Quick Settings?" dialog for the Add expense tile.
     * Resolves { result: added | already | not_added | unsupported }; older Android: unsupported (add it by hand).
     */
    @PluginMethod
    public void requestAddTile(final PluginCall call) {
        if (Build.VERSION.SDK_INT < 33) {
            JSObject r = new JSObject();
            r.put("result", "unsupported");
            call.resolve(r);
            return;
        }
        android.app.StatusBarManager sbm = getContext().getSystemService(android.app.StatusBarManager.class);
        if (sbm == null) {
            JSObject r = new JSObject();
            r.put("result", "unsupported");
            call.resolve(r);
            return;
        }
        String label = call.getString("label", "");
        if (label == null || label.isEmpty()) label = getContext().getString(R.string.shortcut_add_expense);
        sbm.requestAddTileService(
            new android.content.ComponentName(getContext(), QuickAddTile.class),
            label,
            android.graphics.drawable.Icon.createWithResource(getContext(), R.drawable.ic_tile_add),
            getContext().getMainExecutor(),
            code -> {
                JSObject r = new JSObject();
                r.put("result", code == android.app.StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ADDED ? "added"
                    : code == android.app.StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ALREADY_ADDED ? "already"
                    : code == android.app.StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_NOT_ADDED ? "not_added" : "unsupported");
                call.resolve(r);
            }
        );
    }

    // ---------- self-update ----------

    @PluginMethod
    public void download(final PluginCall call) {
        final String url = call.getString("url");
        final String sha256 = call.getString("sha256", "");
        final Long size = call.getLong("size");
        if (url == null || !url.startsWith("https://")) {
            call.reject("Updates are only downloaded over HTTPS.", "bad_url");
            return;
        }
        // Only from the app's own server.
        String server = getBridge().getConfig().getServerUrl();
        try {
            if (server != null && !new URL(server).getHost().equalsIgnoreCase(new URL(url).getHost())) {
                call.reject("Updates are only downloaded from this app's own server.", "bad_url");
                return;
            }
        } catch (Exception e) {
            call.reject("Bad update address.", "bad_url");
            return;
        }
        if (sha256 == null || !sha256.matches("^[0-9a-fA-F]{64}$")) {
            call.reject("The update has no valid checksum.", "bad_manifest");
            return;
        }
        cancelled = false;
        io.execute(() -> {
            File out = new File(updatesDir(), "update.apk");
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(15000);
                c.setReadTimeout(30000);
                c.setInstanceFollowRedirects(false); // stays on our server
                String cookie = CookieManager.getInstance().getCookie(url); // signed-in session, if the server wants one
                if (cookie != null) c.setRequestProperty("Cookie", cookie);
                if (c.getResponseCode() != 200) throw new UpdateError("http", "The server didn't send the update (" + c.getResponseCode() + ").");
                long total = size != null ? size : c.getContentLengthLong();
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                long received = 0;
                int lastPct = -1;
                try (InputStream in = c.getInputStream(); FileOutputStream fo = new FileOutputStream(out)) {
                    byte[] buf = new byte[64 * 1024];
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        if (cancelled) throw new UpdateError("cancelled", "Download cancelled.");
                        fo.write(buf, 0, n);
                        md.update(buf, 0, n);
                        received += n;
                        if (total > 0 && received > total + 1024) throw new UpdateError("size", "The download is bigger than expected.");
                        int pct = total > 0 ? (int) (received * 100 / total) : -1;
                        if (pct != lastPct) {
                            lastPct = pct;
                            JSObject p = new JSObject();
                            p.put("received", received);
                            p.put("total", total);
                            notifyListeners("downloadProgress", p);
                        }
                    }
                }
                if (size != null && received != size) throw new UpdateError("size", "The download was damaged. Try again.");
                StringBuilder hex = new StringBuilder();
                for (byte b : md.digest()) hex.append(String.format(Locale.ROOT, "%02x", b));
                if (!hex.toString().equalsIgnoreCase(sha256)) throw new UpdateError("checksum", "The download was damaged. Try again.");
                PackageInfo info = getContext().getPackageManager().getPackageArchiveInfo(out.getPath(), 0);
                if (info == null || !getContext().getPackageName().equals(info.packageName)) throw new UpdateError("package", "This file is not a Masrofy update.");
                long code = Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
                if (code <= installedVersionCode()) throw new UpdateError("version", "This version is already installed.");
                JSObject r = new JSObject();
                r.put("path", out.getAbsolutePath());
                r.put("versionCode", code);
                call.resolve(r);
            } catch (UpdateError e) {
                out.delete();
                call.reject(e.getMessage(), e.code);
            } catch (Exception e) {
                out.delete();
                call.reject("Download failed. Check your connection and storage, then try again.", "network", e);
            } finally {
                if (c != null) c.disconnect();
            }
        });
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        cancelled = true;
        call.resolve();
    }

    @PluginMethod
    public void install(PluginCall call) {
        String path = call.getString("path");
        File f = path == null ? null : new File(path);
        try {
            if (f == null || !f.exists() || !f.getCanonicalPath().startsWith(updatesDir().getCanonicalPath() + File.separator)) {
                call.reject("Nothing to install.", "missing");
                return;
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(uri, APK_MIME);
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not open the installer.", "install", e);
        }
    }

    /** Old downloads are removed when the app starts. */
    @PluginMethod
    public void cleanup(PluginCall call) {
        File[] files = updatesDir().listFiles();
        if (files != null) for (File f : files) f.delete();
        call.resolve();
    }

    // ---------- 3.0.0: pictures shared INTO the app (InstaPay → Share → Masrofy) ----------

    private static final long SHARED_MAX_BYTES = 6L * 1024 * 1024; // same cap as receipts on the server
    private File sharedFile = null;
    private String sharedMime = null;

    @Override
    public void load() {
        receiveShare(getActivity().getIntent());
        // 5.0.0: tell the web app when a payment alert arrives (retained until it listens).
        CaptureStore.listener = (pending) -> {
            JSObject r = new JSObject();
            r.put("pending", pending);
            notifyListeners("captured", r, true);
        };
        CaptureStore.foreground = true;
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        CaptureStore.foreground = true;
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        CaptureStore.foreground = false;
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        receiveShare(intent);
    }

    /** Copies one shared picture (JPEG, PNG or WebP, up to 6 MB) into the app's cache and tells the web app. */
    private void receiveShare(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        Uri uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        getActivity().setIntent(new Intent()); // handled once, not again after a rotation or restart
        if (uri == null) return;
        String mime = getContext().getContentResolver().getType(uri);
        if (mime == null || !(mime.equals("image/jpeg") || mime.equals("image/png") || mime.equals("image/webp"))) return;
        final String type = mime;
        io.execute(() -> {
            File dir = new File(getContext().getCacheDir(), "shared");
            if (!dir.exists()) dir.mkdirs();
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) f.delete();
            File out = new File(dir, "shared-image");
            long n = 0;
            try (InputStream in = getContext().getContentResolver().openInputStream(uri); FileOutputStream fo = new FileOutputStream(out)) {
                if (in == null) return;
                byte[] buf = new byte[64 * 1024];
                int r;
                while ((r = in.read(buf)) != -1) {
                    n += r;
                    if (n > SHARED_MAX_BYTES) throw new Exception("too big");
                    fo.write(buf, 0, r);
                }
            } catch (Exception e) {
                out.delete();
                JSObject err = new JSObject();
                err.put("error", "too_big");
                notifyListeners("sharedImage", err, true);
                return;
            }
            sharedFile = out;
            sharedMime = type;
            notifyListeners("sharedImage", new JSObject(), true); // retained until the web app listens
        });
    }

    /** Hands the waiting shared picture to the web app (base64) and forgets it; empty when there is none. */
    @PluginMethod
    public void takeSharedImage(PluginCall call) {
        File f = sharedFile;
        String mime = sharedMime;
        sharedFile = null;
        sharedMime = null;
        JSObject r = new JSObject();
        if (f == null || !f.exists()) {
            call.resolve(r);
            return;
        }
        try (InputStream in = new java.io.FileInputStream(f)) {
            byte[] data = new byte[(int) f.length()];
            int off = 0;
            int got;
            while (off < data.length && (got = in.read(data, off, data.length - off)) != -1) off += got;
            r.put("data", android.util.Base64.encodeToString(data, android.util.Base64.NO_WRAP));
            r.put("mime", mime);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Could not read the shared picture.", "read", e);
        } finally {
            f.delete();
        }
    }

    // ---------- fingerprint / face unlock ----------

    private static final int AUTHENTICATORS = BiometricManager.Authenticators.BIOMETRIC_WEAK;

    @PluginMethod
    public void biometricStatus(PluginCall call) {
        int s = BiometricManager.from(getContext()).canAuthenticate(AUTHENTICATORS);
        JSObject r = new JSObject();
        r.put("available", s == BiometricManager.BIOMETRIC_SUCCESS);
        // "none_enrolled": the phone can do it, but no fingerprint/face is set up in Android settings.
        r.put("reason", s == BiometricManager.BIOMETRIC_SUCCESS ? "ok"
            : s == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED ? "none_enrolled"
            : s == BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE || s == BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE ? "no_hardware"
            : "unavailable");
        call.resolve(r);
    }

    @PluginMethod
    public void biometricVerify(final PluginCall call) {
        final String title = call.getString("title", "Masrofy");
        final String subtitle = call.getString("subtitle", "");
        final String cancel = call.getString("cancel", "Use PIN");
        getActivity().runOnUiThread(() -> {
            try {
                BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                    .setTitle(title)
                    .setSubtitle(subtitle)
                    .setNegativeButtonText(cancel)
                    .setAllowedAuthenticators(AUTHENTICATORS)
                    .setConfirmationRequired(false)
                    .build();
                BiometricPrompt prompt = new BiometricPrompt((FragmentActivity) getActivity(), ContextCompat.getMainExecutor(getContext()),
                    new BiometricPrompt.AuthenticationCallback() {
                        @Override
                        public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                            JSObject r = new JSObject();
                            r.put("verified", true);
                            call.resolve(r);
                        }

                        @Override
                        public void onAuthenticationError(int code, @NonNull CharSequence msg) {
                            // Cancelled, "Use PIN", too many tries...: the app falls back to the PIN pad.
                            JSObject r = new JSObject();
                            r.put("verified", false);
                            r.put("code", code);
                            r.put("message", msg.toString());
                            call.resolve(r);
                        }
                        // onAuthenticationFailed: a finger that didn't match; Android keeps the prompt open.
                    });
                prompt.authenticate(info);
            } catch (Exception e) {
                call.reject("Fingerprint unlock is not available.", "unavailable", e);
            }
        });
    }

    private static class UpdateError extends Exception {
        final String code;

        UpdateError(String code, String message) {
            super(message);
            this.code = code;
        }
    }

    /** 3.5.0: the launcher icon follows the theme; switched when the app goes to the background (AppIcon). */
    @PluginMethod
    public void setAppIcon(PluginCall call) {
        String theme = call.getString("theme", "");
        if (!AppIcon.isKnown(theme)) {
            call.reject("Unknown theme");
            return;
        }
        AppIcon.request(getContext(), theme);
        call.resolve();
    }

    // ---------- 5.0.0: payment alerts ----------

    @PluginMethod
    public void captureStatus(PluginCall call) {
        JSObject r = new JSObject();
        r.put("notificationAccess", NotificationManagerCompat.getEnabledListenerPackages(getContext()).contains(getContext().getPackageName()));
        PermissionState sms = getPermissionState("sms");
        r.put("sms", sms == PermissionState.GRANTED ? "granted" : sms == PermissionState.DENIED ? "denied" : "prompt");
        r.put("pending", CaptureStore.items(getContext()).length());
        call.resolve(r);
    }

    @PluginMethod
    public void openNotificationAccess(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not open notification access settings.", "unavailable", e);
        }
    }

    @PluginMethod
    public void requestSms(PluginCall call) {
        if (getPermissionState("sms") == PermissionState.GRANTED) {
            smsResult(call);
            return;
        }
        requestPermissionForAlias("sms", call, "smsResult");
    }

    @PermissionCallback
    private void smsResult(PluginCall call) {
        PermissionState s = getPermissionState("sms");
        JSObject r = new JSObject();
        r.put("sms", s == PermissionState.GRANTED ? "granted" : s == PermissionState.DENIED ? "denied" : "prompt");
        call.resolve(r);
    }

    /** Which apps (package names) and SMS senders to keep alerts from, and the notification's words in the app's language. */
    @PluginMethod
    public void setCaptureSources(PluginCall call) {
        JSArray packages = call.getArray("packages", new JSArray());
        JSArray senders = call.getArray("senders", new JSArray());
        JSObject texts = call.getObject("texts", new JSObject());
        CaptureStore.setSources(getContext(), packages, senders, Boolean.TRUE.equals(call.getBoolean("hideAmounts", false)), texts);
        call.resolve();
    }

    /** Apps that showed a notification in the last day (names only), so the user can pick their bank's app. */
    @PluginMethod
    public void recentApps(PluginCall call) {
        JSONObject seen = CaptureStore.seenApps(getContext());
        PackageManager pm = getContext().getPackageManager();
        JSArray apps = new JSArray();
        java.util.Iterator<String> keys = seen.keys();
        while (keys.hasNext()) {
            String pkg = keys.next();
            JSObject a = new JSObject();
            a.put("package", pkg);
            String label = pkg;
            try {
                label = pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString();
            } catch (Exception ignored) {
                // Not visible to this app: show the package name.
            }
            a.put("label", label);
            a.put("time", seen.optLong(pkg));
            apps.put(a);
        }
        JSObject r = new JSObject();
        r.put("apps", apps);
        call.resolve(r);
    }

    /** The alerts waiting on the phone (they stay until the web app acks them). */
    @PluginMethod
    public void takeCaptures(PluginCall call) {
        JSObject r = new JSObject();
        try {
            r.put("items", new JSArray(CaptureStore.items(getContext()).toString()));
        } catch (Exception e) {
            r.put("items", new JSArray());
        }
        call.resolve(r);
    }

    @PluginMethod
    public void ackCaptures(PluginCall call) {
        JSArray ids = call.getArray("ids", new JSArray());
        CaptureStore.remove(getContext(), ids);
        call.resolve();
    }

    @PluginMethod
    public void clearCaptures(PluginCall call) {
        CaptureStore.clear(getContext());
        call.resolve();
    }}
