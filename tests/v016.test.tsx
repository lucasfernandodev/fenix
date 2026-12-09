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
  it('navega por subpastas e só seleciona pelo botão', () => {
    const onChange = vi.fn();
    render(<FolderPicker tree={tree} value="1" onChange={onChange} />);
    fireEvent.click(screen.getByTestId('folder-picker-field'));
    const rows = () => Array.from(document.querySelectorAll('.fpick-list .pop-row .t')).map((e) => e.textContent);
    expect(rows()).toEqual(['Voltar', 'Alfa', 'Beta']); // aberto na pasta selecionada (Barra)
    fireEvent.click(screen.getByTestId('fpick-a'));
    expect(rows()).toEqual(['Voltar', 'Filha 1', 'Filha 2']);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('fpick-a1'));
    expect(rows()).toEqual(['Voltar', 'Neta']);
    fireEvent.click(screen.getByTestId('fpick-select'));
    expect(onChange).toHaveBeenCalledWith('a1');
    expect(screen.queryByTestId('folder-picker-panel')).toBeNull();
  });
  it('pasta sem subpastas vira caixa de seleção e seleciona com um clique, sem abrir', () => {
    const onChange = vi.fn();
    render(<FolderPicker tree={tree} value="1" onChange={onChange} />);
    fireEvent.click(screen.getByTestId('folder-picker-field'));
    fireEvent.click(screen.getByTestId('fpick-a')); // Alfa tem filhas: abre
    const leaf = screen.getByTestId('fpick-a2');
    expect(leaf.getAttribute('role')).toBe('checkbox');
    expect(leaf.getAttribute('aria-checked')).toBe('false');
    expect(leaf.querySelector('svg')).toBeNull(); // sem ícone de pasta nem seta
    fireEvent.click(leaf);
    expect(onChange).toHaveBeenCalledWith('a2');
    expect(screen.queryByTestId('folder-picker-panel')).toBeNull();
  });
  it('reabre na mãe quando a pasta escolhida é folha, com a caixa marcada', () => {
    render(<FolderPicker tree={tree} value="a2" onChange={() => {}} />);
    fireEvent.click(screen.getByTestId('folder-picker-field'));
    expect(screen.getByTestId('fpick-a2').getAttribute('aria-checked')).toBe('true');
  });
  it('Voltar sobe um nível e a raiz não permite selecionar', () => {
    render(<FolderPicker tree={tree} value="a1" onChange={() => {}} />);
    fireEvent.click(screen.getByTestId('folder-picker-field'));
    fireEvent.click(screen.getByTestId('fpick-up'));
    expect(document.querySelector('.pop-crumb-cur')?.textContent).toBe('Alfa');
    fireEvent.click(screen.getByLabelText('Início'));
    expect((screen.getByTestId('fpick-select') as HTMLButtonElement).disabled).toBe(true);
    expect(pathTo(tree, 'a1x').map((x) => x.name)).toEqual(['Barra', 'Alfa', 'Filha 1', 'Neta']);
  });
  it('o campo mostra o caminho completo', () => {
    render(<FolderPicker tree={tree} value="a1" onChange={() => {}} />);
    expect(screen.getByTestId('folder-picker-field').textContent).toContain('Barra / Alfa / Filha 1');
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
