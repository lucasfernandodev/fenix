export type ErrorCode =
  | 'INVALID' | 'NOT_FOUND' | 'CONFLICT' | 'STORAGE' | 'DATA_GUARD' | 'PERMISSION' | 'UNKNOWN_METHOD' | 'INTERNAL';

/** Único tipo de erro de domínio; atravessa o RPC com `code` e `details`. */
export class AppError extends Error {
  constructor(public code: ErrorCode, message: string, public details?: unknown) {
    super(message);
    this.name = 'AppError';
  }
}

export interface SerializedError { code: ErrorCode; message: string; details?: unknown }

export function serializeError(e: unknown): SerializedError {
  if (e instanceof AppError) return { code: e.code, message: e.message, details: e.details };
  const msg = e instanceof Error ? e.message : String(e);
  return { code: 'INTERNAL', message: msg };
}
