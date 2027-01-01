import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sheet } from '../components/Overlays';
import { PlannedDue, PlannedList } from '../components/Planned';
import { IconButton, PageHeader } from '../components/ui';
import { t } from '../i18n';
import { ExpenseForm } from './Expenses';

/** 3.11.0 (owner: upcoming plans live under More): what's planned, and anything whose day has come. */
export default function Planned() {
  const nav = useNavigate();
  const [adding, setAdding] = useState(false);
  return (
    <div className="page">
      <PageHeader title={t('Planned')} left={<IconButton icon={ArrowLeft} label={t('Back')} onClick={() => nav('/more')} flip />} />
      <PlannedDue title={t('Did this happen?')} />
      <PlannedList onPlan={() => setAdding(true)} />
      <Sheet open={adding} onClose={() => setAdding(false)} title={t('Add expense')} askFirst>
        {adding && <ExpenseForm plan onDone={() => setAdding(false)} />}
      </Sheet>
    </div>
  );
}
