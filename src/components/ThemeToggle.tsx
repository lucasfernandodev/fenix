import { Icon } from '@/components/ui';
import { useApp, useResolvedTheme } from '@/ui-core/context';

/** Alterna entre claro e escuro (a partir do tema efetivo; se estava em "Sistema", passa a ser fixo). */
export function ThemeToggle({ className = '' }: { className?: string }) {
  const { settings, updateSettings } = useApp();
  const current = useResolvedTheme();
  const next = current === 'dark' ? 'light' : 'dark';
  const label = next === 'light' ? 'Mudar para o tema claro' : 'Mudar para o tema escuro';
  return (
    <button type="button" className={`icon-btn theme-toggle ${className}`} aria-label={label} title={label} data-testid="theme-toggle" data-theme-next={next}
      disabled={!settings} onClick={() => void updateSettings({ appearance: { theme: next } })}>
      <Icon name={current === 'dark' ? 'sun' : 'moon'} size={18} />
    </button>
  );
}
