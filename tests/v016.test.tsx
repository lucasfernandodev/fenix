// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { FolderPicker, pathTo } from '@/popup/FolderPicker';
import { PageMenu } from '@/background/page-menu';
import { DEFAULT_SETTINGS as D, sanitizeSettings } from '@/modules/settings/registry';
import { SwitchRow } from '@/components/ui';
import type { FolderNode } from '@/core/types';

afterEach(cleanup);
const n = (id: string, name: string, parentId: string | null, children: FolderNode[] = []): FolderNode => ({ id, name, parentId, children, bookmarkCount: 0, totalCount: 0 } as unknown as FolderNode);
const tree = [n('1', 'Barra', null, [n('a', 'Alfa', '1', [n('a1', 'Filha 1', 'a', [n('a1x', 'Neta', 'a1')]), n('a2', 'Filha 2', 'a')]), n('b', 'Beta', '1')]), n('2', 'Outros', null)];

describe('FolderPicker', () => {
  const rows = () => Array.from(document.querySelectorAll('.fpick-list .pop-row .t')).map((e) => e.textContent);
  const open = () => fireEvent.click(screen.getByTestId('folder-picker-field'));
  const sel = () => screen.getByTestId('fpick-select') as HTMLButtonElement;

  it('1 clique marca (ícone vira caixa marcada), outro clique desmarca (ícone volta); não fecha nem confirma', () => {
    const onChange = vi.fn(); render(<FolderPicker tree={tree} value="" onChange={onChange} />); open();
    const b = screen.getByTestId('fpick-2');
        expect(b.querySelector('svg')).not.toBeNull(); // ícone de pasta
    fireEvent.click(b);
    expect(b.getAttribute('aria-checked')).toBe('true'); expect(b.querySelector('.fpick-box.is-on')).not.toBeNull();
    expect(screen.getByTestId('folder-picker-panel')).toBeTruthy(); expect(onChange).not.toHaveBeenCalled();
    expect(sel().disabled).toBe(false); expect(sel().textContent).toContain('Outros');
    fireEvent.click(b);
    expect(b.getAttribute('aria-checked')).toBe('false'); expect(b.querySelector('.fpick-box')).toBeNull(); expect(b.querySelector('svg')).not.toBeNull();
    expect(sel().disabled).toBe(true);
  });
  it('só vale ao clicar em “Selecionar”; Cancelar descarta', () => {
    const onChange = vi.fn(); render(<FolderPicker tree={tree} value="" onChange={onChange} />); open();
    fireEvent.click(screen.getByTestId('fpick-2')); fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onChange).not.toHaveBeenCalled(); open();
    fireEvent.click(screen.getByTestId('fpick-2')); fireEvent.click(sel());
    expect(onChange).toHaveBeenCalledWith('2'); expect(screen.queryByTestId('folder-picker-panel')).toBeNull();
  });
  it('duplo clique abre pasta com subpastas e mantém a marcação anterior; sem subpastas não abre', () => {
    render(<FolderPicker tree={tree} value="b" onChange={() => {}} />); open();
    expect(rows()).toEqual(['Voltar', 'Alfa', 'Beta']); // abre na mãe da marcada
    const a = screen.getByTestId('fpick-a');
    fireEvent.click(a); fireEvent.click(a); fireEvent.doubleClick(a);
    expect(rows()).toEqual(['Voltar', 'Filha 1', 'Filha 2']);
    expect(sel().textContent).toContain('Beta'); // a marcação de antes do duplo clique continua
    fireEvent.click(screen.getByTestId('fpick-up'));
    expect(screen.getByTestId('fpick-b').getAttribute('aria-checked')).toBe('true');
    fireEvent.doubleClick(screen.getByTestId('fpick-b')); // folha: nada abre
    expect(rows()).toEqual(['Voltar', 'Alfa', 'Beta']);
  });
  it('marcar outra pasta desmarca a anterior (uma só)', () => {
    render(<FolderPicker tree={tree} value="a" onChange={() => {}} />); open(); // abre na mãe de Alfa (Barra)
    fireEvent.click(screen.getByTestId('fpick-b'));
    expect(document.querySelectorAll('[role=checkbox][aria-checked=true]').length).toBe(1);
    expect(screen.getByTestId('fpick-a').getAttribute('aria-checked')).toBe('false');
  });
  it('o campo mostra o caminho completo e pathTo funciona', () => {
    render(<FolderPicker tree={tree} value="a1" onChange={() => {}} />);
    expect(screen.getByTestId('folder-picker-field').textContent).toContain('Barra / Alfa / Filha 1');
    expect(pathTo(tree, 'a1x').map((x) => x.name)).toEqual(['Barra', 'Alfa', 'Filha 1', 'Neta']);
  });
});

describe('menu de contexto das páginas', () => {
  const mk = (enabled?: () => Promise<boolean>) => { const create = vi.fn(); const pm = new PageMenu({ menus: { removeAll: vi.fn(), create, update: vi.fn() } as never, byDomain: async () => [], openPopup: async () => {}, openUrl: async () => {}, openApp: async () => {}, enabled }); return { pm, create }; };
  it('opção nova: padrão ligada e sanitizada', () => {
    expect(D.menus.page).toBe(true);
    expect(sanitizeSettings({ menus: { page: 'x' } } as never).menus.page).toBe(true);
    expect(sanitizeSettings({ menus: { page: false } } as never).menus.page).toBe(false);
  });
  it('ligado injeta; desligado não cria nenhum item', async () => {
    const on = mk(async () => true); await on.pm.build('https://a.com/x'); expect(on.create).toHaveBeenCalled();
    const off = mk(async () => false); await off.pm.build('https://a.com/x'); expect(off.create).not.toHaveBeenCalled();
  });
});

describe('interruptor somente leitura', () => {
  it('disabled não dispara onChange', () => {
    const f = vi.fn(); render(<SwitchRow title="X" checked disabled onChange={f} />);
    fireEvent.click(screen.getByRole('switch')); expect(f).not.toHaveBeenCalled();
  });
});
