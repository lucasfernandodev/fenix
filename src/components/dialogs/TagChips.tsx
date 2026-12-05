import type { Tag } from '@/core/types';

/** Seleção de tags por botões alternáveis. */
export function TagChips({ tags, value, onChange, label }: { tags: Tag[]; value: string[]; onChange: (v: string[]) => void; label: string }) {
  if (!tags.length) return <p className="hint">Nenhuma tag criada ainda.</p>;
  return (
    <div className="tagchips" role="group" aria-label={label}>
      {tags.map((t) => {
        const on = value.includes(t.id);
        return <button key={t.id} type="button" aria-pressed={on} className="tagchip" title={t.system ? 'Tag do sistema (opcional)' : undefined} style={{ ['--tag' as string]: t.color }} onClick={() => onChange(on ? value.filter((x) => x !== t.id) : [...value, t.id])}>{t.name}</button>;
      })}
    </div>
  );
}
