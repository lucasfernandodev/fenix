import type { ApiHost } from './host';
import type { ImportOptions } from '@/modules/io/service';

export const ioApi = (h: ApiHost) => ({
    exportBackup: async () => { await h.ready(); return h.io.exportBackup(); },
    exportSettings: async () => { await h.ready(); return h.io.exportSettings(); },
    exportHtml: async (only?: string[]) => { await h.ready(); return h.io.exportHtml(only); },
    inspect: async (text: string) => { await h.ready(); return h.io.inspect(text); },
    importBookmarks: async (text: string, o: ImportOptions) => { await h.ready(); return h.io.importBookmarks(text, o ?? {}); },
    applySettings: async (text: string, o: ImportOptions) => { await h.ready(); return h.io.applySettings(text, o ?? {}); },
    lastImport: async () => { await h.ready(); return h.io.lastImport(); },
    undoImport: async () => { await h.ready(); return h.io.undoImport(); },
    listBackups: async () => { await h.ready(); return h.io.backups.list(); },
    createBackup: async () => { await h.ready(); return h.io.createBackup('manual'); },
    verifyBackup: async (id: string) => { await h.ready(); return h.io.backups.verify(id); },
    downloadBackup: async (id: string) => { await h.ready(); await h.safety.noteExport(); return { filename: `fenix-backup-${String(id).slice(0, 8)}.json`, text: await h.io.backups.text(id) }; },
    restoreBackup: async (id: string, o: ImportOptions) => { await h.ready(); return h.io.restoreBackup(id, o ?? {}); },
    removeBackup: async (id: string) => { await h.ready(); await h.io.backups.remove(id); h.bus.emit('backup'); },
});
