package com.budgetme.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import java.util.Map;

/**
 * Home-screen widget: "Left today" (or "Over budget") and a + button for Quick add (3×1).
 * Also holds what every Masrofy widget shows (3.1.0: QuickAddWidget, LeftTodayWidget, MonthWidget).
 * The web app sends the text (already translated and formatted) through BudgetNativePlugin.updateWidget;
 * it never holds amounts while App lock is on, with "Show amounts on widgets" off, or after signing out.
 * Kept in private app storage (not in backups: allowBackup=false), so it survives a restart.
 */
public class BudgetWidget extends AppWidgetProvider {
    static final String PREFS = "budget_widget";

    /** Text fields the web app may send, with their longest allowed length. */
    static final String[][] FIELDS = {
        {"title", "40"}, {"value", "40"}, {"sub", "80"}, {"add", "40"},
        {"short", "24"}, {"shortLabel", "24"}, {"tone", "8"},
        {"mTitle", "40"}, {"mDays", "40"}, {"mPctText", "8"}, {"mUsed", "80"}, {"mStatus", "80"},
        // 5.6.0: the theme (WidgetPalette): dark / light / system, and ten colours for each mode
        {"wMode", "8"}, {"wDark", "100"}, {"wLight", "100"},
    };

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) draw(ctx, mgr, id);
    }

    /** Stores the text and redraws every Masrofy widget on the home screen. */
    static void save(Context ctx, Map<String, String> text, int pct) {
        SharedPreferences.Editor e = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit();
        for (String[] f : FIELDS) e.putString(f[0], cap(text.get(f[0]), Integer.parseInt(f[1])));
        e.putInt("mPct", Math.max(-1, Math.min(100, pct)));
        e.apply();
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        for (int id : mgr.getAppWidgetIds(new ComponentName(ctx, BudgetWidget.class))) draw(ctx, mgr, id);
        for (int id : mgr.getAppWidgetIds(new ComponentName(ctx, QuickAddWidget.class))) QuickAddWidget.draw(ctx, mgr, id);
        for (int id : mgr.getAppWidgetIds(new ComponentName(ctx, LeftTodayWidget.class))) LeftTodayWidget.draw(ctx, mgr, id);
        for (int id : mgr.getAppWidgetIds(new ComponentName(ctx, MonthWidget.class))) MonthWidget.draw(ctx, mgr, id);
    }

    static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static String cap(String s, int max) {
        if (s == null) return "";
        return s.length() > max ? s.substring(0, max) : s;
    }

    /** 5.6.0: the card behind every widget, in the theme's card colour. */
    static void paintCard(RemoteViews v, WidgetPalette c) {
        v.setInt(R.id.widget_bg, "setColorFilter", c.bg);
    }

    /** 5.6.0: the round + button, in the theme's button colour with its own "+" colour. */
    static void paintAdd(RemoteViews v, WidgetPalette c) {
        v.setInt(R.id.widget_add_bg, "setColorFilter", c.accent);
        v.setTextColor(R.id.widget_add, c.onAccent);
    }

    static final int FLAGS = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

    /** Opens the app as it was. */
    static PendingIntent openApp(Context ctx) {
        Intent open = new Intent(ctx, AppActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(ctx, 0, open, FLAGS);
    }

    /** Opens a budgetme:// link inside the app (add-expense = Quick add, budget = the Budget tab). */
    static PendingIntent openLink(Context ctx, String link, int requestCode) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(link), ctx, AppActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(ctx, requestCode, i, FLAGS);
    }

    private static void draw(Context ctx, AppWidgetManager mgr, int id) {
        SharedPreferences p = prefs(ctx);
        String value = p.getString("value", "");
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.budget_widget);
        WidgetPalette c = WidgetPalette.of(ctx);
        paintCard(v, c);
        paintAdd(v, c);
        v.setTextColor(R.id.widget_title, c.mute);
        v.setTextColor(R.id.widget_value, c.text);
        v.setTextColor(R.id.widget_sub, c.accentText);
        v.setTextViewText(R.id.widget_title, p.getString("title", "Masrofy"));
        v.setTextViewText(R.id.widget_value, value);
        v.setViewVisibility(R.id.widget_value, value.isEmpty() ? View.GONE : View.VISIBLE);
        v.setTextViewText(R.id.widget_sub, p.getString("sub", ctx.getString(R.string.widget_open)));
        String add = p.getString("add", ctx.getString(R.string.shortcut_add_expense));
        v.setContentDescription(R.id.widget_add, add);
        v.setOnClickPendingIntent(R.id.widget_root, openApp(ctx));
        // Same link as the "Add expense" home-screen shortcut: opens Quick add.
        v.setOnClickPendingIntent(R.id.widget_add, openLink(ctx, "budgetme://add-expense", 1));
        mgr.updateAppWidget(id, v);
    }
}
