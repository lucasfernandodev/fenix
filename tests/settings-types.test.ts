import { describe, it, expect, expectTypeOf } from 'vitest';
import { DEFAULT_SETTINGS, OPTIONS, type Settings } from '@/modules/settings/registry';

/** O tipo `Settings` sai do registro: estas verificações rodam no `tsc` (o vitest só confere a execução). */
describe('Settings derivado do registro', () => {
  it('tipos de cada família de opção', () => {
    expectTypeOf<Settings['manager']['cardsPerRow']>().toEqualTypeOf<number>();
    expectTypeOf<Settings['manager']['folderPreviews']>().toEqualTypeOf<boolean>();
    expectTypeOf<Settings['manager']['viewMode']>().toEqualTypeOf<'list' | 'thumbs' | 'reorganize'>();
    expectTypeOf<Settings['appearance']['theme']>().toEqualTypeOf<'dark' | 'light' | 'system'>();
    expectTypeOf<Settings['thumbnails']['excludedDomains']>().toEqualTypeOf<string[]>();
    expectTypeOf<Settings['related']['criteria']>().toEqualTypeOf<Array<'domain' | 'sharedTags'>>();
    expectTypeOf<Settings['priorities']['domains']>().toEqualTypeOf<Record<string, 'medium' | 'high'>>();
    expectTypeOf<Settings['schemaVersion']>().toEqualTypeOf<number>();
    // @ts-expect-error opção que não existe no registro
    void DEFAULT_SETTINGS.manager.naoExiste;
    // @ts-expect-error tipo errado
    const bad: Settings['manager']['cardsPerRow'] = 'x'; void bad;
  });
  it('todas as opções do registro existem em DEFAULT_SETTINGS com o tipo do padrão', () => {
    for (const o of OPTIONS) { const [m, k] = o.key.split('.'); const v = (DEFAULT_SETTINGS as unknown as Record<string, Record<string, unknown>>)[m][k]; expect(v).toEqual(o.default); }
  });
});
