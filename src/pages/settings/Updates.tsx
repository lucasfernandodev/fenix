import { useEffect, useState } from 'react';
import { useAsync } from '@/ui-core/hooks';
import { useProcesses } from '@/ui-core/processes';
import { processDef } from '@/modules/processes/registry';
import { applyUpdate, checkForUpdate, readSelf, useUpdateState } from '@/ui-core/updates';
import { describeCheck, describeInstall, UPDATE_URL, type CheckResult } from '@/core/updates';
import { Button, Modal, Spinner } from '@/components/ui';

const when = (t: number): string => new Date(t).toLocaleString('pt-BR');
const TONE: Record<string, string> = { ok: 'badge--ok', info: '', warn: 'badge--blocked', bad: 'badge--broken' };

export function Updates() {
  const self = useAsync(() => readSelf(), []);
  const st = useUpdateState();
  const procs = useProcesses();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => { void st.refresh(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const s = self.data;
  if (!s) return <div className="stack"><h2>Atualizações</h2><Spinner /></div>;
  const inst = describeInstall(s.installType, s.updateUrl || s.manifestUpdateUrl);
  const shownUrl = s.updateUrl || s.manifestUpdateUrl;
  const msg = st.last ? describeCheck(st.last, s.version) : null;
  const ready = st.pending && st.pending !== s.version ? st.pending : null;
  const running = procs.filter((x) => x.running);
  const check = async () => { setBusy(true); try { const r: CheckResult = await checkForUpdate(); st.setLast(r); } finally { setBusy(false); } };
  return (
    <div className="stack">
      <h2>Atualizações</h2>
      <div className="card stack" data-testid="update-info">
        <div className="row" style={{ justifyContent: 'space-between', gap: 12 }}><span className="muted">Versão instalada</span><strong data-testid="update-version">{s.version}</strong></div>
        <div className="row" style={{ justifyContent: 'space-between', gap: 12 }}><span className="muted">ID da extensão</span><code className="small" data-testid="update-id">{s.id}</code></div>
        <div className="row" style={{ justifyContent: 'space-between', gap: 12 }}><span className="muted">Origem da instalação</span><span data-testid="update-install">{inst.label}</span></div>
        <div className="row" style={{ justifyContent: 'space-between', gap: 12 }}><span className="muted">Endereço de atualização</span><code className="small" style={{ overflowWrap: 'anywhere', textAlign: 'right' }} data-testid="update-url">{shownUrl || 'nenhum'}</code></div>
        <p className="hint" data-testid="update-detail">{inst.detail}{shownUrl && shownUrl !== UPDATE_URL ? ' Atenção: o endereço é diferente do GitHub Pages do Fenix.' : ''}</p>
      </div>
      <h3>Verificar agora</h3>
      <div className="card stack">
        <p className="muted small">Usa a verificação do próprio Chrome (<code>runtime.requestUpdateCheck</code>): o Fenix não faz nenhuma requisição de rede. Sem isso, o Chrome já verifica sozinho a cada poucas horas.</p>
        <div className="row" style={{ gap: 8 }}>
          <Button variant="primary" icon="refresh" disabled={busy} onClick={() => void check()} data-testid="update-check">{busy ? 'Verificando…' : 'Verificar atualizações'}</Button>
          {ready && <Button icon="alert" onClick={() => (running.length ? setConfirm(true) : applyUpdate())} data-testid="update-apply">Instalar {ready} e recarregar</Button>}
        </div>
        {msg && st.last && <p data-testid="update-result" data-status={st.last.status}><span className={`badge ${TONE[msg.tone]}`}>{msg.tone === 'ok' ? 'Atualizada' : msg.tone === 'info' ? 'Disponível' : msg.tone === 'warn' ? 'Aguarde' : 'Erro'}</span> {msg.text} <span className="faint small">Última verificação: {when(st.last.at)}</span></p>}
        {!msg && <p className="muted small" data-testid="update-never">Nenhuma verificação feita por esta tela ainda.</p>}
        {ready && <p className="hint" data-testid="update-ready">A versão {ready} já foi baixada pelo Chrome. Ao recarregar, o navegador fecha as páginas do Fenix; esta página é reaberta sozinha. Seus favoritos e configurações não são afetados.</p>}
      </div>
      <h3>Última atualização aplicada</h3>
      <div className="card" data-testid="update-applied">
        {st.applied ? <p>De <strong>{st.applied.from}</strong> para <strong>{st.applied.to}</strong> <span className="faint small">em {when(st.applied.at)}</span></p> : <p className="muted small">Nenhuma atualização registrada desde que esta tela existe.</p>}
      </div>
      {confirm && (
        <Modal title="Há processos em andamento" onClose={() => setConfirm(false)} footer={<><Button onClick={() => setConfirm(false)}>Esperar terminar</Button><Button variant="primary" data-testid="update-apply-confirm" onClick={applyUpdate}>Recarregar mesmo assim</Button></>}>
          <p>Recarregar a extensão interrompe: {running.map((x) => processDef(x.id)?.label ?? x.id).join(', ')}.</p>
        </Modal>
      )}
    </div>
  );
}
