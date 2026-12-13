package com.budgetme.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

/**
 * 3.1.0 1×1 widget: today's amount ("185 EGP · left today"), amber when the month is heading over,
 * red when over budget. Without amounts (App lock, the Settings switch, signed out) it says "Masrofy · Open".
 * 5.6.0: in the app's theme colours (WidgetPalette).
 */
public class LeftTodayWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) draw(ctx, mgr, id);
    }

    static void draw(Context ctx, AppWidgetManager mgr, int id) {
        SharedPreferences p = BudgetWidget.prefs(ctx);
        WidgetPalette c = WidgetPalette.of(ctx);
        String amount = p.getString("short", "");
        String label = p.getString("shortLabel", "");
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_left_today);
        BudgetWidget.paintCard(v, c);
        v.setTextViewText(R.id.widget_short, amount.isEmpty() ? ctx.getString(R.string.app_name) : amount);
        v.setTextColor(R.id.widget_short, c.tone(p.getString("tone", "none")));
        v.setTextViewText(R.id.widget_short_label, label.isEmpty() ? ctx.getString(R.string.widget_open) : label);
        v.setTextColor(R.id.widget_short_label, c.mute);
        v.setContentDescription(R.id.widget_root, amount.isEmpty() ? ctx.getString(R.string.widget_open) : amount + ", " + label);
        v.setOnClickPendingIntent(R.id.widget_root, BudgetWidget.openApp(ctx));
        mgr.updateAppWidget(id, v);
    }
}
