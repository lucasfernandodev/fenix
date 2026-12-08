import { useApp } from '@/ui-core/context';
import { ProcessDock } from './ProcessDock';
import { ReloadNotice } from './ReloadNotice';

/**
 * Canto fixo onde ficam os botões flutuantes (aviso de recarregar e processos em segundo plano).
 * Os botões ficam empilhados dentro do mesmo contêiner: a posição vem de Configurações e um nunca cobre o outro.
 */
export function FloatingDock() {
  const { settings } = useApp();
  const pos = settings?.processes.dockPosition ?? 'bottom-right';
  return <div className="fdock" data-pos={pos}><ReloadNotice /><ProcessDock top={pos.startsWith('top')} /></div>;
}
