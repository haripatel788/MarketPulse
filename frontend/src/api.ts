export function normalizeTickerInput(raw: string): string {
  let v = String(raw || '').toUpperCase().replace(/[^A-Z0-9.\-^]/g, '');
  const caret = v.indexOf('^');
  if (caret > 0) v = v.replace(/\^/g, '');
  if (v.includes('^') && v.indexOf('^') !== 0) v = v.replace(/\^/g, '');
  return v.slice(0, 10);
}

export function formatApiError(data: unknown, status: number): string {
  if (!data || typeof data !== 'object') return `HTTP ${status}`;
  const d = (data as { detail?: unknown }).detail;
  if (status === 429 && d && typeof d === 'object' && !Array.isArray(d)) {
    const obj = d as { scope?: string; retry_after_seconds?: number };
    if (obj.scope === 'predict_daily_public') {
      return 'Daily guest forecast limit reached (3/day). Sign in for higher limits, or try again tomorrow.';
    }
    const retrySec = Number(obj.retry_after_seconds || 0);
    if (retrySec > 0) {
      const mins = Math.ceil(retrySec / 60);
      return `Rate limit reached. Try again in about ${mins} minute${mins === 1 ? '' : 's'}.`;
    }
    return 'Rate limit reached. Please wait a bit and try again.';
  }
  if (typeof d === 'string') {
    if (d === 'Unable to load data for this ticker right now.') {
      return 'Market data is unavailable for that ticker right now. Verify the symbol (e.g. AAPL, MSFT, SPY).';
    }
    return d;
  }
  if (Array.isArray(d)) {
    return d.map((x: { msg?: string }) => x.msg || JSON.stringify(x)).join('; ');
  }
  try {
    return JSON.stringify(data);
  } catch {
    return `HTTP ${status}`;
  }
}

export async function apiFetch(
  path: string,
  token: string | null,
  onUnauthorized: () => void,
  opts: RequestInit = {},
): Promise<Response> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(opts.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(path, { ...opts, headers });
  if (res.status === 401 && token) {
    onUnauthorized();
  }
  return res;
}
