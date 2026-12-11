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
  const nb = req.conflicts.filter((c) => c.existing === null).length;
  return (
    <Modal title={`Já existe em “${req.destName}”`} onClose={() => req.resolve(null)}
      footer={<>
        <Button onClick={() => req.resolve('skip')}>Não {verbLow}</Button>
        <Button data-testid="conflict-both" onClick={() => req.resolve('both')}>{verb} mas manter os dois</Button>
        <Button variant="danger" data-testid="conflict-replace" disabled={!canReplace} title={canReplace ? undefined : 'Uma das pastas contém o próprio item e não pode ser substituída.'} onClick={() => req.resolve('replace')}>Substituir</Button>
      </>}>
      <div className="stack" data-testid="conflict-modal">
        <p>{plural(n, 'item já existe', 'itens já existem')} {nb === n ? 'entre os escolhidos' : 'no destino'}. Pastas se comparam pelo <b>nome</b>; favoritos pela <b>URL e pelo título</b>.</p>
        <ul className="conflict-list">
          {req.conflicts.slice(0, SHOW).map((c, i) => (
            <li key={i}><b>{c.name || c.url}</b>{c.url && c.name ? <span className="muted"> · {c.url}</span> : null}{c.existing === null && <span className="muted"> (repetido na seleção)</span>}{!c.canReplace && <span className="muted"> (não pode ser substituída)</span>}</li>
          ))}
          {n > SHOW && <li className="muted">e mais {n - SHOW}…</li>}
        </ul>
        <p className="muted" style={{ fontSize: 12.5 }}>
          <b>Substituir:</b> o item antigo vai para a lixeira e o novo ocupa o lugar dele{nb ? '; entre os repetidos da seleção, só o último fica' : ''}.
          {' '}<b>Não {verbLow}:</b> {all ? 'nada é processado' : 'só os repetidos ficam de fora; os outros são processados'}. Esc cancela tudo.
        </p>
      </div>
    </Modal>
  );
}
