import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { useProcesses } from '@/ui-core/processes';
import { processDef } from '@/modules/processes/registry';
import { Button, Field, Segmented, SwitchRow } from '@/components/ui';

const POSITIONS = [
  { value: 'bottom-right', label: 'Inferior direito' }, { value: 'bottom-left', label: 'Inferior esquerdo' },
  { value: 'top-right', label: 'Superior direito' }, { value: 'top-left', label: 'Superior esquerdo' },
] as const;
const when = (t: number): string => new Date(t).toLocaleString('pt-BR');

export function ProcessSettings() {
  const { settings, updateSettings, attempt } = useApp();
  const defs = useAsync(() => api.processes.defs(), []);
  const log = useAsync(() => api.processes.log(), []);
  const procs = useProcesses();
  if (!settings) return null;
  const p = settings.processes;
  const runningBg = procs.filter((x) => x.running && processDef(x.id)?.background);
  const locked = p.background && runningBg.length > 0;
  return (
    <div className="stack">
      <h2>Processos em segundo plano</h2>
      <div className="card">
        <SwitchRow title="Permitir processos em segundo plano" help="Ligado: “Baixar miniaturas” e “Verificar links” continuam rodando se você fechar a janela ou sair da página. Desligado: sair da página ou fechar a aba avisa que o processo será finalizado e o encerra." checked={p.background} disabled={locked} onChange={(v) => void updateSettings({ processes: { background: v } })} />
        {locked && <p className="hint" data-testid="process-bg-locked">Somente leitura: há processo em segundo plano em andamento ({runningBg.map((x) => processDef(x.id)?.label ?? x.id).join(', ')}). Quando ele terminar, será possível desligar.</p>}
        <SwitchRow title="Mostrar o botão de andamento" help="Botão flutuante com o andamento dos processos que seguem em segundo plano; some quando não há nenhum (concluídos ficam 1 minuto)." checked={settings.ui.processDock} onChange={(v) => void updateSettings({ ui: { processDock: v } })} />
        <Field label="Posição dos botões flutuantes" hint="Vale para o botão de processos e para o aviso de recarregar a extensão: ficam empilhados no mesmo canto, sem se cobrir.">{() => <Segmented label="Posição dos botões flutuantes" value={p.dockPosition} onChange={(v) => void updateSettings({ processes: { dockPosition: v } })} options={[...POSITIONS]} />}</Field>
      </div>
      <h3>Processos que suportam segundo plano</h3>
      <div className="card" data-testid="process-defs">
        <ul className="plain-list">
          {(defs.data ?? []).map((d) => (
            <li key={d.id} className="row" style={{ justifyContent: 'space-between', gap: 12, padding: '6px 0' }}>
              <span><strong>{d.label}</strong> <span className="muted small">· {d.where}</span></span>
              <span className={`badge ${d.background ? 'badge--ok' : ''}`}>{d.background ? 'Suporta' : 'Só na própria tela'}</span>
            </li>
          ))}
        </ul>
      </div>
      <h3>Registro de execuções encerradas</h3>
      <div className="card stack">
        <SwitchRow title="Guardar o registro" help="Anota quando um processo foi finalizado de forma inesperada (o navegador parou o serviço) ou ao sair da página. Fica só neste navegador." checked={p.log} onChange={(v) => void updateSettings({ processes: { log: v } })} />
        {(log.data ?? []).length === 0 ? <p className="muted small" data-testid="process-log-empty">Nenhuma execução encerrada de forma inesperada.</p> : (
          <ul className="plain-list" data-testid="process-log">
            {(log.data ?? []).map((e) => <li key={e.id} style={{ padding: '6px 0' }}><strong>{e.label}</strong> <span className="muted small">· {when(e.at)}</span><div className="small">{e.message}</div></li>)}
          </ul>
        )}
        <div className="row" style={{ gap: 8 }}>
          <Button onClick={() => log.reload()}>Atualizar</Button>
          <Button disabled={!(log.data ?? []).length} onClick={() => void attempt(async () => { await api.processes.clearLog(); log.reload(); })}>Limpar registro</Button>
        </div>
      </div>
    </div>
  );
}
