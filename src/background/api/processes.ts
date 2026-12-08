import type { ApiHost } from './host';
import { PROCESSES } from '@/modules/processes/registry';

export const processesApi = (h: ApiHost) => ({
  /** Lista fixa: quais processos existem e se cada um pode rodar em segundo plano. */
  defs: async () => PROCESSES.map((p) => ({ ...p })),
  status: async () => { await h.ready(); return h.processes.status(); },
  cancel: async (id: string) => { await h.ready(); h.processes.cancel(String(id)); },
  /** A interface avisa que o usuário confirmou sair da página e que isso encerra o processo. */
  noteLeft: async (id: string) => { await h.ready(); await h.processes.noteLeft(String(id)); },
  log: async () => { await h.ready(); return h.processes.log(); },
  clearLog: async () => { await h.ready(); await h.processes.clearLog(); },
});
