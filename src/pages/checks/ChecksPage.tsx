import { useEffect } from 'react';
import { navigate, useRoute } from '@/ui-core/router';
import { SideNav, type NavGroup } from '@/components/layout/SideNav';
import { Duplicates } from './Duplicates';
import { Compare } from './Compare';
import { Links } from './Links';
import { Classifier } from './Classifier';
import { Resources } from './Resources';

export const CHECKS_NAV: NavGroup[] = [
  { id: 'dups', label: 'Duplicatas', items: [{ id: 'duplicates', label: 'Encontrar duplicatas' }, { id: 'compare', label: 'Entre duas pastas' }] },
  { id: 'links', label: 'Links', items: [{ id: 'links', label: 'Verificar links quebrados' }, { id: 'classifier', label: 'Classificador' }] },
  { id: 'res', label: 'Recursos', items: [{ id: 'resources', label: 'Recursos' }] },
];
const SECTIONS: Record<string, { title: string; View: () => JSX.Element | null }> = {
  duplicates: { title: 'Encontrar duplicatas', View: Duplicates }, compare: { title: 'Entre duas pastas', View: Compare },
  links: { title: 'Verificar links quebrados', View: Links }, classifier: { title: 'Classificador', View: Classifier }, resources: { title: 'Recursos', View: Resources }
};

export function ChecksPage() {
  const route = useRoute();
  const seg = route.path.split('/')[2] ?? 'duplicates';
  const current = SECTIONS[seg] ? seg : 'duplicates';
  useEffect(() => { if (seg === 'sessions') navigate('/groups/sessions'); }, [seg]); // as sessões salvas agora ficam em Grupos
  const { title, View } = SECTIONS[current];
  return (
    <section>
      <div className="page-head"><h1>Verificações</h1></div>
      <div className="with-side">
        <SideNav label="Verificações" groups={CHECKS_NAV} current={current} onSelect={(id) => navigate(`/checks/${id}`)} />
        <div className="stack"><h2 className="chk-h2">{title}</h2><View /></div>
      </div>
    </section>
  );
}
