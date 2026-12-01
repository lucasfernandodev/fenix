import { EmptyState } from '@/components/ui';
import { t } from '@/core/i18n';

export function PlaceholderPage({ title, phase, icon }: { title: string; phase: string; icon: 'tag' | 'layers' | 'grid' | 'trash' | 'columns' }) {
  return (
    <section>
      <div className="page-head"><h1>{title}</h1></div>
      <EmptyState icon={icon} title={t('soon.title')}>{t('soon.body', { phase })}</EmptyState>
    </section>
  );
}
