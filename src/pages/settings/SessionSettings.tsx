import { useState } from 'react';
import { useApp } from '@/ui-core/context';
import { requestTabsPermission, hasTabsPermission } from '@/ui-core/browser';
import { Field, SwitchRow } from '@/components/ui';
import { NumberField } from './SettingsPage';

export function SessionSettings() {
  const { settings, updateSettings, toast } = useApp();
  const [excl, setExcl] = useState<string | null>(null);
  if (!settings) return null;
  const s = settings.sessions;
  // O pedido de permissão precisa ser a primeira coisa do clique (antes de qualquer await).
  const toggle = (v: boolean) => {
    if (!v) { void updateSettings({ sessions: { enabled: false } }); return; }
    const p = requestTabsPermission();
    void p.then(async (ok) => { if (ok || (await hasTabsPermission())) void updateSettings({ sessions: { enabled: true } }); else toast('Sem a permissão de abas, as sessões não podem ser ativadas.', 'error'); });
  };
  const text = excl ?? s.excludedDomains.join('\n');
  return (
    <div className="stack">
      <h2>Sessões</h2>
      <div className="card stack">
        <SwitchRow title="Guardar sessões" help="Guarda só endereço e título das abas abertas (nunca de janelas anônimas) e permite restaurá-las. Precisa da permissão de abas." checked={s.enabled} onChange={toggle} />
        <NumberField label="Sessões guardadas" hint="Entre 1 e 50." value={s.keep} min={1} max={50} onCommit={(v) => void updateSettings({ sessions: { keep: v } })} />
        <NumberField label="Guardar por (dias)" hint="Entre 1 e 90." value={s.retentionDays} min={1} max={90} onCommit={(v) => void updateSettings({ sessions: { retentionDays: v } })} />
        <Field label="Domínios ignorados" hint="Um por linha (até 300). Subdomínios também valem.">{(id) => <textarea id={id} className="input textarea" rows={3} value={text} onChange={(e) => setExcl(e.target.value)} onBlur={() => { if (excl !== null) { void updateSettings({ sessions: { excludedDomains: excl.split(/\s+/).map((x) => x.trim().toLowerCase()).filter(Boolean).slice(0, 300) } }); setExcl(null); } }} />}</Field>
      </div>
    </div>
  );
}
