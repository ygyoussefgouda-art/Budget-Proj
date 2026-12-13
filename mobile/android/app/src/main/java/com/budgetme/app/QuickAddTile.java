package com.budgetme.app;

import android.app.PendingIntent;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;

/**
 * 5.6.0 Quick Settings tile "Add expense": pull down the notification shade, tap it, and the Add expense form
 * opens (budgetme://add-expense, like the shortcut and the widgets). On a locked phone Android asks to unlock
 * first. The label follows the app's language (the "add" text the web app sends with the widgets).
 */
public class QuickAddTile extends TileService {
    @Override
    public void onStartListening() {
        Tile tile = getQsTile();
        if (tile == null) return;
        String add = BudgetWidget.prefs(this).getString("add", "");
        if (!add.isEmpty()) tile.setLabel(add);
        tile.setState(Tile.STATE_ACTIVE);
        tile.updateTile();
    }

    @Override
    public void onClick() {
        if (isLocked()) unlockAndRun(this::openForm);
        else openForm();
    }

    @SuppressWarnings("deprecation")
    private void openForm() {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("budgetme://add-expense"), this, AppActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (Build.VERSION.SDK_INT >= 34) {
            startActivityAndCollapse(PendingIntent.getActivity(this, 21, i, BudgetWidget.FLAGS));
        } else {
            startActivityAndCollapse(i);
        }
    }
}
