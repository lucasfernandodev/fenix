import type { ApiHost } from './host';
import { AppError } from '@/core/errors';
import { deleteDatabase } from '@/database/db';

export const dataApi = (h: ApiHost) => ({
    /** Apaga TUDO. A interface exige digitar APAGAR; a guarda é avisada antes. */
    clear: async (word: string) => {
      await h.ready();
      if (word !== 'APAGAR') throw new AppError('INVALID', 'Digite APAGAR para confirmar.');
      await h.safety.acknowledgeReset();
      await deleteDatabase();
      h.settings.invalidate();
      h.invalidateBoot();
      await h.boot();
      h.bus.emit('bookmark', 'folder', 'tag', 'settings', 'trash');
      return true;
    },
});
