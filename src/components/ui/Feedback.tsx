import type { ReactNode } from 'react';
import { useApp } from '@/ui-core/context';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';

export const Spinner = () => <span className="spinner" role="status" aria-label="Carregando" />;

export function EmptyState({ icon = 'bookmark', title, children, action }: { icon?: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="empty"><Icon name={icon} size={28} /><h3>{title}</h3>{children && <p className="small">{children}</p>}{action}</div>;
}

export function Toasts() {
  const { toasts, dismiss } = useApp();
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast--${t.kind}`}>
          <span>{t.text}</span>
          {t.action && <Button size="sm" variant="ghost" onClick={() => { t.action?.run(); dismiss(t.id); }}>{t.action.label}</Button>}
          <Button size="sm" variant="ghost" icon="x" aria-label="Fechar aviso" onClick={() => dismiss(t.id)} />
        </div>
      ))}
    </div>
  );
}
