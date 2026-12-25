import { auth } from './firebase';
import { toTextLkPhone } from '../utils/formatters';

export interface SmsDispatchMessage {
  orderId?: string;
  recipient: string;
  message: string;
}

export interface SmsDispatchResult {
  orderId?: string;
  recipient: string;
  ok: boolean;
  error?: string;
}

export interface SmsBatchResponse {
  sentCount: number;
  failedCount: number;
  results: SmsDispatchResult[];
}

export function isValidSmsProxyUrl(rawUrl: string): boolean {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.endsWith('.local')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function countSmsParts(text: string): { length: number; parts: number; isUnicode: boolean } {
  const str = text || '';
  const isUnicode = /[^\x20-\x7E\r\n]/.test(str);
  const length = str.length;
  if (length === 0) return { length: 0, parts: 0, isUnicode };
  const singleLimit = isUnicode ? 70 : 160;
  const multiLimit = isUnicode ? 67 : 153;
  const parts = length <= singleLimit ? 1 : Math.ceil(length / multiLimit);
  return { length, parts, isUnicode };
}

export async function sendSmsViaProxy(params: {
  proxyUrl: string;
  senderId: string;
  messages: SmsDispatchMessage[];
}): Promise<SmsBatchResponse> {
  const cleanUrl = params.proxyUrl.trim();
  if (!isValidSmsProxyUrl(cleanUrl)) {
    throw new Error('Enter a valid HTTPS SMS Proxy URL in Settings first.');
  }

  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in again before sending SMS.');
  }

  const senderId = (params.senderId || 'TextLKDemo').trim().slice(0, 11);
  if (!/^[A-Za-z0-9 ]{1,11}$/.test(senderId)) {
    throw new Error('Sender ID must be 1–11 letters or numbers (e.g. TextLKDemo).');
  }

  const normalizedMessages = params.messages.map((m) => ({
    orderId: m.orderId,
    recipient: toTextLkPhone(m.recipient),
    message: (m.message || '').trim().slice(0, 480),
  }));

  const invalid = normalizedMessages.filter((m) => !m.recipient || !m.message);
  if (invalid.length === normalizedMessages.length) {
    throw new Error('No valid Sri Lanka mobile numbers (07XXXXXXXX) found to send.');
  }

  const validMessages = normalizedMessages.filter((m) => m.recipient && m.message);
  const idToken = await user.getIdToken();

  // Chunk into batches of 25 so each proxy request finishes fast and cleanly
  const CHUNK_SIZE = 25;
  const allResults: SmsDispatchResult[] = invalid.map((m) => ({
    orderId: m.orderId,
    recipient: m.recipient || 'invalid',
    ok: false,
    error: !m.recipient ? 'Invalid mobile number' : 'Empty message',
  }));

  for (let i = 0; i < validMessages.length; i += CHUNK_SIZE) {
    const chunk = validMessages.slice(i, i + CHUNK_SIZE);
    const res = await fetch(cleanUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        senderId,
        messages: chunk,
      }),
    });

    let data: { error?: string; results?: SmsDispatchResult[] } = {};
    try {
      data = (await res.json()) as { error?: string; results?: SmsDispatchResult[] };
    } catch {
      // Non-JSON response
    }

    if (!res.ok) {
      throw new Error(
        data.error || `SMS proxy request failed (HTTP ${res.status}). Check your Worker settings.`
      );
    }

    if (Array.isArray(data.results)) {
      allResults.push(...data.results);
    } else {
      chunk.forEach((m) => allResults.push({ orderId: m.orderId, recipient: m.recipient, ok: true }));
    }
  }

  const sentCount = allResults.filter((r) => r.ok).length;
  const failedCount = allResults.length - sentCount;
  return { sentCount, failedCount, results: allResults };
}
