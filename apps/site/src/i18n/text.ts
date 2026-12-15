export type TextParams = Record<string, string | number>;

/** Fills `{name}` placeholders; a missing value becomes an empty string. */
export function fillTextParams(template: string, params?: TextParams): string {
  if (!params) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, token: string) => {
    const value = params[token];
    return value === undefined || value === null ? "" : String(value);
  });
}
