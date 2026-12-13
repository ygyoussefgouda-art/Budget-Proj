package com.budgetme.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.view.View;
import android.widget.RemoteViews;

/**
 * 3.1.0 2×2 widget "This month": a ring with the share of the month's money used, days left,
 * "1,200 EGP of 5,000 EGP" and On track / Heading over / Over budget. Tapping it opens the Budget tab.
 * Without amounts the ring is empty and the status line says "Open Masrofy to see your month."
 * 5.6.0: in the app's theme colours; the ring is one small picture drawn here (a RemoteViews ProgressBar
 * can't be recoloured before Android 12).
 */
public class MonthWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) draw(ctx, mgr, id);
    }

    static void draw(Context ctx, AppWidgetManager mgr, int id) {
        SharedPreferences p = BudgetWidget.prefs(ctx);
        WidgetPalette c = WidgetPalette.of(ctx);
        String tone = p.getString("tone", "none");
        int pct = p.getInt("mPct", -1);
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_month);
        BudgetWidget.paintCard(v, c);

        String title = p.getString("mTitle", "");
        v.setTextViewText(R.id.widget_m_title, title.isEmpty() ? ctx.getString(R.string.widget_month_label) : title);
        v.setTextColor(R.id.widget_m_title, c.text);
        v.setTextViewText(R.id.widget_m_days, p.getString("mDays", ""));
        v.setTextColor(R.id.widget_m_days, c.mute);

        // -1 = no amounts: just the empty track.
        int fill = "over".equals(tone) ? c.red : "warn".equals(tone) ? c.amber : c.accentText;
        v.setImageViewBitmap(R.id.widget_ring, ring(ctx, Math.max(0, pct), c.line, fill));
        String pctText = p.getString("mPctText", "");
        v.setTextViewText(R.id.widget_m_pct, pctText.isEmpty() ? "–" : pctText);
        v.setTextColor(R.id.widget_m_pct, c.tone(tone));

        String used = p.getString("mUsed", "");
        v.setTextViewText(R.id.widget_m_used, used);
        v.setTextColor(R.id.widget_m_used, c.text2);
        v.setViewVisibility(R.id.widget_m_used, used.isEmpty() ? View.GONE : View.VISIBLE);
        String status = p.getString("mStatus", "");
        v.setTextViewText(R.id.widget_m_status, status.isEmpty() ? ctx.getString(R.string.widget_open) : status);
        v.setTextColor(R.id.widget_m_status, "over".equals(tone) || "warn".equals(tone) ? c.tone(tone) : c.accentText);

        v.setOnClickPendingIntent(R.id.widget_root, BudgetWidget.openLink(ctx, "budgetme://budget", 12));
        mgr.updateAppWidget(id, v);
    }

    /** The ring: a full track, then the used share clockwise from the top (same size as the 3.1.0 ring). */
    private static Bitmap ring(Context ctx, int pct, int track, int fill) {
        float d = ctx.getResources().getDisplayMetrics().density;
        int size = Math.max(1, Math.round(64 * d));
        float stroke = 6.4f * d;
        Bitmap b = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(b);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(stroke);
        float r = size / 2.7f + stroke / 2f;
        RectF box = new RectF(size / 2f - r, size / 2f - r, size / 2f + r, size / 2f + r);
        paint.setColor(track);
        canvas.drawOval(box, paint);
        if (pct > 0) {
            paint.setColor(fill);
            paint.setStrokeCap(Paint.Cap.ROUND);
            canvas.drawArc(box, -90f, Math.min(100, pct) * 3.6f, false, paint);
        }
        return b;
    }
}
