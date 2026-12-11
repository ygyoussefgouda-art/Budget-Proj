package com.budgetme.app;

import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;

/**
 * 3.5.0 (owner: "the icons should match every theme"): one launcher alias per theme, each with its own icon. The web
 * app asks for a theme's icon (BudgetNativePlugin.setAppIcon); the switch is stored and applied when the app goes to
 * the background (AppActivity.onStop), because some launchers close an app whose launcher entry changes.
 * Exactly one alias is enabled at a time; Racing Green's is ".MainActivity", the name earlier versions used.
 */
final class AppIcon {
    private AppIcon() {}

    private static final String PREFS = "app_icon";
    private static final String PENDING = "pending";
    /** theme id -> alias class (relative to the package). Racing Green is the default. */
    static final String[][] ALIASES = {
        {"racing-green", ".MainActivity"},
        {"saffron", ".IconSaffron"}, // 5.4.0 (owner), replacing Aubergine Ink
        {"crimson", ".IconCrimson"}, // 5.2.2 (owner): deep-red roses
        {"denim", ".IconDenim"}, // 3.9.10 (owner), replacing Midnight Ink
        {"sea-glass", ".IconSeaGlass"}, // 3.9.10 (owner)
    };

    /**
     * 3.6.9 (owner): the Aero themes are gone; after 3.6.9 Midnight Ink too (replaced by Denim); 5.1.0 Espresso (moved to Denim); 5.4.0 Aubergine Ink (moved to Saffron). Their launcher entries
     * stay in the manifest (with the Racing Green icon) so a phone that showed one is never left without an icon after
     * the update; they are only ever switched off.
     */
    static final String[] RETIRED = {".IconDarkAero", ".IconFrutigerAero", ".IconMidnightInk", ".IconVelvet", ".IconEspresso", ".IconAubergine"}; // 5.1.0 Espresso, 5.4.0 Aubergine Ink

    static boolean isKnown(String theme) {
        for (String[] a : ALIASES) if (a[0].equals(theme)) return true;
        return false;
    }

    /** Remembers the theme whose icon should be shown; it is switched the next time the app goes to the background. */
    static void request(Context ctx, String theme) {
        if (!isKnown(theme)) return;
        prefs(ctx).edit().putString(PENDING, theme).apply();
    }

    static void applyPending(Context ctx) {
        String theme = prefs(ctx).getString(PENDING, null);
        if (theme == null) return;
        prefs(ctx).edit().remove(PENDING).apply();
        PackageManager pm = ctx.getPackageManager();
        String pkg = ctx.getPackageName();
        String wanted = null;
        for (String[] a : ALIASES) if (a[0].equals(theme)) wanted = a[1];
        if (wanted == null) return;
        ComponentName target = new ComponentName(pkg, pkg + wanted);
        if (isEnabled(pm, target, wanted.equals(".MainActivity")) && !retiredShowing(pm, pkg)) return; // already showing
        try {
            // Turn the new one on first, so there is never a moment with no launcher entry at all.
            pm.setComponentEnabledSetting(target, PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP);
            for (String[] a : ALIASES) {
                if (a[1].equals(wanted)) continue;
                pm.setComponentEnabledSetting(new ComponentName(pkg, pkg + a[1]), PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP);
            }
            for (String r : RETIRED) {
                pm.setComponentEnabledSetting(new ComponentName(pkg, pkg + r), PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP);
            }
        } catch (RuntimeException e) {
            // A launcher change is cosmetic: never let it crash the app.
        }
    }

    /**
     * 5.2.2: an update can remove a launcher entry (the owner asked for the old stone theme's to go completely). If
     * none of the known entries is switched on, the app would have no home-screen icon, so the default one comes back;
     * the theme's own icon is then requested again by the web app as usual.
     */
    static void ensureLauncher(Context ctx) {
        try {
            PackageManager pm = ctx.getPackageManager();
            String pkg = ctx.getPackageName();
            for (String[] a : ALIASES) if (isEnabled(pm, new ComponentName(pkg, pkg + a[1]), a[1].equals(".MainActivity"))) return;
            pm.setComponentEnabledSetting(new ComponentName(pkg, pkg + ".MainActivity"), PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP);
        } catch (RuntimeException e) {
            // cosmetic: never crash over the launcher entry
        }
    }

    private static boolean retiredShowing(PackageManager pm, String pkg) {
        for (String r : RETIRED) if (isEnabled(pm, new ComponentName(pkg, pkg + r), false)) return true;
        return false;
    }

    private static boolean isEnabled(PackageManager pm, ComponentName c, boolean enabledByDefault) {
        int s = pm.getComponentEnabledSetting(c);
        if (s == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT) return enabledByDefault;
        return s == PackageManager.COMPONENT_ENABLED_STATE_ENABLED;
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
