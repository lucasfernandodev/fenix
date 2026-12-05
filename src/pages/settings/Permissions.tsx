import { useCallback, useEffect, useState } from 'react';
import { useApp } from '@/ui-core/context';
import { Button } from '@/components/ui';
import { grantOptionalPermission, hasOptionalPermission, revokeOptionalPermission, type OptionalPermission } from '@/ui-core/browser';

const REQUIRED: Array<{ name: string; why: string }> = [
  { name: 'bookmarks', why: 'Ler, criar, mover e excluir os favoritos do Chrome. É a base do Fenix.' },
  { name: 'storage', why: 'Guardar as suas opções e o estado temporário do navegador.' },
  { name: 'unlimitedStorage', why: 'Guardar miniaturas, backups e lixeira sem o limite de cota padrão.' },
  { name: 'favicon', why: 'Mostrar os ícones dos sites (o Chrome entrega as imagens que já tem).' },
  { name: 'alarms', why: 'Rotinas periódicas: backup diário, conferência com o Chrome e limpeza da lixeira.' },
  { name: 'activeTab · scripting', why: 'No popup, ler título, descrição e texto selecionado da aba atual, só quando você clica no ícone.' },
  { name: 'contextMenus', why: 'Menu do botão direito: adicionar a um grupo e atualizar link no grupo.' },
];

const OPTIONAL: Array<{ id: OptionalPermission; name: string; why: string; used: string; lost: string }> = [
  { id: 'topSites', name: 'topSites', why: 'Lista os sites mais visitados do Chrome.', used: 'Homepage › Mais visitados', lost: 'O bloco “Mais visitados” fica vazio.' },
  { id: 'history', name: 'history', why: 'Busca no histórico do Chrome com :h. Nada do histórico é guardado.', used: 'Busca › :h', lost: 'O filtro :h deixa de funcionar.' },
  { id: 'tabs', name: 'tabs', why: 'Ler endereço e título das abas abertas.', used: 'Sessões, “Uma só nova aba”, “Atualizar link no grupo”, comparar com abas abertas', lost: 'As sessões param de ser guardadas; a nova aba única só vale na Homepage do Fenix.' },
  { id: 'hosts', name: 'Acesso a todos os sites', why: 'Baixar a imagem og: das páginas e verificar se os links respondem. Sem isso o navegador esconde as respostas.', used: 'Miniaturas e Verificações › Links quebrados', lost: 'Miniaturas e verificação de links não iniciam.' },
];

export function Permissions() {
  const { toast } = useApp();
  const [state, setState] = useState<Partial<Record<OptionalPermission, boolean>>>({});
  const refresh = useCallback(async () => {
    const entries = await Promise.all(OPTIONAL.map(async (o) => [o.id, await hasOptionalPermission(o.id)] as const));
    setState(Object.fromEntries(entries));
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { // o usuário pode revogar em chrome://extensions com esta página aberta
    try { chrome.permissions.onAdded.addListener(() => void refresh()); chrome.permissions.onRemoved.addListener(() => void refresh()); } catch { /* sem API */ }
  }, [refresh]);

  // O pedido precisa sair direto do clique, antes de qualquer await.
  const grant = (id: OptionalPermission) => { void grantOptionalPermission(id).then((ok) => { toast(ok ? 'Permissão concedida.' : 'O navegador não concedeu a permissão.', ok ? 'success' : 'info'); void refresh(); }); };
  const revoke = async (id: OptionalPermission) => { const ok = await revokeOptionalPermission(id); toast(ok ? 'Permissão removida.' : 'Não foi possível remover.', ok ? 'success' : 'error'); void refresh(); };

  return (
    <div className="stack">
      <h2>Permissões</h2>
      <p className="muted small">O Fenix guarda tudo só neste navegador. As permissões abaixo são o mínimo para cada recurso; as opcionais só são pedidas quando você usa o recurso e podem ser removidas aqui.</p>
      <div className="card stack">
        <h3>Opcionais</h3>
        {OPTIONAL.map((o) => {
          const on = state[o.id];
          return (
            <div key={o.id} className="switch-row" data-perm={o.id}>
              <div className="grow">
                <div><strong>{o.name}</strong> <span className={`badge${on ? ' badge--ok' : ''}`}>{on === undefined ? '…' : on ? 'concedida' : 'não concedida'}</span></div>
                <div className="small muted">{o.why}</div>
                <div className="small faint">Usada em: {o.used}.{on ? ` Se remover: ${o.lost}` : ''}</div>
              </div>
              {on ? <Button size="sm" onClick={() => void revoke(o.id)}>Remover</Button> : <Button size="sm" variant="primary" onClick={() => grant(o.id)}>Conceder</Button>}
            </div>
          );
        })}
      </div>
      <div className="card stack">
        <h3>Sempre ativas (instalação)</h3>
        {REQUIRED.map((r) => <div key={r.name} className="switch-row"><div className="grow"><strong>{r.name}</strong><div className="small muted">{r.why}</div></div><span className="badge">sempre</span></div>)}
      </div>
    </div>
  );
}
