/**
 * 3.0.0: "What's new" opens once after an update (for people who already used the app; a brand-new account gets
 * the tutorial instead), and lives under More → What's new.
 */
import { ArrowLeft, ChevronDown } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { locale, t } from '../i18n';
import { useApp } from '../state';
import { APP_VERSION } from '../version';
import { RELEASES, unseen, type Release } from '../whatsNew';
import { Sheet } from './Overlays';
import { IconButton, PageHeader } from './ui';

const seenKey = (uid: number) => `bm-whatsnew-seen:${uid}`;
/** The last version before this screen existed: people updating from it see 3.0.0's notes. */
const BEFORE = '2.8.1';
const get = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const set = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* shows again next time; harmless */
  }
};

function ReleaseList({ list, foldOlder = false }: { list: Release[]; foldOlder?: boolean }) {
  // The page keeps the newest release open; older ones fold under one line (critique: one tall card).
  if (foldOlder && list.length > 1) {
    return (
      <>
        <ReleaseList list={list.slice(0, 1)} />
        <div className="whats-new">
          <details>
            <summary>
              {t('Earlier versions')}
              <ChevronDown size={16} aria-hidden="true" />
            </summary>
            <ReleaseList list={list.slice(1)} />
          </details>
        </div>
      </>
    );
  }
  return (
    <div className="whats-new">
      {list.map((r) => (
        <section key={r.version}>
          <h3>
            {t('Version {v}', { v: r.version })}
            <span className="tiny mute"> · {new Date(`${r.date}T12:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' })}</span>
          </h3>
          <ul>
            {r.items.map((i) => (
              <li key={i} className="small">
                {t(i)}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Mounted in the app shell: the one-time sheet after an update. */
export function WhatsNewOnUpdate() {
  const { user } = useApp();
  const [list, setList] = useState<Release[]>([]);
  useEffect(() => {
    const seen = get(seenKey(user.id));
    if (!seen) {
      // A brand-new account (tutorial not done) starts on this version; someone who used the app before sees
      // what changed since the version before this screen existed.
      if (!get(`bm-tutorial-done:${user.id}`)) return set(seenKey(user.id), APP_VERSION);
      setList(unseen(BEFORE, APP_VERSION));
      return;
    }
    setList(unseen(seen, APP_VERSION));
  }, [user.id]);
  const close = () => {
    set(seenKey(user.id), APP_VERSION);
    setList([]);
  };
  return (
    <Sheet open={list.length > 0} onClose={close} title={t("What's new")}>
      {list.length > 0 && (
        <>
          <ReleaseList list={list} />
          <button type="button" className="btn primary block" style={{ marginTop: 16 }} onClick={close}>
            {t('Got it')}
          </button>
          <p className="tiny mute">{t("You can read this again in More → What's new.")}</p>
        </>
      )}
    </Sheet>
  );
}

/** More → What's new: every recent release. */
export default function WhatsNewPage() {
  const nav = useNavigate();
  return (
    <div className="page">
      <PageHeader title={t("What's new")} left={<IconButton icon={ArrowLeft} label={t('Back')} onClick={() => nav('/more')} flip />} />
      <ReleaseList list={RELEASES} foldOlder />
    </div>
  );
}
