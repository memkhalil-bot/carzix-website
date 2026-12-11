export function fmtQAR(amount: number | null | undefined): string {
  if (amount == null) return '—';
  return `QAR ${Number(amount).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function fmtUSD(amount: number | null | undefined): string {
  if (amount == null) return '—';
  return `$ ${Number(amount).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function fmtDate(d: string | null | undefined): string {
  if (!d) return '—';
  try {
    const dt = new Date(d);
    const dd = String(dt.getDate()).padStart(2, '0');
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const yyyy = dt.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  } catch {
    return d;
  }
}

export function todayISO(): string {
  return new Date().toISOString().split('T')[0];
}

export function uuid(): string {
  return crypto.randomUUID();
}
