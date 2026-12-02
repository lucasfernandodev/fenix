import { useMemo } from 'react';
import { api } from './client';
import { useApp } from './context';
import { plural } from '@/core/i18n';
import type { ItemRef } from '@/core/types';

type Moved = Array<ItemRef & { from: { folderId: string; position: number } }>;

/**
 * Mover/copiar/excluir com aviso e "Desfazer". Único caminho usado por lista, miniaturas, painéis, teclado e "Mover para…".
 * Só chama a API: a lógica (fila serial, Chrome, ordem) fica nos serviços.
 */
export function useItemOps() {
  const { toast, attempt } = useApp();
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
      /** `index` = posição final do primeiro item (ver ItemsService). */
      async move(items: ItemRef[], destId: string, destName: string, index?: number): Promise<boolean> {
        const r = await attempt(() => api.items.move(items, destId, index));
        if (!r) return false;
        if (!r.moved.length) return true; // soltar na própria pasta: nada a avisar
        const moved = r.moved as Moved;
        toast(`${word(moved.length, 'item movido', 'itens movidos')} para “${destName}”.`, 'success', { label: 'Desfazer', run: () => { void attempt(() => api.items.restore(moved)); } });
        return true;
      },
      async copy(items: ItemRef[], destId: string, destName: string, index?: number): Promise<boolean> {
        const r = await attempt(() => api.items.copy(items, destId, index));
        if (!r) return false;
        const created = r.created;
        toast(`${word(created.length, 'item copiado', 'itens copiados')} para “${destName}”.`, 'success', {
          label: 'Desfazer',
          run: () => {
            void attempt(async () => {
              const b = created.filter((c) => c.kind === 'bookmark').map((c) => c.id);
              const entries: string[] = [];
              if (b.length) entries.push(...(await api.bookmarks.delete(b)).entryIds);
              for (const f of created.filter((c) => c.kind === 'folder')) { const e = (await api.folders.delete(f.id)).entryId; if (e) entries.push(e); }
              if (entries.length) await api.trash.purge(entries); // cópia desfeita não deixa lixo na lixeira
            });
          },
        });
        return true;
      },
    };
  }, [toast, attempt]);
}
