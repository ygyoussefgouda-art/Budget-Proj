package com.budgetme.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.SharedPreferences;
import android.view.View;
import android.widget.RemoteViews;

/**
 * 3.1.0 2×2 widget "This month": a ring with the share of the month's money used, days left,
 * "1,200 EGP of 5,000 EGP" and On track / Heading over / Over budget. Tapping it opens the Budget tab.
 * Without amounts the ring is empty and the status line says "Open Masrofy to see your month."
 */
public class MonthWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) draw(ctx, mgr, id);
    }

    static void draw(Context ctx, AppWidgetManager mgr, int id) {
        SharedPreferences p = BudgetWidget.prefs(ctx);
        String tone = p.getString("tone", "none");
        int pct = p.getInt("mPct", -1);
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_month);

        String title = p.getString("mTitle", "");
        v.setTextViewText(R.id.widget_m_title, title.isEmpty() ? ctx.getString(R.string.widget_month_label) : title);
        v.setTextViewText(R.id.widget_m_days, p.getString("mDays", ""));

        // One ring per colour; the others stay hidden. -1 = no amounts: an empty grey ring.
        int ring = "over".equals(tone) ? R.id.widget_ring_over : "warn".equals(tone) ? R.id.widget_ring_warn : R.id.widget_ring_ok;
        for (int r : new int[] {R.id.widget_ring_ok, R.id.widget_ring_warn, R.id.widget_ring_over}) {
            v.setViewVisibility(r, r == ring ? View.VISIBLE : View.GONE);
        }
        v.setProgressBar(ring, 100, Math.max(0, pct), false);
        String pctText = p.getString("mPctText", "");
        v.setTextViewText(R.id.widget_m_pct, pctText.isEmpty() ? "–" : pctText);
        v.setTextColor(R.id.widget_m_pct, BudgetWidget.toneColor(tone));

        String used = p.getString("mUsed", "");
        v.setTextViewText(R.id.widget_m_used, used);
        v.setViewVisibility(R.id.widget_m_used, used.isEmpty() ? View.GONE : View.VISIBLE);
        String status = p.getString("mStatus", "");
        v.setTextViewText(R.id.widget_m_status, status.isEmpty() ? ctx.getString(R.string.widget_open) : status);
        int statusColor = "over".equals(tone) || "warn".equals(tone) ? BudgetWidget.toneColor(tone) : android.graphics.Color.parseColor("#8FB59C");
        v.setTextColor(R.id.widget_m_status, statusColor);

        v.setOnClickPendingIntent(R.id.widget_root, BudgetWidget.openLink(ctx, "budgetme://budget", 12));
        mgr.updateAppWidget(id, v);
    }
}
