import type { ApiHost } from './host';
import { APP_VERSION } from '@/core/constants';

export const appApi = (h: ApiHost) => ({ status: async () => ({ version: APP_VERSION }) });
