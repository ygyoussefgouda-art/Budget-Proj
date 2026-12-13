package com.budgetme.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;

/** 3.1.0 1×1 widget: one tap opens the Add expense form (budgetme://add-expense). Shows no amounts. 5.6.0: theme colours. */
public class QuickAddWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) draw(ctx, mgr, id);
    }

    static void draw(Context ctx, AppWidgetManager mgr, int id) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_quick_add);
        WidgetPalette c = WidgetPalette.of(ctx);
        BudgetWidget.paintCard(v, c);
        BudgetWidget.paintAdd(v, c);
        v.setTextColor(R.id.widget_add_label, c.text2);
        // The app sends "Add expense" in the user's app language (it can differ from the phone's).
        String add = BudgetWidget.prefs(ctx).getString("add", "");
        if (!add.isEmpty()) v.setContentDescription(R.id.widget_root, add);
        v.setOnClickPendingIntent(R.id.widget_root, BudgetWidget.openLink(ctx, "budgetme://add-expense", 11));
        mgr.updateAppWidget(id, v);
    }
}
