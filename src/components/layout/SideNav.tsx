import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui';

export interface NavGroup { id: string; label: string; items: Array<{ id: string; label: string }> }

/**
 * Menu lateral recolhível (Configurações e Verificações).
 * - altura até a borda de baixo da janela, com scroll interno;
 * - começa só com o grupo da página atual aberto;
 * - escolher uma opção recolhe os outros grupos e leva a página ao topo;
 * - qualquer grupo abre/fecha à mão, em qualquer quantidade, inclusive o ativo;
 * - grupo ativo e recolhido fica destacado.
 */
export function SideNav({ groups, current, onSelect, label }: { groups: NavGroup[]; current: string; onSelect: (id: string) => void; label: string }) {
  const home = groups.find((g) => g.items.some((i) => i.id === current))?.id ?? groups[0]?.id;
  const [open, setOpen] = useState<Record<string, boolean>>({ [home]: true });
  const ref = useRef<HTMLElement>(null);

  const focusGroup = (id: string) => setOpen({ [id]: true });
  useEffect(() => { focusGroup(home); window.scrollTo({ top: 0 }); }, [current, home]);

  useLayoutEffect(() => {
    const fit = () => {
      const n = ref.current; if (!n) return;
      if (getComputedStyle(n).position !== 'sticky') { n.style.maxHeight = ''; return; }
      n.style.maxHeight = `${Math.max(120, window.innerHeight - n.getBoundingClientRect().top - 16)}px`;
    };
    fit();
    window.addEventListener('resize', fit); window.addEventListener('scroll', fit, { passive: true });
    return () => { window.removeEventListener('resize', fit); window.removeEventListener('scroll', fit); };
  }, []);

  return (
    <nav className="side-nav" ref={ref} aria-label={label}>
      {groups.map((g) => {
        const isOpen = !!open[g.id];
        const hasActive = g.items.some((i) => i.id === current);
        if (g.items.length === 1) { // grupo com um item só: vira o próprio item, sem submenu
          const only = g.items[0];
          return (
            <div key={g.id} className="side-group">
              <button type="button" className={`side-group-head side-group-head--link ${hasActive ? 'has-active' : ''}`} aria-current={hasActive ? 'page' : undefined}
                onClick={() => { focusGroup(g.id); window.scrollTo({ top: 0 }); onSelect(only.id); }}><span>{g.label}</span></button>
            </div>
          );
        }
        return (
          <div key={g.id} className="side-group">
            <button type="button" className={`side-group-head ${hasActive ? 'has-active' : ''}`} aria-expanded={isOpen} onClick={() => setOpen((o) => ({ ...o, [g.id]: !o[g.id] }))}>
              <span>{g.label}</span><Icon name={isOpen ? 'chevronDown' : 'chevronRight'} size={14} />
            </button>
            {isOpen && (
              <div className="side-group-items">
                {g.items.map((i) => (
                  <button key={i.id} type="button" className="side-item" aria-current={i.id === current ? 'page' : undefined}
                    onClick={() => { focusGroup(g.id); window.scrollTo({ top: 0 }); onSelect(i.id); }}>{i.label}</button>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}
