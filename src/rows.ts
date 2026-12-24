export function parseRows(value?: string | null): number | undefined {
  const rows = Number(value);
  return Number.isInteger(rows) && rows >= 1 && rows <= 20 ? rows : undefined;
}
