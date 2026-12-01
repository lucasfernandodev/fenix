/** Identificador interno estável (UUID). Nunca use o id nativo do Chrome como identidade. */
export const newId = (): string => crypto.randomUUID();
