import { Address } from '@ton/core';

type ToncenterStackItem = [string, unknown];

export type ToncenterRunGetMethodResponse = {
  ok: boolean;
  result?: {
    stack: ToncenterStackItem[];
  };
  error?: string;
};

export type ToncenterSendBocResponse = {
  ok: boolean;
  result?: { hash?: string } | string;
  error?: string;
};

export type ToncenterAddressInformationResponse = {
  ok: boolean;
  result?: {
    state?: string;
    balance?: string;
    code?: string;
    data?: string;
  };
  error?: string;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableHttpStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status < 600);
}

async function parseJsonResponse<T>(res: Response, url: string): Promise<T> {
  const text = await res.text().catch(() => '');
  if (!res.ok) {
    throw new Error(`${new URL(url).hostname} HTTP ${res.status} for ${url}${text ? `: ${text.slice(0, 200)}` : ''}`);
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`${new URL(url).hostname} invalid JSON for ${url}${text ? `: ${text.slice(0, 200)}` : ''}`);
  }
}

function getToncenterConfig() {
  const apiUrl = (import.meta as any).env?.VITE_TONCENTER_API_URL as string | undefined;
  const apiKey = (import.meta as any).env?.VITE_TONCENTER_API_KEY as string | undefined;
  return { apiUrl: apiUrl || 'https://toncenter.com/api/v2', apiKey };
}

function getTonapiConfig() {
  const toncenterUrl = (import.meta as any).env?.VITE_TONCENTER_API_URL as string | undefined;
  const isTestnet = /testnet/i.test(toncenterUrl || '');
  const apiUrl = (import.meta as any).env?.VITE_TONAPI_API_URL as string | undefined;
  const apiKey = (import.meta as any).env?.VITE_TONAPI_API_KEY as string | undefined;
  return { apiUrl: apiUrl || (isTestnet ? 'https://testnet.tonapi.io' : 'https://tonapi.io'), apiKey };
}

function normalizeToncenterBaseUrl(raw: string): string {
  let trimmed = raw.trim().replace(/\/+$/, '');
  trimmed = trimmed.replace(/\/jsonRPC$/i, '');
  if (!/\/api\/v\d+$/i.test(trimmed)) {
    if (/\/api$/i.test(trimmed)) return `${trimmed}/v2`;
    if (/\/api\/v\d+/i.test(trimmed)) return trimmed;
    return `${trimmed}/api/v2`;
  }
  return trimmed;
}

function normalizeTonapiBaseUrl(raw: string): string {
  let trimmed = raw.trim().replace(/\/+$/, '');
  trimmed = trimmed.replace(/\/v2$/i, '');
  return trimmed;
}

function isTonapiTestnetUrl(raw: string): boolean {
  return /testnet/i.test(raw || '');
}

function toTonapiAccountId(addressRawOrFriendly: string): string {
  const input = (addressRawOrFriendly || '').trim();
  if (!input) return input;
  try {
    if (input.includes(':')) {
      const { apiUrl } = getTonapiConfig();
      return Address.parseRaw(input).toString({
        urlSafe: true,
        bounceable: true,
        testOnly: isTonapiTestnetUrl(apiUrl),
      });
    }
    return Address.parse(input).toString({ urlSafe: true, bounceable: true });
  } catch {
    return input;
  }
}

async function toncenterJsonRpc<T>(method: string, params: Record<string, unknown>): Promise<T> {
  const { apiUrl, apiKey } = getToncenterConfig();
  const base = normalizeToncenterBaseUrl(apiUrl);
  const url = new URL(base + '/jsonRPC');
  if (apiKey) url.searchParams.set('api_key', apiKey);

  const payload = { jsonrpc: '2.0', id: Date.now(), method, params };
  const maxRetries = 5;
  let lastErr: unknown = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const text = await res.text().catch(() => '');

      if (res.ok) {
        try {
          return JSON.parse(text) as T;
        } catch {
          throw new Error(`Toncenter invalid JSON for ${url.toString()}${text ? `: ${text.slice(0, 200)}` : ''}`);
        }
      }

      const retryable = res.status === 429 || (res.status >= 500 && res.status < 600);
      if (retryable && attempt < maxRetries) {
        const ra = res.headers.get('retry-after');
        const raMs = ra && /^\d+$/.test(ra) ? Number(ra) * 1000 : null;
        const baseDelay = raMs ?? Math.min(8000, 400 * 2 ** attempt);
        const jitter = Math.floor(Math.random() * 200);
        await sleep(baseDelay + jitter);
        continue;
      }

      if (res.status === 429) {
        throw new Error(
          `Toncenter HTTP 429 for ${url.toString()}: ${text || 'Ratelimit exceeded'}. ` +
            `Hint: set VITE_TONCENTER_API_KEY to avoid rate limits, or wait and retry.`
        );
      }

      throw new Error(`Toncenter HTTP ${res.status} for ${url.toString()}${text ? `: ${text.slice(0, 200)}` : ''}`);
    } catch (e) {
      lastErr = e;
      if (attempt < maxRetries) {
        const baseDelay = Math.min(8000, 400 * 2 ** attempt);
        const jitter = Math.floor(Math.random() * 200);
        await sleep(baseDelay + jitter);
        continue;
      }
      throw e;
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

async function tonapiJson<T>(path: string, init?: { method?: 'GET' | 'POST'; body?: unknown }): Promise<T> {
  const { apiUrl, apiKey } = getTonapiConfig();
  const base = normalizeTonapiBaseUrl(apiUrl);
  const url = `${base}${path.startsWith('/v2/') ? path : `/v2/${path.replace(/^\//, '')}`}`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers.Authorization = /^Bearer\s+/i.test(apiKey) ? apiKey : `Bearer ${apiKey}`;
    headers['X-API-Key'] = apiKey;
  }

  const method = init?.method ?? 'GET';
  const maxRetries = 3;
  let lastErr: unknown = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, {
        method,
        headers,
        body: method === 'POST' ? JSON.stringify(init?.body ?? {}) : undefined,
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        if (isRetryableHttpStatus(res.status) && attempt < maxRetries) {
          const ra = res.headers.get('retry-after');
          const raMs = ra && /^\d+$/.test(ra) ? Number(ra) * 1000 : null;
          const baseDelay = raMs ?? Math.min(5000, 300 * 2 ** attempt);
          const jitter = Math.floor(Math.random() * 200);
          await sleep(baseDelay + jitter);
          continue;
        }
        throw new Error(`${new URL(url).hostname} HTTP ${res.status} for ${url}${text ? `: ${text.slice(0, 200)}` : ''}`);
      }

      const text = await res.text().catch(() => '');
      try {
        return JSON.parse(text) as T;
      } catch {
        throw new Error(`${new URL(url).hostname} invalid JSON for ${url}${text ? `: ${text.slice(0, 200)}` : ''}`);
      }
    } catch (e) {
      lastErr = e;
      const msg = e instanceof Error ? e.message : String(e);
      const isHttp4xx = /\bHTTP 4\d\d\b/.test(msg);
      if (attempt < maxRetries && !isHttp4xx) {
        const baseDelay = Math.min(5000, 300 * 2 ** attempt);
        const jitter = Math.floor(Math.random() * 200);
        await sleep(baseDelay + jitter);
        continue;
      }
      throw e;
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

async function toncenterRestGet<T>(endpoint: string, params: Record<string, string>): Promise<T> {
  const { apiUrl, apiKey } = getToncenterConfig();
  const base = normalizeToncenterBaseUrl(apiUrl);
  const url = new URL(base + `/${endpoint.replace(/^\//, '')}`);
  if (apiKey) url.searchParams.set('api_key', apiKey);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }

  const res = await fetch(url.toString(), { method: 'GET' });
  return await parseJsonResponse<T>(res, url.toString());
}

function normalizeTonapiStackItem(item: any): ToncenterStackItem | null {
  if (Array.isArray(item) && typeof item[0] === 'string') {
    return item as ToncenterStackItem;
  }
  if (!item || typeof item !== 'object') return null;

  const rawType = String(item.type ?? item['@type'] ?? '').toLowerCase();
  if (!rawType) return null;

  const type =
    rawType === 'slice'
      ? 'cell'
      : rawType === 'int' || rawType === 'integer'
        ? 'num'
        : rawType;
  let value: unknown =
    item.num ??
    item.cell ??
    item.slice ??
    item.bytes ??
    item.value ??
    item.items ??
    item.list ??
    item.tuple ??
    item.stack;

  if (type === 'num') {
    if (typeof value === 'number' || typeof value === 'bigint') value = String(value);
    if (typeof value === 'object' && value && typeof (value as any).value === 'string') {
      value = (value as any).value;
    }
  }

  if (type === 'cell' && value && typeof value === 'object') {
    const bytes = (value as any).bytes ?? (value as any).value;
    if (typeof bytes === 'string') value = { bytes };
  }

  return [type, value];
}

function normalizeTonapiStack(stackRaw: unknown): ToncenterStackItem[] {
  if (!Array.isArray(stackRaw)) return [];
  return stackRaw.map(normalizeTonapiStackItem).filter((x): x is ToncenterStackItem => Array.isArray(x));
}

function extractErrorMessage(value: unknown, fallback: string): string {
  if (typeof value === 'string' && value.trim()) return value;
  if (value && typeof value === 'object') {
    const msg =
      (value as any).error ??
      (value as any).message ??
      (value as any).detail ??
      (value as any).description;
    if (typeof msg === 'string' && msg.trim()) return msg;
  }
  return fallback;
}

async function runGetMethodTonapi(addressRaw: string, method: string): Promise<ToncenterRunGetMethodResponse> {
  const accountId = encodeURIComponent(toTonapiAccountId(addressRaw));
  const methodName = encodeURIComponent(method);
  const data: any = await tonapiJson(`/v2/blockchain/accounts/${accountId}/methods/${methodName}`, {
    method: 'POST',
    body: { args: [] },
  });

  const stack = normalizeTonapiStack(data?.stack ?? data?.result?.stack);
  if (stack.length > 0) {
    return { ok: true, result: { stack } };
  }

  if (Array.isArray(data?.stack)) {
    return { ok: true, result: { stack } };
  }

  const exitCode = typeof data?.exit_code === 'number' ? data.exit_code : undefined;
  if (data?.success === false || (typeof exitCode === 'number' && exitCode !== 0)) {
    return {
      ok: false,
      error: extractErrorMessage(data, `TonAPI runGetMethod(${method}) failed${exitCode !== undefined ? ` (exit_code=${exitCode})` : ''}`),
    };
  }

  if (data?.error) {
    return { ok: false, error: extractErrorMessage(data, `TonAPI runGetMethod(${method}) failed`) };
  }

  return { ok: true, result: { stack: [] } };
}

async function getAddressInformationTonapi(addressRaw: string): Promise<ToncenterAddressInformationResponse> {
  const { apiUrl, apiKey } = getTonapiConfig();
  const base = normalizeTonapiBaseUrl(apiUrl);
  const accountId = encodeURIComponent(toTonapiAccountId(addressRaw));
  const url = `${base}/v2/blockchain/accounts/${accountId}`;
  const headers: Record<string, string> = {};
  if (apiKey) {
    headers.Authorization = /^Bearer\s+/i.test(apiKey) ? apiKey : `Bearer ${apiKey}`;
    headers['X-API-Key'] = apiKey;
  }

  const res = await fetch(url, { method: 'GET', headers });
  if (res.status === 404) {
    // TonAPI returns 404 for missing/uninitialized accounts during W5 auto-detect.
    return { ok: true, result: { state: 'uninitialized', balance: '0' } };
  }
  const data: any = await parseJsonResponse<any>(res, url);

  const resultNode = data?.result && typeof data.result === 'object' ? data.result : data;
  const state =
    (typeof resultNode?.state === 'string' && resultNode.state) ||
    (typeof resultNode?.status === 'string' && resultNode.status) ||
    (typeof resultNode?.account_status === 'string' && resultNode.account_status) ||
    undefined;
  const balanceRaw = resultNode?.balance;
  const balance =
    typeof balanceRaw === 'string'
      ? balanceRaw
      : typeof balanceRaw === 'number' || typeof balanceRaw === 'bigint'
        ? String(balanceRaw)
        : undefined;

  const code = typeof resultNode?.code === 'string' ? resultNode.code : undefined;
  const accountData = typeof resultNode?.data === 'string' ? resultNode.data : undefined;

  return { ok: true, result: { state, balance, code, data: accountData } };
}

async function sendBocReturnHashTonapi(bocBase64: string): Promise<ToncenterSendBocResponse> {
  const data: any = await tonapiJson('/v2/blockchain/message', {
    method: 'POST',
    body: { boc: bocBase64 },
  });

  const hash =
    (typeof data?.hash === 'string' && data.hash) ||
    (typeof data?.message_hash === 'string' && data.message_hash) ||
    (typeof data?.tx_hash === 'string' && data.tx_hash) ||
    (typeof data?.result?.hash === 'string' && data.result.hash) ||
    '';

  return { ok: true, result: hash ? { hash } : data };
}

export async function runGetMethod(addressRaw: string, method: string): Promise<ToncenterRunGetMethodResponse> {
  try {
    const res = await runGetMethodTonapi(addressRaw, method);
    if (res.ok && (!res.result || !Array.isArray(res.result.stack) || res.result.stack.length === 0)) {
      return await toncenterJsonRpc<ToncenterRunGetMethodResponse>('runGetMethod', { address: addressRaw, method, stack: [] });
    }
    return res;
  } catch {
    return await toncenterJsonRpc<ToncenterRunGetMethodResponse>('runGetMethod', { address: addressRaw, method, stack: [] });
  }
}

export async function sendBocReturnHash(bocBase64: string): Promise<ToncenterSendBocResponse> {
  try {
    return await sendBocReturnHashTonapi(bocBase64);
  } catch {
    return await toncenterJsonRpc<ToncenterSendBocResponse>('sendBocReturnHash', { boc: bocBase64 });
  }
}

export function extractTxHash(res: ToncenterSendBocResponse): string {
  const r: any = res?.result as any;
  if (!r) return '';
  if (typeof r === 'string') return r;
  if (typeof r === 'object') {
    if (typeof r.hash === 'string') return r.hash;
    if (typeof r.message_hash === 'string') return r.message_hash;
    if (typeof r.tx_hash === 'string') return r.tx_hash;
    if (typeof r.result?.hash === 'string') return r.result.hash;
  }
  return '';
}

export async function getAddressInformation(addressRaw: string): Promise<ToncenterAddressInformationResponse> {
  try {
    // TonAPI returns HTTP 404 for missing/uninitialized accounts and DevTools logs each 404 request,
    // which creates noisy console output during W5 auto-detection (multiple candidate addresses).
    // For this specific lookup we prefer Toncenter first, then fallback to TonAPI.
    return await toncenterJsonRpc<ToncenterAddressInformationResponse>('getAddressInformation', { address: addressRaw });
  } catch {
    return await getAddressInformationTonapi(addressRaw);
  }
}

export async function getJettonWallets(addressRaw: string): Promise<any> {
  return await toncenterRestGet<any>('getJettonWallets', { address: addressRaw });
}

export function readStackInt(item?: ToncenterStackItem): bigint {
  if (!item) throw new Error('Empty stack');
  const [type, valueRaw] = item;
  if (type !== 'num') throw new Error(`Unexpected stack type: ${type}`);
  if (typeof valueRaw !== 'string') throw new Error(`Unexpected stack value type for num: ${typeof valueRaw}`);
  const v = valueRaw.trim();
  if (/^-0x/i.test(v)) {
    return -BigInt(`0x${v.slice(3)}`);
  }
  return BigInt(v);
}

export function readStackCellBocBase64(item?: ToncenterStackItem): string {
  if (!item) throw new Error('Empty stack');
  const [type, valueRaw] = item;
  if (type !== 'cell') throw new Error(`Unexpected stack type: ${type}`);

  if (typeof valueRaw === 'string') {
    return valueRaw;
  }
  if (valueRaw && typeof valueRaw === 'object') {
    const bytes = (valueRaw as any).bytes;
    if (typeof bytes === 'string') {
      return bytes;
    }
  }
  throw new Error(`Unexpected stack value for cell: ${Object.prototype.toString.call(valueRaw)}`);
}
