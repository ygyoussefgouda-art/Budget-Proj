import { PanelTopOpen } from 'lucide-react';
import { useEffect, useState } from 'react';
import { t } from '../i18n';
import { canQuickAdd } from '../native';
import { addQuickTile, setQuickNote, useQuickNote } from '../quickAdd';
import { useOverlay } from './Overlays';
import { SetGroup, SetRow, SetSwitch } from './SettingRows';

/**
 * 5.6.0 Settings → Reminders (Android app 5.6.0+): add an expense from anywhere. The Quick Settings tile
 * (Android 13+ offers it with the system's own dialog; older Android: add it by editing the tiles) and the
 * optional quiet "Add expense" notification. Hidden in a browser; an older APK says to update.
 */
export default function QuickAddCard() {
  const [ok, setOk] = useState<boolean | null>(null);
  const on = useQuickNote();
  const [busy, setBusy] = useState(false);
  const { toast } = useOverlay();
  useEffect(() => {
    void canQuickAdd().then(setOk);
  }, []);
  if (ok === null) return null;

  const toggle = async (v: boolean) => {
    setBusy(true);
    const shown = await setQuickNote(v);
    setBusy(false);
    if (v && !shown) toast(t('Allow notifications for Masrofy to show this.'));
  };
  const tile = async () => {
    const r = await addQuickTile();
    if (r === 'added') toast(t('Added. Pull down from the top of the screen to find it.'));
    else if (r === 'already') toast(t('It is already in your Quick Settings.'));
    else if (r === 'unsupported') toast(t('Pull down from the top twice, tap the pencil, then drag Add expense into your tiles.'));
  };

  return (
    <SetGroup title={t('Add from anywhere')}>
      {!ok ? (
        <p className="set-note">{t('Update the app to add expenses from the notification shade.')}</p>
      ) : (
        <>
          <p className="set-note">{t('Add an expense without opening the app first. Nothing here shows amounts.')}</p>
          <SetSwitch id="quick-note" label={t('Keep an Add expense button in your notifications')} checked={on} disabled={busy} onChange={(v) => void toggle(v)} />
          <SetRow icon={PanelTopOpen} label={t('Add a Quick Settings tile')} opens={false} onClick={() => void tile()} />
        </>
      )}
    </SetGroup>
  );
}
