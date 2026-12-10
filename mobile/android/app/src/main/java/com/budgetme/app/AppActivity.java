package com.budgetme.app;

/**
 * 3.5.0: the app's real activity. The launcher entries are activity-aliases of it (one per theme, see AppIcon and
 * the manifest), so the home-screen icon can follow the theme. The first alias keeps the old ".MainActivity" name,
 * so home-screen icons and shortcuts made by earlier versions keep working after the update.
 */
public class AppActivity extends MainActivity {
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // 5.2.2: if an update removed the launcher entry that was showing, put the default one back.
        AppIcon.ensureLauncher(this);
    }

    @Override
    public void onStop() {
        super.onStop();
        // Switch the launcher icon while the app is in the background, so it never closes in front of the user.
        AppIcon.applyPending(this);
    }
}
