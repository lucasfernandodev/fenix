// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react';
import { useRef } from 'react';
import { useSelection } from '@/pages/manager/useSelection';
import { keyOf, type Entry } from '@/pages/manager/location';
import { InfoTip } from '@/components/ui/InfoTip';

const mk = (n: number): Entry[] => Array.from({ length: n }, (_, i) => ({ kind: 'bookmark', position: i, bm: { id: `b${i}` } as never }));
const setup = (entries: Entry[], dual = false) => renderHook(({ e }) => {
  const rootRef = useRef<HTMLElement>(document.body);
  return useSelection({ entries: e, byKey: new Map(e.map((x) => [keyOf(x), x])), rootRef, dual });
}, { initialProps: { e: entries } });
afterEach(cleanup);
const none = { ctrlKey: false, metaKey: false, shiftKey: false };

describe('useSelection', () => {
  it('clique simples, Ctrl alterna e Shift seleciona o intervalo', () => {
    const e = mk(5); const { result } = setup(e);
    act(() => result.current.pick(e[1], none)); expect([...result.current.sel]).toEqual(['bookmark:b1']);
    act(() => result.current.pick(e[3], { ...none, ctrlKey: true })); expect(result.current.sel.size).toBe(2);
    act(() => result.current.pick(e[3], { ...none, ctrlKey: true })); expect([...result.current.sel]).toEqual(['bookmark:b1']);
    act(() => result.current.pick(e[1], none)); act(() => result.current.pick(e[4], { ...none, shiftKey: true })); expect([...result.current.sel]).toEqual(['bookmark:b1', 'bookmark:b2', 'bookmark:b3', 'bookmark:b4']); act(() => result.current.pick(e[3], { ...none, ctrlKey: true })); act(() => result.current.pick(e[4], { ...none, shiftKey: true })); expect([...result.current.sel]).toEqual(['bookmark:b3', 'bookmark:b4']);
  });
  it('itens que somem da lista saem da seleção', () => {
    const e = mk(3); const { result, rerender } = setup(e);
    act(() => result.current.pick(e[2], none)); rerender({ e: e.slice(0, 2) });
    expect(result.current.sel.size).toBe(0);
  });
  it('clicar fora tira o foco em painel único, mas não em janelas nem no modo dual', () => {
    const e = mk(2); const single = setup(e); act(() => single.result.current.pick(e[0], none));
    const modal = document.createElement('div'); modal.className = 'modal'; document.body.append(modal);
    act(() => { fireEvent.mouseDown(modal); }); expect(single.result.current.sel.size).toBe(1);
    const out = document.createElement('div'); document.body.append(out);
    const root = document.createElement('section'); document.body.append(root);
    const { result } = renderHook(() => useSelection({ entries: e, byKey: new Map(e.map((x) => [keyOf(x), x])), rootRef: { current: root }, dual: false }));
    act(() => result.current.pick(e[0], none)); act(() => { fireEvent.mouseDown(root); }); expect(result.current.sel.size).toBe(1);
    act(() => { fireEvent.mouseDown(out); }); expect(result.current.sel.size).toBe(0); expect(result.current.cursor).toBeNull();
    const dual = setup(e, true); act(() => dual.result.current.pick(e[0], none)); act(() => { fireEvent.mouseDown(out); }); expect(dual.result.current.sel.size).toBe(1);
    act(() => dual.result.current.clearFocus()); expect(dual.result.current.sel.size).toBe(0);
  });
});

describe('InfoTip', () => {
  it('abre ao clicar, fecha com Esc e com clique fora', () => {
    const { getByRole, queryByRole } = render(<div><InfoTip label="Ajuda">Texto</InfoTip><p>fora</p></div>);
    expect(queryByRole('tooltip')).toBeNull();
    fireEvent.click(getByRole('button', { name: 'Ajuda' })); expect(getByRole('tooltip').textContent).toBe('Texto');
    fireEvent.keyDown(document, { key: 'Escape' }); expect(queryByRole('tooltip')).toBeNull();
    fireEvent.click(getByRole('button', { name: 'Ajuda' })); fireEvent.mouseDown(document.body); expect(queryByRole('tooltip')).toBeNull();
  });
  it('abre ao passar o mouse e ao focar', () => {
    const { getByRole, queryByRole, container } = render(<InfoTip label="Ajuda">Texto</InfoTip>);
    fireEvent.mouseEnter(container.querySelector('.infotip')!); expect(getByRole('tooltip')).toBeTruthy();
    fireEvent.mouseLeave(container.querySelector('.infotip')!); expect(queryByRole('tooltip')).toBeNull();
    fireEvent.focus(getByRole('button', { name: 'Ajuda' })); expect(getByRole('tooltip')).toBeTruthy();
  });
});
