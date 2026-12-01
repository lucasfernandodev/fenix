import type { BookmarksApi } from './adapter';
import type { NativeEventKind } from '@/modules/sync/engine';

/** Registra os cinco eventos. Deve ser chamado de forma SÍNCRONA no escopo global do service worker. */
export function registerBookmarkListeners(api: BookmarksApi, on: (kind: NativeEventKind, id: string) => void): void {
  api.onCreated.addListener((id) => on('created', id));
  api.onChanged.addListener((id) => on('changed', id));
  api.onMoved.addListener((id) => on('moved', id));
  api.onRemoved.addListener((id) => on('removed', id));
  api.onChildrenReordered.addListener((id) => on('reordered', id));
}
