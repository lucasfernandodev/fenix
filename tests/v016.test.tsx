// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { cleanup, render, screen, fireEvent, act } from '@testing-library/react';
import { FolderPicker, pathTo, CLICK_INTENT_MS } from '@/popup/FolderPicker';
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
  const click = (el: Element, detail = 1) => fireEvent.click(el, { detail });
  const wait = (ms = CLICK_INTENT_MS + 20) => act(() => { vi.advanceTimersByTime(ms); });
  const checked = () => document.querySelectorAll('[role=checkbox][aria-checked=true]');
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('nada vem marcado ao abrir, mesmo com pasta já escolhida', () => {
    render(<FolderPicker tree={tree} value="b" onChange={() => {}} />); open();
    expect(rows()).toEqual(['Voltar', 'Alfa', 'Beta']); // abre na mãe da escolhida, sem marcar
    expect(checked().length).toBe(0); expect(sel().disabled).toBe(true);
  });
  it('pasta sem subpastas: 1 clique marca na hora, outro desmarca; não fecha nem confirma', () => {
    const onChange = vi.fn(); render(<FolderPicker tree={tree} value="" onChange={onChange} />); open();
    const b = screen.getByTestId('fpick-2');
    expect(b.querySelector('svg')).not.toBeNull();
    click(b);
    expect(b.getAttribute('aria-checked')).toBe('true'); expect(b.querySelector('.fpick-box.is-on')).not.toBeNull(); // sem esperar
    expect(screen.getByTestId('folder-picker-panel')).toBeTruthy(); expect(onChange).not.toHaveBeenCalled();
    expect(sel().textContent).toContain('Outros');
    click(b);
    expect(b.getAttribute('aria-checked')).toBe('false'); expect(b.querySelector('.fpick-box')).toBeNull(); expect(b.querySelector('svg')).not.toBeNull();
    expect(sel().disabled).toBe(true);
  });
  it('pasta com subpastas: 1 clique espera a intenção e então marca', () => {
    render(<FolderPicker tree={tree} value="" onChange={() => {}} />); open();
    const a = screen.getByTestId('fpick-1');
    click(a, 1);
    expect(a.getAttribute('aria-checked')).toBe('false'); // ainda decidindo
    wait(CLICK_INTENT_MS - 50); expect(a.getAttribute('aria-checked')).toBe('false');
    wait(60); expect(a.getAttribute('aria-checked')).toBe('true');
    expect(rows()).toEqual(['Barra', 'Outros']); // não abriu
  });
  it('duplo clique (2º clique dentro da janela) abre e NÃO marca, nem antes nem depois', () => {
    render(<FolderPicker tree={tree} value="" onChange={() => {}} />); open();
    const a = screen.getByTestId('fpick-1');
    click(a, 1); wait(100); click(a, 2);
    expect(rows()).toEqual(['Voltar', 'Alfa', 'Beta']);
    wait(1000); expect(checked().length).toBe(0); expect(sel().disabled).toBe(true);
  });
  it('dois cliques lentos (fora da janela) = marcar e desmarcar, sem abrir', () => {
    render(<FolderPicker tree={tree} value="" onChange={() => {}} />); open();
    const a = screen.getByTestId('fpick-1');
    click(a, 1); wait(); expect(a.getAttribute('aria-checked')).toBe('true');
    click(a, 1); wait(); expect(a.getAttribute('aria-checked')).toBe('false');
    expect(rows()).toEqual(['Barra', 'Outros']);
  });
  it('duplo clique em pasta sem subpastas não abre e só vale a marcação do clique', () => {
    render(<FolderPicker tree={tree} value="b" onChange={() => {}} />); open();
    const b = screen.getByTestId('fpick-b');
    click(b, 1); click(b, 2); // folha: o 1º marca na hora, o 2º é só o 2º clique
    expect(rows()).toEqual(['Voltar', 'Alfa', 'Beta']);
  });
  it('teclado (detail 0) marca na hora; → abre pasta com subpastas', () => {
    render(<FolderPicker tree={tree} value="b" onChange={() => {}} />); open();
    const a = screen.getByTestId('fpick-a');
    click(a, 0); expect(a.getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(a, { key: 'ArrowRight' });
    expect(rows()).toEqual(['Voltar', 'Filha 1', 'Filha 2']);
  });
  it('só vale ao clicar em “Selecionar”; Cancelar descarta; trocar de nível cancela clique pendente', () => {
    const onChange = vi.fn(); render(<FolderPicker tree={tree} value="" onChange={onChange} />); open();
    click(screen.getByTestId('fpick-2')); fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onChange).not.toHaveBeenCalled(); open(); expect(checked().length).toBe(0);
    click(screen.getByTestId('fpick-1'), 1); fireEvent.click(screen.getByLabelText('Início')); wait(); expect(checked().length).toBe(0);
    click(screen.getByTestId('fpick-2')); fireEvent.click(sel());
    expect(onChange).toHaveBeenCalledWith('2'); expect(screen.queryByTestId('folder-picker-panel')).toBeNull();
  });
  it('perder o foco fecha o seletor (clique fora ou foco em outro campo); clique dentro não', () => {
    render(<div><input aria-label="outro" /><FolderPicker tree={tree} value="a1" onChange={() => {}} /></div>); open();
    expect(rows()).toContain('Filha 1'); // abre na mãe da escolhida, exibindo-a
    expect(document.querySelector('.pop-row.is-current .t')?.textContent).toBe('Filha 1');
    fireEvent.pointerDown(screen.getByTestId('fpick-a1')); expect(screen.queryByTestId('folder-picker-panel')).not.toBeNull();
    fireEvent.pointerDown(document.body); expect(screen.queryByTestId('folder-picker-panel')).toBeNull();
    open(); fireEvent.blur(screen.getByTestId('folder-picker-field'), { relatedTarget: screen.getByLabelText('outro') });
    expect(screen.queryByTestId('folder-picker-panel')).toBeNull();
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
