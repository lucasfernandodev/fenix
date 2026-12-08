import type { ApiHost } from './host';
import { appApi } from './app';
import { safetyApi } from './safety';
import { settingsApi } from './settings';
import { syncApi } from './sync';
import { foldersApi } from './folders';
import { bookmarksApi } from './bookmarks';
import { homeApi } from './home';
import { searchApi } from './search';
import { historyApi } from './history';
import { itemsApi } from './items';
import { tagsApi } from './tags';
import { trashApi } from './trash';
import { ioApi } from './io';
import { thumbsApi } from './thumbs';
import { popupApi } from './popup';
import { sessionsApi } from './sessions';
import { groupsApi } from './groups';
import { checksApi } from './checks';
import { dataApi } from './data';
import { processesApi } from './processes';

/** Fachada `api.<namespace>.<método>`: um arquivo por namespace em `src/background/api/`. Para um namespace novo, crie o arquivo e liste aqui. */
export const buildApi = (h: ApiHost) => ({
  app: appApi(h),
  safety: safetyApi(h),
  settings: settingsApi(h),
  sync: syncApi(h),
  folders: foldersApi(h),
  bookmarks: bookmarksApi(h),
  home: homeApi(h),
  search: searchApi(h),
  history: historyApi(h),
  items: itemsApi(h),
  tags: tagsApi(h),
  trash: trashApi(h),
  io: ioApi(h),
  thumbs: thumbsApi(h),
  popup: popupApi(h),
  sessions: sessionsApi(h),
  groups: groupsApi(h),
  checks: checksApi(h),
  data: dataApi(h),
  processes: processesApi(h),
});
