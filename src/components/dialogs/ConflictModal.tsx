import { Button, Modal } from '@/components/ui';
import { useConflictRequest } from '@/ui-core/conflict-prompt';
import { plural } from '@/core/i18n';

const SHOW = 6;

/** “Já existe no destino”: não mover/copiar, manter os dois ou substituir (o antigo vai para a lixeira). */
export function ConflictHost() {
  const req = useConflictRequest();
  if (!req) return null;
  const verb = req.op === 'copy' ? 'Copiar' : 'Mover'; const verbLow = verb.toLowerCase();
  const n = req.conflicts.length; const all = n === req.total;
  const canReplace = req.conflicts.every((c) => c.canReplace);
  const nb = req.conflicts.filter((c) => c.existing === null && !c.sameFolder).length;
  const sameAll = req.conflicts.every((c) => c.sameFolder);
  const several = req.total > 1;
  return (
    <Modal title={sameAll ? `${verb} para a mesma pasta` : `Já existe em “${req.destName}”`} onClose={() => req.resolve(null)}
      footer={<>
        <Button onClick={() => req.resolve('skip')}>{several && !all ? 'Pular duplicados' : `Não ${verbLow}`}</Button>
        <Button data-testid="conflict-both" onClick={() => req.resolve('both')}>{sameAll ? `${verb} (numerar a cópia)` : `${verb} mas manter os dois`}</Button>
        <Button variant="danger" data-testid="conflict-replace" disabled={!canReplace} title={canReplace ? undefined : sameAll ? 'Não dá para substituir um item por uma cópia dele mesmo.' : 'Um dos itens não pode ser substituído (a pasta de destino contém o próprio item).'} onClick={() => req.resolve('replace')}>Substituir</Button>
      </>}>
      <div className="stack" data-testid="conflict-modal">
        {sameAll
          ? <p>{plural(n, 'item já está', 'itens já estão')} em “{req.destName}”. Copiar cria {n === 1 ? 'uma cópia numerada' : 'cópias numeradas'} ao lado {n === 1 ? 'dele' : 'deles'} (ex.: “nome (2)”).</p>
          : <p>{plural(n, 'item já existe', 'itens já existem')} {nb === n ? 'entre os escolhidos' : 'no destino'}{several && !all ? ` (de ${req.total} escolhidos)` : ''}. Pastas se comparam pelo <b>nome</b>; favoritos pela <b>URL e pelo título</b>.</p>}
        <ul className="conflict-list">
          {req.conflicts.slice(0, SHOW).map((c, i) => (
            <li key={i}><b>{c.name || c.url}</b>{c.url && c.name ? <span className="muted"> · {c.url}</span> : null}{c.existing === null && !c.sameFolder && <span className="muted"> (repetido na seleção)</span>}{!c.canReplace && !c.sameFolder && <span className="muted"> (não pode ser substituída)</span>}</li>
          ))}
          {n > SHOW && <li className="muted">e mais {n - SHOW}…</li>}
        </ul>
        {sameAll
          ? <p className="muted" style={{ fontSize: 12.5 }}><b>Não {verbLow}:</b> nada é feito. Esc cancela tudo.</p>
          : (
        <p className="muted" style={{ fontSize: 12.5 }}>
            <b>Substituir:</b> o item antigo vai para a lixeira e o novo ocupa o lugar dele{nb ? '; entre os repetidos da seleção, só o último fica' : ''}.
            {' '}<b>Não {verbLow}:</b> {all ? 'nada é processado' : 'só os repetidos ficam de fora; os outros são processados'}. Esc cancela tudo.
          </p>
          )}
      </div>
    </Modal>
  );
}
