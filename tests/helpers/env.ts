import { deleteDatabase } from '@/database/db';
import { memoryMarkers } from '@/modules/data-safety/markers';
import type { InitMarker } from '@/modules/data-safety/types';
import type { NativeNode } from '@/integrations/chrome-bookmarks/adapter';
import { Runtime } from '@/background/runtime';
import { registerBookmarkListeners } from '@/integrations/chrome-bookmarks/listeners';
import { FakeBookmarks, flush } from './fake-chrome';

export const bm = (id: string, title: string, url: string): NativeNode => ({ id, title, url, dateAdded: 1_700_000_000_000 });
export const folder = (id: string, title: string, children: NativeNode[] = []): NativeNode => ({ id, title, children });

/** Preenche o Chrome falso a partir de uma árvore (pastas e favoritos), por baixo dos panos (sem disparar eventos). */
export async function seed(fake: FakeBookmarks, tree: NativeNode[]): Promise<void> {
  const walk = async (n: NativeNode, parent: string) => {
    if (n.url !== undefined) { await fake.create({ parentId: parent, title: n.title, url: n.url }); return; }
    const f = await fake.create({ parentId: parent, title: n.title });
    for (const c of n.children ?? []) await walk(c, f.id);
  };
  for (const root of tree) for (const top of root.children ?? []) for (const c of top.children ?? []) await walk(c, top.id);
}

export const SAMPLE: NativeNode[] = [folder('0', '', [
  folder('1', 'Barra de favoritos', [bm('x', 'Exemplo', 'https://example.com/a'), folder('y', 'Docs', [bm('z', 'MDN', 'https://developer.mozilla.org/')]), bm('w', 'Ruim', 'javascript:alert(1)')]),
  folder('2', 'Outros favoritos', [bm('v', 'GitHub', 'https://github.com/')]),
])];

export async function makeRuntime(o: { tree?: NativeNode[]; marker?: InitMarker | null; fresh?: boolean; fake?: FakeBookmarks; listen?: boolean; fetcher?: import('@/modules/checks/links').Fetcher; hasHostAccess?: () => Promise<boolean>; encoder?: import('@/integrations/image/encode').Encoder; capturer?: import('@/integrations/image/capture').Capturer; deps?: Partial<ConstructorParameters<typeof Runtime>[0]> } = {}) {
  if (o.fresh !== false) await deleteDatabase();
  const fake = o.fake ?? new FakeBookmarks();
  if (!o.fake) { await seed(fake, o.tree ?? SAMPLE); await flush(5); } // eventos da semeadura não contam
  const markers = memoryMarkers(o.marker ?? null);
  let t = 1_800_000_000_000;
  const rt = new Runtime({ bookmarks: fake, markers, origin: 'chrome-extension://test/', now: () => (t += 1000), debounceMs: 0, fetcher: o.fetcher, hasHostAccess: o.hasHostAccess, encoder: o.encoder, capturer: o.capturer, ...o.deps });
  if (o.listen !== false) registerBookmarkListeners(fake, (k, id) => rt.onNativeEvent(k, id));
  return { rt, fake, markers };
}

export const call = async <T = unknown>(rt: Runtime, method: string, ...args: unknown[]): Promise<T> => {
  const r = await rt.handle({ method, args });
  if (!r.ok) throw Object.assign(new Error(r.error.message), { code: r.error.code });
  return r.value as T;
};
