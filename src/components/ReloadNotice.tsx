import { useState } from 'react';
import { Button, Icon, Modal } from '@/components/ui';
import { reloadExtension, useReloadState } from '@/ui-core/extension';

/** Botão de alerta (junto ao de processos) quando a extensão precisa ser recarregada: versão nova ou páginas e serviço incompatíveis. */
export function ReloadNotice() {
  const st = useReloadState();
  const [open, setOpen] = useState(false);
  if (!st.needed) return null;
  return (
    <div className="fdock-item">
      <button type="button" className="pdock-btn pdock-btn--alert" data-testid="reload-notice" aria-label={`${st.title}. Abrir aviso`} onClick={() => setOpen(true)}>
        <Icon name="alert" size={16} /><span className="small">Recarregar</span>
      </button>
      {open && (
        <Modal title={st.title} onClose={() => setOpen(false)} footer={<><Button onClick={() => setOpen(false)}>Agora não</Button><Button variant="primary" data-autofocus data-testid="reload-extension" onClick={reloadExtension}>Recarregar extensão</Button></>}>
          <div className="stack" data-testid="reload-modal" data-reason={st.reason}>
            <p>{st.text}</p>
            <p className="muted small">Ao recarregar, o navegador fecha as páginas abertas do Fenix; esta página é reaberta sozinha no mesmo lugar. Seus favoritos e configurações não são afetados.</p>
          </div>
        </Modal>
      )}
    </div>
  );
}
