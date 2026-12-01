import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { EmptyState, Spinner } from '@/components/ui';
import { plural } from '@/core/i18n';

/** F0: resumo. A homepage de verdade (pesquisa central, Mais visitados, carrosséis) chega na fase F4. */
export function HomePage() {
  const { rev } = useApp();
  const n = useAsync(() => api.bookmarks.count(), [rev.bookmark]);
  const tree = useAsync(() => api.folders.tree(), [rev.folder, rev.bookmark]);
  if (n.loading && n.data === undefined) return <div className="center" style={{ padding: 48 }}><Spinner /></div>;
  return (
    <section>
      <div className="page-head"><h1>Fenix</h1><p className="muted">{plural(n.data ?? 0, 'favorito lido', 'favoritos lidos')} do Chrome em {plural(tree.data?.length ?? 0, 'pasta de topo', 'pastas de topo')}.</p></div>
      <EmptyState icon="columns" title="A homepage completa chega na fase 4">Pesquisa central, “Mais visitados” e carrosséis. Por enquanto, use “Gerenciar” para navegar pelos favoritos.</EmptyState>
    </section>
  );
}
