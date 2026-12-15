export const iso = (value: Date | string | null | undefined): string | null => (value ? new Date(value).toISOString() : null);

/** Escapes %, _ and \ so user text can be used safely inside ILIKE. */
export const likePattern = (text: string) => `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
