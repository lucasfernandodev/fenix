import { Icon } from '@/components/ui';
import { downloadText } from '@/ui-core/browser';
import type { Bookmark } from '@/core/types';

/** Corta com "..." (a dica `title` mostra o texto completo). */
export const clipText = (s: string, n = 32): string => (s.length > n ? s.slice(0, n) + '...' : s);
export const fmtDate = (t: number): string => new Date(t).toLocaleDateString('pt-BR');
export const copyText = async (s: string): Promise<boolean> => { try { await navigator.clipboard.writeText(s); return true; } catch { return false; } };

const csvCell = (v: string): string => (/[",\n;]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
export function exportCsv(name: string, rows: Array<{ b: Bookmark; path: string; extra?: string }>): void {
  const head = ['Título', 'URL', 'Domínio', 'Pasta', 'Criado em', 'Observação'];
  const body = rows.map(({ b, path, extra }) => [b.title, b.url, b.domain, path, new Date(b.createdAt).toISOString(), extra ?? ''].map(csvCell).join(','));
  downloadText(name, '﻿' + [head.join(','), ...body].join('\r\n'), 'text/csv');
}

/** Título e endereço cortados em 32 caracteres; o texto completo vai na dica. */
export function Clipped({ text, cls = '' }: { text: string; cls?: string }) {
  return <span className={cls} title={text}>{clipText(text)}</span>;
}
export function BmLine({ b, path, extra }: { b: Bookmark; path?: string; extra?: React.ReactNode }) {
  return (
    <div className="chk-line">
      <div className="chk-title"><Clipped text={b.title} /></div>
      <div className="chk-url muted small"><Clipped text={b.url} /></div>
      <div className="chk-meta muted small">
        <span title="Domínio">{b.domain}</span>{path && <span title={path}> · {clipText(path, 28)}</span>}
        {b.tags.length > 0 && <span> · {b.tags.length} tag{b.tags.length > 1 ? 's' : ''}</span>}<span> · {fmtDate(b.createdAt)}</span>{extra}
      </div>
    </div>
  );
}

/** Caminho da pasta como trilha: pastas ancestrais discretas e a pasta final em destaque; quebra de linha quando falta espaço, texto completo na dica. */
export function PathCrumbs({ path }: { path?: string }) {
  if (!path) return <span className="crumbs-path muted">—</span>;
  const parts = path.split(' / ');
  return (
    <span className="crumbs-path" title={path} aria-label={`Pasta: ${parts.join(', dentro de ')}`}>
      <Icon name="folder" size={13} />
      {parts.map((p, i) => <span key={i} className="crumbs-seg-wrap">{i > 0 && <Icon name="chevronRight" size={11} />}<span className={i === parts.length - 1 ? 'crumbs-seg crumbs-seg--last' : 'crumbs-seg'}>{p}</span></span>)}
    </span>
  );
}
