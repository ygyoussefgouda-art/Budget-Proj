import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PlannedDue, PlannedList, usePlanned } from '../components/Planned';
import { IconButton, PageHeader } from '../components/ui';
import { t } from '../i18n';

/** 3.11.0 (owner: upcoming plans live under More): what's planned, and anything whose day has come. */
export default function Planned() {
  const nav = useNavigate();
  const count = usePlanned().data?.planned.length ?? 0;
  return (
    <div className="page">
      <PageHeader title={t('Planned')} left={<IconButton icon={ArrowLeft} label={t('Back')} onClick={() => nav('/more')} flip />} />
      <PlannedDue />
      {/* 4.0.1 (Impeccable distill): the empty state already says how; the hint shows only next to plans */}
      {count > 0 && <p className="small mute">{t('Tap + and choose Plan to plan an expense for a later day. On that day Masrofy asks how much you really spent.')}</p>}
      <PlannedList />
    </div>
  );
}
