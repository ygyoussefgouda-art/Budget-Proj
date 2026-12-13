import { PanelTopOpen } from 'lucide-react';
import { useEffect, useState } from 'react';
import { t } from '../i18n';
import { canQuickAdd } from '../native';
import { addQuickTile, setQuickNote, useQuickNote } from '../quickAdd';
import { useOverlay } from './Overlays';
import { Card, SectionTitle } from './ui';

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
    <Card>
      <SectionTitle trailing={<PanelTopOpen size={18} className="mute" />}>{t('Add from anywhere')}</SectionTitle>
      {!ok ? (
        <p className="small mute">{t('Update the app to add expenses from the notification shade.')}</p>
      ) : (
        <>
          <p className="small mute">{t('Add an expense without opening the app first. Nothing here shows amounts.')}</p>
          <div className="toggle-row">
            <label className="grow small" htmlFor="quick-note">
              {t('Keep an Add expense button in your notifications')}
            </label>
            <input id="quick-note" type="checkbox" className="switch" checked={on} disabled={busy} onChange={(e) => void toggle(e.target.checked)} />
          </div>
          <div className="stack" style={{ marginTop: 10 }}>
            <button type="button" className="btn tonal block" onClick={() => void tile()}>
              <PanelTopOpen size={18} aria-hidden="true" /> {t('Add a Quick Settings tile')}
            </button>
          </div>
        </>
      )}
    </Card>
  );
}
