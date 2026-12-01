import { useState } from 'react';
import { Button, Field, Input } from '@/components/ui';
import { api } from '@/ui-core/client';
import type { StorageStatus } from '@/modules/data-safety/types';
import { ACCEPT_WORD } from '@/modules/data-safety/service';

/** Tela de decisão: aparece quando o armazenamento não é "instalação nova" nem "íntegro". Nada apaga sozinho. */
export function DataGuardScreen({ status, onRetry }: { status: StorageStatus; onRetry: () => void }) {
  const [word, setWord] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canAccept = status.actions.includes('accept-empty');

  const accept = async () => {
    setBusy(true); setError(null);
    try { await api.safety.accept(word); onRetry(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const diagnostics = async () => {
    const d = await api.safety.diagnostics();
    const url = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = 'fenix-diagnostico.json'; a.click(); URL.revokeObjectURL(url);
  };

  return (
    <main className="guard">
      <div className="card stack" role="alert">
        <h1>{status.title}</h1>
        <p className="muted">{status.message}</p>
        {status.counts && <p className="small faint">Último estado lido: {status.counts.bookmarks} favoritos, {status.counts.folders} pastas, {status.counts.tags} tags.</p>}
        <div className="row"><Button variant="primary" onClick={onRetry}>Tentar de novo</Button><Button onClick={() => void diagnostics()}>Baixar diagnóstico</Button></div>
        {canAccept && (
          <div className="stack" style={{ borderTop: '1px solid var(--border)', paddingTop: 'var(--sp-3)' }}>
            <Field label={`Para continuar com dados vazios, digite ${ACCEPT_WORD}`} hint="Nada será apagado; o Fenix só deixa de proteger o que não encontra mais.">
              {(id) => <Input id={id} value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" />}
            </Field>
            {error && <p className="small" style={{ color: 'var(--danger)' }}>{error}</p>}
            <div><Button variant="danger" disabled={busy || word.trim() !== ACCEPT_WORD} onClick={() => void accept()}>Continuar com dados vazios</Button></div>
          </div>
        )}
      </div>
    </main>
  );
}
