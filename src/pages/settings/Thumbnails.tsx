import { useState } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { Button, Field, Input, Modal, Segmented, SwitchRow } from '@/components/ui';
import { NumberField } from './SettingsPage';
import { useOpenThumbs } from '@/components/ThumbsModal';

const mb = (n: number): string => `${(n / 1048576).toFixed(1)} MB`;

export function ThumbnailSettings() {
  const { settings, updateSettings, rev, toast, attempt } = useApp();
  const usage = useAsync(() => api.thumbs.usage(), [rev.thumb]);
  const [domain, setDomain] = useState(''); const [testUrl, setTestUrl] = useState(''); const [excl, setExcl] = useState<string | null>(null);
  const [resp, setResp] = useState<Awaited<ReturnType<typeof api.thumbs.lastResponse>> | 'none' | null>(null);
  const [confirm, setConfirm] = useState(false);
  const openThumbs = useOpenThumbs();
  if (!settings) return null;
  const t = settings.thumbnails; const u = usage.data;
  const removeBy = async (scope: Parameters<typeof api.thumbs.remove>[0], what: string) => { const r = await attempt(() => api.thumbs.remove(scope)); if (r) toast(`${r.removed} miniatura(s) removida(s) ${what}.`, 'success'); };
  const excludedText = excl ?? t.excludedDomains.join('\n');
  return (
    <div className="stack">
      <h2>Miniaturas</h2>
      <div className="card stack">
        <Field label="Tamanho">{() => <Segmented label="Tamanho" value={t.size} onChange={(v) => void updateSettings({ thumbnails: { size: v } })} options={[{ value: 'small', label: 'Pequeno (160 px)' }, { value: 'medium', label: 'Médio (320 px)' }, { value: 'large', label: 'Grande (480 px)' }]} />}</Field>
        <Field label="Qualidade">{() => <Segmented label="Qualidade" value={t.quality} onChange={(v) => void updateSettings({ thumbnails: { quality: v } })} options={[{ value: 'low', label: 'Baixa' }, { value: 'normal', label: 'Normal' }, { value: 'high', label: 'Alta' }]} />}</Field>
        <NumberField label="Downloads simultâneos" hint="Entre 1 e 6. A captura de tela sempre é uma por vez." value={t.concurrency} min={1} max={6} onCommit={(v) => void updateSettings({ thumbnails: { concurrency: v } })} />
        <Field label="Captura de tela: quando fotografar">{() => <Segmented label="Quando fotografar" value={t.captureWait} onChange={(v) => void updateSettings({ thumbnails: { captureWait: v } })} options={[{ value: 'load', label: 'Esperar o site carregar' }, { value: 'timeout', label: 'Tempo fixo (timeout)' }]} />}</Field>
        <p className="hint">{t.captureWait === 'load' ? 'Espera a página terminar de carregar e então aguarda o tempo abaixo para ela desenhar.' : 'Fotografa depois do tempo abaixo, mesmo que a página ainda esteja carregando.'} A janela “Baixar miniaturas” também permite escolher isso a cada download.</p>
        <NumberField label="Espera antes da captura (ms)" hint="Entre 500 e 8000. Dá tempo da página terminar de desenhar." value={t.captureDelayMs} min={500} max={8000} onCommit={(v) => void updateSettings({ thumbnails: { captureDelayMs: v } })} />
        <NumberField label="Limite de armazenamento (MB)" hint="Entre 50 e 5000. Passou do limite, as mais antigas são descartadas." value={t.maxMB} min={50} max={5000} onCommit={(v) => void updateSettings({ thumbnails: { maxMB: v } })} />
        <SwitchRow title="Permitir endereços da rede local" help="Desligado: localhost e IPs privados nunca são acessados." checked={t.allowPrivateHosts} onChange={(v) => void updateSettings({ thumbnails: { allowPrivateHosts: v } })} />
        <Field label="Domínios sem miniatura" hint="Um por linha (até 300). Subdomínios também valem.">{(id) => <textarea id={id} className="input textarea" rows={3} value={excludedText} onChange={(e) => setExcl(e.target.value)} onBlur={() => { if (excl !== null) { void updateSettings({ thumbnails: { excludedDomains: excl.split(/\s+/).map((s) => s.trim().toLowerCase()).filter(Boolean).slice(0, 300) } }); setExcl(null); } }} />}</Field>
      </div>
      <div className="card stack">
        <h3>Armazenamento</h3>
        <p>{u ? `${u.count} miniaturas · ${mb(u.bytes)} de ${t.maxMB} MB · ${u.ok} boas, ${u.fallback} só ícone, ${u.failed} falhas` : '…'}</p>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <Button onClick={() => void removeBy({ kind: 'failed' }, '(só ícone e falhas)')}>Remover só ícone e falhas</Button>
          <Input aria-label="Domínio" placeholder="exemplo.com" value={domain} style={{ width: 180 }} onChange={(e) => setDomain(e.target.value)} />
          <Button disabled={!domain.trim()} onClick={() => void removeBy({ kind: 'domain', domain }, `de ${domain.trim()}`)}>Remover do domínio</Button>
          <Button variant="danger" onClick={() => setConfirm(true)}>Remover todas</Button>
        </div>
      </div>
      <div className="card stack">
        <h3>Testar um endereço</h3>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <Input aria-label="Endereço para testar" placeholder="https://…" value={testUrl} style={{ width: 320 }} onChange={(e) => setTestUrl(e.target.value)} />
          <Button disabled={!testUrl.trim()} onClick={() => openThumbs({ urls: [testUrl.trim()] }, 'Testar um endereço')}>Baixar miniatura</Button>
          <Button disabled={!testUrl.trim()} onClick={() => void api.thumbs.lastResponse(testUrl.trim()).then((r) => setResp(r ?? 'none'))}>Ver resposta</Button>
        </div>
      </div>
      {resp && (
        <Modal title="Última resposta da página" onClose={() => setResp(null)} footer={<Button onClick={() => setResp(null)}>Fechar</Button>}>
          {resp === 'none' ? <p>Nenhuma resposta guardada (ela só fica em memória e some quando o navegador encerra a extensão).</p> : (
            <div className="stack"><p><strong>HTTP {resp.status}</strong> · {new Date(resp.at).toLocaleString('pt-BR')}</p>
              <pre className="small" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 160, overflow: 'auto' }}>{Object.entries(resp.headers).map(([k, v]) => `${k}: ${v}`).join('\n')}</pre>
              <pre className="small" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 260, overflow: 'auto' }}>{resp.body}</pre></div>)}
        </Modal>
      )}
      {confirm && (
        <Modal title="Remover todas as miniaturas" onClose={() => setConfirm(false)} footer={<><Button onClick={() => setConfirm(false)}>Cancelar</Button><Button variant="danger" onClick={() => { setConfirm(false); void removeBy({ kind: 'all' }, ''); }}>Remover {u?.count ?? 0}</Button></>}>
          <p>Os favoritos não são afetados. As miniaturas podem ser baixadas de novo.</p>
        </Modal>
      )}
    </div>
  );
}
