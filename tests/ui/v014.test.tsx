// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { percent } from '@/components/ProcessDock';
import { PathCrumbs } from '@/pages/checks/shared';
import { DEFAULT_SETTINGS, sanitizeSettings } from '@/modules/settings/registry';

afterEach(cleanup);
describe('0.14.0', () => {
  it('percent: 0 sem total, limitado a 100', () => {
    expect(percent({ running: true, done: 0, total: 0 })).toBe(0); expect(percent({ running: true, done: 3, total: 8 })).toBe(38); expect(percent({ running: true, done: 9, total: 8 })).toBe(100);
  });
  it('PathCrumbs mostra o caminho completo, destaca a última pasta e guarda o texto na dica', () => {
    const { container } = render(<PathCrumbs path="Barra / Trabalho / Projetos" />);
    expect([...container.querySelectorAll('.crumbs-seg')].map((e) => e.textContent)).toEqual(['Barra', 'Trabalho', 'Projetos']);
    expect(container.querySelector('.crumbs-seg--last')?.textContent).toBe('Projetos'); expect(container.querySelector('.crumbs-path')?.getAttribute('title')).toBe('Barra / Trabalho / Projetos');
    cleanup(); expect(render(<PathCrumbs />).container.textContent).toBe('—');
  });
  it('ui.processDock: padrão ligado e sanitizado para booleano', () => {
    expect(DEFAULT_SETTINGS.ui.processDock).toBe(true);
    expect(sanitizeSettings({ ui: { processDock: 'x' } } as never).ui.processDock).toBe(true); expect(sanitizeSettings({ ui: { processDock: false } } as never).ui.processDock).toBe(false);
  });
});
