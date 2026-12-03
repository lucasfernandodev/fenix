import { useState } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { downloadText, fmtBytes } from '@/ui-core/browser';
import { Button, SwitchRow } from '@/components/ui';
import { ConfirmModal } from '@/components/dialogs/ConfirmModal';
import { plural } from '@/core/i18n';
import { NumberField } from './SettingsPage';
import { ImportFlow } from './ImportExport';

const REASON = { auto: 'Automático', manual: 'Manual', 'pre-import': 'Antes de importar' } as const;

export function Backups() {
  const { settings, updateSettings, attempt, toast, rev } = useApp();
  const list = useAsync(() => api.io.listBackups(), [rev.backup, rev.settings]);
  const [restore, setRestore] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [del, setDel] = useState<string | null>(null);
  const [checked, setChecked] = useState<Record<string, string>>({});
  if (!settings) return null;
  const b = settings.backup;
  const open = async (id: string) => { const r = await attempt(() => api.io.downloadBackup(id)); if (r) { setText(r.text); setRestore(id); } };
  return (
    <div className="stack">
      <h2>Backups</h2>
      <div className="card stack">
        <SwitchRow title="Backup automático diário" help="No máximo um por dia, feito pela rotina periódica. Só entra se houver favoritos." checked={b.enabled} onChange={(v) => void updateSettings({ backup: { enabled: v } })} />
        <NumberField label="Quantos backups automáticos guardar" value={b.keepCount} min={1} max={365} hint="Entre 1 e 365. Backups manuais nunca são apagados sozinhos." onCommit={(v) => void updateSettings({ backup: { keepCount: v } })} />
        <div><Button variant="primary" onClick={() => void attempt(() => api.io.createBackup()).then((r) => { if (r) { toast('Backup criado.', 'success'); list.reload(); } })}>Criar backup agora</Button></div>
      </div>
      <div className="card" style={{ padding: 0 }}>
        {!list.data?.length ? <p className="muted" style={{ padding: 16 }}>Nenhum backup guardado ainda.</p> : list.data.map((x) => (
          <div key={x.id} className="list-row">
            <div className="grow"><strong>{new Date(x.createdAt).toLocaleString('pt-BR')}</strong> <span className="badge">{REASON[x.reason]}</span>
              <div className="muted small">{plural(x.counts.bookmarks, 'favorito', 'favoritos')} · {plural(x.counts.folders, 'pasta', 'pastas')} · {plural(x.counts.tags, 'tag', 'tags')} · {fmtBytes(x.size)}{checked[x.id] ? ` · ${checked[x.id]}` : ''}</div></div>
            <Button size="sm" onClick={() => void attempt(() => api.io.verifyBackup(x.id)).then((r) => { if (r) setChecked((c) => ({ ...c, [x.id]: r.ok ? '✓ íntegro' : `✗ ${r.problems[0]}` })); })}>Verificar</Button>
            <Button size="sm" onClick={() => void attempt(() => api.io.downloadBackup(x.id)).then((r) => { if (r) downloadText(r.filename, r.text); })}>Baixar</Button>
            <Button size="sm" variant="primary" onClick={() => void open(x.id)}>Restaurar…</Button>
            <Button size="sm" variant="ghost" onClick={() => setDel(x.id)}>Excluir</Button>
          </div>
        ))}
      </div>
      {restore && text !== null && <ImportFlow text={text} onCancel={() => { setRestore(null); setText(null); }} onDone={() => { setRestore(null); setText(null); list.reload(); }} />}
      {del && <ConfirmModal title="Excluir backup" text="Este backup será apagado de vez. Seus favoritos não são afetados." confirmLabel="Excluir" danger onClose={() => setDel(null)} onConfirm={() => { const id = del; setDel(null); void attempt(() => api.io.removeBackup(id)).then(() => list.reload()); }} />}
    </div>
  );
}
