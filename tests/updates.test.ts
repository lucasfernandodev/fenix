import { describe, expect, it } from 'vitest';
import { appliedRecord, compareVersions, describeCheck, describeInstall, parseApplied, parseCheck, UPDATE_URL } from '@/core/updates';

describe('atualizações', () => {
  it('descreve a origem da instalação e se há atualização automática', () => {
    expect(describeInstall('development', UPDATE_URL).auto).toBe(false);
    expect(describeInstall('admin', UPDATE_URL)).toMatchObject({ auto: true, label: 'Instalada por política' });
    expect(describeInstall('normal', undefined).auto).toBe(false);
    expect(describeInstall('sideload', UPDATE_URL).auto).toBe(true);
    expect(describeInstall(undefined, UPDATE_URL).label).toBe('Origem desconhecida');
  });
  it('mensagens de cada resultado da verificação', () => {
    const at = 1;
    expect(describeCheck({ status: 'no_update', at }, '0.28.0')).toEqual({ tone: 'ok', text: 'Você está na versão mais recente (0.28.0).' });
    expect(describeCheck({ status: 'update_available', version: '0.28.1', at }, '0.28.0').text).toContain('0.28.1');
    expect(describeCheck({ status: 'throttled', at }, '0.28.0').tone).toBe('warn');
    expect(describeCheck({ status: 'error', error: 'falhou', at }, '0.28.0')).toEqual({ tone: 'bad', text: 'Não foi possível verificar: falhou' });
  });
  it('compara versões e valida o que vem do armazenamento', () => {
    expect(compareVersions('0.28.1', '0.28.0')).toBeGreaterThan(0);
    expect(compareVersions('0.10.0', '0.9.9')).toBeGreaterThan(0);
    expect(compareVersions('1.0', '1.0.0')).toBe(0);
    expect(parseCheck({ status: 'nope', at: 1 })).toBeNull();
    expect(parseCheck({ status: 'no_update', at: 5, extra: 1 })).toEqual({ status: 'no_update', at: 5, version: undefined, error: undefined });
    expect(parseApplied({ from: '1', to: '2' })).toBeNull();
    expect(parseApplied({ from: '1', to: '2', at: 3 })).toEqual({ from: '1', to: '2', at: 3 });
  });
  it('só registra “atualização aplicada” quando o navegador atualizou de outra versão', () => {
    expect(appliedRecord({ reason: 'update', previousVersion: '0.28.0' }, '0.28.1', 9)).toEqual({ from: '0.28.0', to: '0.28.1', at: 9 });
    expect(appliedRecord({ reason: 'install' }, '0.28.1', 9)).toBeNull();
    expect(appliedRecord({ reason: 'update', previousVersion: '0.28.1' }, '0.28.1', 9)).toBeNull();
    expect(appliedRecord({ reason: 'chrome_update', previousVersion: '0.28.0' }, '0.28.1', 9)).toBeNull();
  });
});
