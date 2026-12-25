import { Bug, Lightbulb } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api';
import { t, useI18n } from '../i18n';
import { APP_NAME, APP_VERSION } from '../version';
import { SetGroup, SetRow } from './SettingRows';

/** Default; the server can set another one with CONTACT_EMAIL (GET /api/auth/config). */
export const CONTACT_EMAIL = 'youssefgoudawork@gmail.com';

/**
 * A mailto: link with the subject and a short template filled in. Only the app version and
 * language are included (no account details), so the user decides what else to share.
 */
export function contactLink(kind: 'bug' | 'idea', lang: string, to = CONTACT_EMAIL) {
  const version = `${APP_NAME} ${APP_VERSION} (${lang})`;
  const subject = kind === 'bug' ? `[Bug] ${APP_NAME} ${APP_VERSION}` : `[Idea] ${APP_NAME} ${APP_VERSION}`;
  const body =
    kind === 'bug'
      ? `${t('What happened?')}\n\n\n${t('What did you expect?')}\n\n\n${t('Steps to make it happen again:')}\n1.\n2.\n\n---\n${version}`
      : `${t('What would you like the app to do?')}\n\n\n${t('Why would it help you?')}\n\n\n---\n${version}`;
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** Settings → Contact us: report a bug or suggest a feature by email. */
export default function ContactCard() {
  const { lang } = useI18n();
  const cfg = useQuery({ queryKey: ['auth-config'], queryFn: () => api<{ contactEmail?: string | null }>('/auth/config'), staleTime: Infinity });
  const to = cfg.data?.contactEmail || CONTACT_EMAIL;
  return (
    <SetGroup title={t('Contact us')}>
      <p className="set-note">{t('Found a bug or have an idea for a feature? Send us an email, we read every one.')}</p>
      <SetRow icon={Bug} label={t('Report a bug')} href={contactLink('bug', lang, to)} />
      <SetRow icon={Lightbulb} label={t('Suggest a feature')} href={contactLink('idea', lang, to)} />
      <p className="set-note">
        {t('Or write to')}{' '}
        <a className="link" href={`mailto:${to}`} dir="ltr">
          {to}
        </a>
      </p>
    </SetGroup>
  );
}
