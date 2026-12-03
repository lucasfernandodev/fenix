import { useState } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { downloadText } from '@/ui-core/browser';
import { Button, Field, Modal, Segmented } from '@/components/ui';
import { FolderPickerModal } from '@/components/dialogs/FolderPicker';
import { plural } from '@/core/i18n';
import type { Inspection } from '@/modules/io/service';
import type { Strategy } from '@/modules/io/types';

export const STRATEGY_OPTIONS: Array<{ value: Strategy; label: string }> = [{ value: 'skip', label: 'Ignorar duplicatas' }, { value: 'merge', label: 'Mesclar' }, { value: 'update', label: 'Atualizar' }, { value: 'all', label: 'Importar tudo' }];
export const STRATEGY_HELP: Record<Strategy, string> = {
  skip: 'Favoritos que já existem na mesma pasta (mesma URL) são pulados; só os novos entram.',
  merge: 'Favoritos que já existem recebem as tags, descrição e anotações que faltam; nada é sobrescrito.',
  update: 'Favoritos que já existem passam a ter o título, descrição, anotações e tags do arquivo.',
  all: 'Tudo do arquivo é criado, mesmo que já exista (pode gerar repetidos).',
};
const STATUS: Record<string, string> = { valid: 'Será aplicada', invalid: 'Inválida (ignorada)', unknown: 'Desconhecida (guardada, não aplicada)', local: 'Local do dispositivo (ignorada)', rejected: 'Rejeitada (chave insegura)' };

/** Resumo e execução de uma importação a partir de TEXTO (arquivo escolhido ou backup guardado). */
export function ImportFlow({ text, onDone, onCancel }: { text: string; onDone: () => void; onCancel: () => void }) {
  const { settings, attempt, toast, rev } = useApp();
  const insp = useAsync<Inspection>(() => api.io.inspect(text), [text]);
  const tree = useAsync(() => api.folders.tree(), [rev.folder]);
  const [mode, setMode] = useState<'folder' | 'merge'>('folder');
  const [strategy, setStrategy] = useState<Strategy>((settings?.importExport.defaultStrategy as Strategy) ?? 'skip');
  const [off, setOff] = useState<Set<string>>(new Set());
  const [dest, setDest] = useState<{ id: string; name: string } | null>(null);
  const [picking, setPicking] = useState(false);
  const [withPrefs, setWithPrefs] = useState(false);
  const [confirmed, setConfirmed] = useState<Set<string>>(new Set());
  const [missing, setMissing] = useState<'keep' | 'default'>('keep');
  const [busy, setBusy] = useState(false);
  const d = insp.data;
  if (!d) return <Modal title="Importar" onClose={onCancel}><p className="muted">Lendo o arquivo…</p></Modal>;
  const blocked = d.report.errors.length > 0 || d.kind === 'unknown';
  const tops = d.tops ?? [];
  const only = tops.filter((t) => !off.has(t.key)).map((t) => t.key);
  const needConfirm = (d.settings?.impacts ?? []).some((i) => !confirmed.has(i.key));
  const nothing = d.kind !== 'settings' && tops.length > 0 && only.length === 0;

  const run = async () => {
    setBusy(true);
    try {
      if (d.kind === 'settings') {
        const r = await attempt(() => api.io.applySettings(text, { confirmed: [...confirmed], missing }));
        if (r) { toast(`${plural(r.applied, 'opção aplicada', 'opções aplicadas')}. Favoritos, pastas e tags não foram tocados.`, 'success'); onDone(); }
      } else {
        const r = await attempt(() => api.io.importBookmarks(text, { mode, strategy, only: off.size ? only : undefined, destFolderId: dest?.id, withPreferences: withPrefs }));
        if (r) {
          toast(`Importação concluída: ${r.created} novo(s), ${r.skipped} pulado(s), ${r.merged} mesclado(s), ${r.updated} atualizado(s).`, 'success',
            r.undoable ? { label: 'Desfazer', run: () => { void attempt(() => api.io.undoImport()).then((u) => { if (u) toast('Importação desfeita.', 'success'); }); } } : undefined);
          onDone();
        }
      }
    } finally { setBusy(false); }
  };
  const kindLabel = d.kind === 'backup' ? 'Backup completo do Fenix' : d.kind === 'html' ? 'Favoritos em HTML' : d.kind === 'settings' ? 'Configurações do Fenix' : 'Desconhecido';
  return (
    <Modal wide title={`Importar — ${kindLabel}`} onClose={onCancel} footer={<><Button onClick={onCancel}>Cancelar</Button><Button variant="primary" disabled={blocked || busy || nothing || (d.kind === 'settings' && needConfirm)} onClick={() => void run()}>{d.kind === 'settings' ? 'Aplicar configurações' : 'Importar'}</Button></>}>
      <div className="stack">
        {d.report.errors.map((e) => <p key={e} className="error" role="alert">{e}</p>)}
        {d.report.warnings.map((w) => <p key={w} className="muted small">⚠ {w}</p>)}
        {d.counts && !blocked && <p>{plural(d.counts.bookmarks, 'favorito', 'favoritos')}, {plural(d.counts.folders, 'pasta', 'pastas')} e {plural(d.counts.tags, 'tag', 'tags')} no arquivo. Nada será apagado.</p>}
        {!blocked && d.kind !== 'settings' && (
          <>
            <Field label="Como importar" hint={mode === 'folder' ? 'Como o Chrome faz: tudo entra numa pasta nova “Importados em …”, sem tocar no que você já tem. Para desfazer, basta apagá-la (ou usar Desfazer).' : 'Entra nas pastas que já existem (as de mesmo nome são mescladas). O Fenix faz um backup antes e guarda o que mudou para você poder desfazer.'}>{() => <Segmented<'folder' | 'merge'> label="Modo" value={mode} onChange={setMode} options={[{ value: 'folder', label: 'Em uma pasta nova (recomendado)' }, { value: 'merge', label: 'Mesclar nas pastas existentes' }]} />}</Field>
            {mode === 'merge' && <Field label="Se o favorito já existir (mesma URL na mesma pasta)" hint={STRATEGY_HELP[strategy]}>{() => <Segmented<Strategy> label="Estratégia" value={strategy} onChange={setStrategy} options={STRATEGY_OPTIONS} />}</Field>}
            {tops.length > 1 && (
              <fieldset className="stack"><legend className="small muted">Pastas a importar</legend>
                {tops.map((t) => <label key={t.key} className="row"><input type="checkbox" checked={!off.has(t.key)} onChange={(e) => setOff((o) => { const n = new Set(o); if (e.target.checked) n.delete(t.key); else n.add(t.key); return n; })} /> {t.name} <span className="badge">{t.bookmarks}</span></label>)}
              </fieldset>
            )}
            <div className="row"><span className="grow small">{dest ? <>Destino: <strong>{dest.name}</strong></> : mode === 'folder' ? 'Destino: dentro de “Outros favoritos”.' : 'Destino: pastas de origem (barra, outros favoritos…).'}</span>
              <Button size="sm" onClick={() => setPicking(true)}>Escolher pasta de destino…</Button>{dest && <Button size="sm" variant="ghost" onClick={() => setDest(null)}>Usar origem</Button>}</div>
            {d.hasPreferences && <label className="row"><input type="checkbox" checked={withPrefs} onChange={(e) => setWithPrefs(e.target.checked)} /> Importar também as configurações do backup <span className="muted small">(as de impacto são aplicadas junto)</span></label>}
          </>
        )}
        {!blocked && d.kind === 'settings' && d.settings && (
          <>
            <table className="help-table"><tbody>
              {d.settings.entries.map((e) => <tr key={e.key}><td><code>{e.key}</code></td><td>{STATUS[e.status]}{e.status === 'valid' && !e.changed ? ' — igual ao atual' : ''}</td></tr>)}
            </tbody></table>
            {d.settings.impacts.length > 0 && <fieldset className="stack"><legend className="small muted">Impactos — confirme cada um</legend>
              {d.settings.impacts.map((i) => <label key={i.key} className="row"><input type="checkbox" checked={confirmed.has(i.key)} onChange={(e) => setConfirmed((c) => { const n = new Set(c); if (e.target.checked) n.add(i.key); else n.delete(i.key); return n; })} /> <span><code>{i.key}</code>: {i.message}</span></label>)}</fieldset>}
            {d.settings.missing > 0 && <Field label={`${plural(d.settings.missing, 'opção ausente do arquivo', 'opções ausentes do arquivo')}`}>{() => <Segmented<'keep' | 'default'> label="Opções ausentes" value={missing} onChange={setMissing} options={[{ value: 'keep', label: 'Manter o valor atual' }, { value: 'default', label: 'Usar o padrão' }]} />}</Field>}
          </>
        )}
      </div>
      {picking && <FolderPickerModal title="Importar para dentro de…" confirmLabel="Usar esta pasta" tree={tree.data ?? []} onClose={() => setPicking(false)} onPick={(id) => { setPicking(false); const find = (n: NonNullable<typeof tree.data>): string | undefined => { for (const x of n) { if (x.id === id) return x.name; const c = find(x.children); if (c) return c; } return undefined; }; setDest({ id, name: find(tree.data ?? []) ?? 'pasta' }); }} />}
    </Modal>
  );
}

export function ImportExport() {
  const { settings, updateSettings, attempt, toast, rev } = useApp();
  const last = useAsync(() => api.io.lastImport(), [rev.bookmark, rev.folder, rev.backup]);
  const [text, setText] = useState<string | null>(null);
  if (!settings) return null;
  const save = async (fn: () => Promise<{ filename: string; text: string }>, mime: string) => { const r = await attempt(fn); if (r) downloadText(r.filename, r.text, mime); };
  const pick = async (f: File | undefined) => { if (f) setText(await f.text()); };
  return (
    <div className="stack">
      <h2>Importar e exportar</h2>
      <div className="card stack">
        <h3>Exportar</h3>
        <div className="row"><Button onClick={() => void save(() => api.io.exportBackup(), 'application/json')}>Backup completo (JSON)</Button><span className="muted small grow">Favoritos, pastas, tags, descrições, anotações e configurações. Sem miniaturas, lixeira, pesquisas recentes, imagem de fundo nem permissões.</span></div>
        <div className="row"><Button onClick={() => void save(() => api.io.exportHtml(), 'text/html')}>Favoritos (HTML)</Button><span className="muted small grow">Abre em qualquer navegador. As tags e anotações do Fenix vão em comentários que os navegadores ignoram.</span></div>
        <div className="row"><Button onClick={() => void save(() => api.io.exportSettings(), 'application/json')}>Configurações (JSON)</Button><span className="muted small grow">Só as opções; não inclui favoritos. O fundo da Homepage é local ao dispositivo e não sai.</span></div>
      </div>
      <div className="card stack">
        <h3>Importar</h3>
        <p className="muted small">Aceita backup JSON, configurações JSON ou HTML de favoritos. O arquivo é tratado como dado não confiável e você vê um resumo antes de executar. Importar nunca apaga o que já existe.</p>
        <div className="row"><label className="btn">Escolher arquivo…<input type="file" accept=".json,.html,.htm,application/json,text/html" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} /></label></div>
        <Field label="Estratégia padrão para duplicatas" hint={STRATEGY_HELP[settings.importExport.defaultStrategy as Strategy]}>{() => <Segmented<Strategy> label="Estratégia padrão" value={settings.importExport.defaultStrategy as Strategy} onChange={(v) => void updateSettings({ importExport: { defaultStrategy: v } })} options={STRATEGY_OPTIONS} />}</Field>
      </div>
      {last.data && (
        <div className="card stack" role="region" aria-label="Última importação">
          <h3>Última importação</h3>
          <p className="small">{new Date(last.data.at).toLocaleString('pt-BR')} — {last.data.mode === 'folder' ? `pasta “${last.data.folderName}”` : 'mesclada nas pastas existentes'}: {plural(last.data.created, 'favorito novo', 'favoritos novos')}{last.data.updated ? `, ${plural(last.data.updated, 'alterado', 'alterados')}` : ''}.</p>
          <p className="muted small">O desfazer vale enquanto você não criar, editar, mover ou excluir nada nos favoritos{last.data.backupId ? '; o backup de segurança dessa importação some junto' : ''}.</p>
          <div><Button variant="danger" onClick={() => void attempt(() => api.io.undoImport()).then((u) => { if (u) toast('Importação desfeita.', 'success'); })}>Desfazer importação</Button></div>
        </div>
      )}
      {text !== null && <ImportFlow text={text} onCancel={() => setText(null)} onDone={() => setText(null)} />}
    </div>
  );
}
