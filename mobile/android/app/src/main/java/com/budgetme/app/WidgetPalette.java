package com.budgetme.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Color;

/**
 * 5.6.0: the widgets wear the app's theme. The web app reads its own colour tokens (for light and dark) and sends
 * them with the widget text (wDark / wLight: ten #RRGGBB colours, comma-separated) plus wMode (dark, light or
 * system). "system" follows the phone's dark mode each time a widget is drawn. Until the app has sent colours
 * (or with an older web app), the widgets keep their 3.1.0 dark Racing Green look.
 */
final class WidgetPalette {
    final int bg, mute, text, text2, accentText, accent, onAccent, line, amber, red;

    private WidgetPalette(int[] c) {
        bg = c[0]; mute = c[1]; text = c[2]; text2 = c[3]; accentText = c[4];
        accent = c[5]; onAccent = c[6]; line = c[7]; amber = c[8]; red = c[9];
    }

    /** The 3.1.0 colours: card, title, numbers, labels, green text, + button, its "+", ring track, amber, red. */
    private static final int[] FALLBACK = {
        0xFF0E1A14, 0xFF9DB0A5, 0xFFEEF3EF, 0xFFC3CFC8, 0xFF8FB59C, 0xFF004225, 0xFFFFFFFF, 0xFF24322B, 0xFFEDB453, 0xFFF2877A,
    };

    static WidgetPalette of(Context ctx) {
        SharedPreferences p = BudgetWidget.prefs(ctx);
        String mode = p.getString("wMode", "");
        boolean night = "dark".equals(mode)
            || (!"light".equals(mode)
                && (ctx.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES);
        if (mode.isEmpty()) night = true; // nothing sent yet: the old dark look
        int[] c = parse(p.getString(night ? "wDark" : "wLight", ""));
        return new WidgetPalette(c != null ? c : FALLBACK);
    }

    private static int[] parse(String s) {
        if (s == null || s.isEmpty()) return null;
        String[] parts = s.split(",");
        if (parts.length != FALLBACK.length) return null;
        int[] out = new int[parts.length];
        try {
            for (int i = 0; i < parts.length; i++) {
                String h = parts[i].trim();
                if (!h.matches("#[0-9a-fA-F]{6}")) return null;
                out[i] = Color.parseColor(h);
            }
        } catch (IllegalArgumentException e) {
            return null;
        }
        return out;
    }

    /** A number's colour: over budget, heading over, or on track. */
    int tone(String tone) {
        if ("over".equals(tone)) return red;
        if ("warn".equals(tone)) return amber;
        return text;
    }
}
