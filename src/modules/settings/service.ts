import type { ChangeBus } from '@/core/change-bus';
import { settingsRepo, KvRepo } from '@/database/repositories';
import { mergeSettings, sanitizeSettings, type Settings } from './registry';

export class SettingsService {
  private cache: Settings | null = null;
  constructor(private bus: ChangeBus, private kv: KvRepo = settingsRepo) {}

  async get(): Promise<Settings> {
    if (this.cache) return this.cache;
    // Sem cache em memória como verdade: o worker é efêmero. O cache só evita releitura enquanto vive.
    this.cache = sanitizeSettings(await this.kv.get('all'));
    return this.cache;
  }

  async update(patch: unknown): Promise<Settings> {
    const next = mergeSettings(await this.get(), patch);
    await this.kv.put('all', next);
    this.cache = next;
    this.bus.emit('settings');
    return next;
  }

  invalidate(): void { this.cache = null; }
}
