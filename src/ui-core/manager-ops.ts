import { useMemo } from 'react';
import { api } from './client';
import { useApp } from './context';
import { plural } from '@/core/i18n';
import type { ItemRef } from '@/core/types';
import { askConflict, type Choice } from './conflict-prompt';

type Moved = Array<ItemRef & { from: { folderId: string; position: number } }>;

/**
 * Mover/copiar/excluir com aviso e "Desfazer". Único caminho usado por lista, miniaturas, painéis, teclado e "Mover para…".
 * Só chama a API: a lógica (fila serial, Chrome, ordem) fica nos serviços.
 */
export function useItemOps() {
  const { toast, attempt } = useApp();
  /** Pergunta o que fazer com o que já existe no destino. null = cancelou (ou deu erro): nada é feito. */
  const resolveConflicts = async (op: 'move' | 'copy', items: ItemRef[], destId: string, destName: string): Promise<Choice | null | 'both'> => {
    const found = await attempt(() => api.items.conflicts(items, destId, op));
    if (found === undefined || found === null) return null;
    if (!found.length) return 'both';
    return askConflict({ op, destName, total: items.length, conflicts: found });
  };
  return useMemo(() => {
    const word = (n: number, one: string, many: string) => plural(n, one, many);
    return {
      /** Exclui favoritos e pastas (lixeira se ligada) com aviso e "Desfazer" que restaura tudo. */
      async remove(items: ItemRef[], trashOn: boolean): Promise<boolean> {
        const r = await attempt(async () => {
          const entries: string[] = [];
          const bs = items.filter((i) => i.kind === 'bookmark').map((i) => i.id);
          if (bs.length) entries.push(...(await api.bookmarks.delete(bs)).entryIds);
          for (const f of items.filter((i) => i.kind === 'folder')) { const e = (await api.folders.delete(f.id)).entryId; if (e) entries.push(e); }
          return entries;
        });
        if (!r) return false;
        toast(trashOn ? `${word(items.length, 'item enviado', 'itens enviados')} à lixeira.` : `${word(items.length, 'item excluído', 'itens excluídos')}.`, 'success',
          r.length ? { label: 'Desfazer', run: () => { void attempt(async () => { for (const e of r) await api.trash.restore(e); }); } } : undefined);
        return true;
      },
      /** `index` = posição final do primeiro item (ver ItemsService). Se algo já existir no destino, pergunta (não mover / manter os dois / substituir). */
      async move(items: ItemRef[], destId: string, destName: string, index?: number): Promise<boolean> {
        const choice = await resolveConflicts('move', items, destId, destName);
        if (!choice) return false;
        const r = await attempt(() => api.items.move(items, destId, index, choice));
        if (!r) return false;
        if (!r.moved.length) { if (r.skipped) toast('Nada foi movido: os itens já existiam no destino.', 'info'); return true; } // soltar na própria pasta: nada a avisar
        const moved = r.moved as Moved;
        const trashed = r.trashed ?? [];
        toast(`${word(moved.length, 'item movido', 'itens movidos')} para “${destName}”${trashed.length ? `; ${word(trashed.length, 'antigo foi para a lixeira', 'antigos foram para a lixeira')}` : ''}${r.skipped ? `; ${r.skipped} não ${r.skipped === 1 ? 'foi movido' : 'foram movidos'}` : ''}.`, 'success',
          { label: 'Desfazer', run: () => { void attempt(async () => { await api.items.restore(moved); for (const e of trashed) await api.trash.restore(e); }); } });
        return true;
      },
      async copy(items: ItemRef[], destId: string, destName: string, index?: number): Promise<boolean> {
        const choice = await resolveConflicts('copy', items, destId, destName);
        if (!choice) return false;
        const r = await attempt(() => api.items.copy(items, destId, index, choice));
        if (!r) return false;
        const created = r.created; const trashed = r.trashed ?? [];
        if (!created.length) { if (r.skipped) toast('Nada foi copiado: os itens já existiam no destino.', 'info'); return true; }
        toast(`${word(created.length, 'item copiado', 'itens copiados')} para “${destName}”${trashed.length ? `; ${word(trashed.length, 'antigo foi para a lixeira', 'antigos foram para a lixeira')}` : ''}${r.skipped ? `; ${r.skipped} não ${r.skipped === 1 ? 'foi copiado' : 'foram copiados'}` : ''}.`, 'success', {
          label: 'Desfazer',
          run: () => {
            void attempt(async () => {
              const b = created.filter((c) => c.kind === 'bookmark').map((c) => c.id);
              const entries: string[] = [];
              if (b.length) entries.push(...(await api.bookmarks.delete(b)).entryIds);
              for (const f of created.filter((c) => c.kind === 'folder')) { const e = (await api.folders.delete(f.id)).entryId; if (e) entries.push(e); }
              if (entries.length) await api.trash.purge(entries); // cópia desfeita não deixa lixo na lixeira
              for (const e of trashed) await api.trash.restore(e); // o que foi substituído volta
            });
          },
        });
        return true;
      },
    };
  }, [toast, attempt]);
}
