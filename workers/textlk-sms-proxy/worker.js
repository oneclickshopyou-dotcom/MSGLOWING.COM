/**
 * Secure Cloudflare Worker proxy for Text.lk SMS API v3.
 *
 * Keeps your TEXTLK_API_TOKEN strictly server-side (never exposed in GitHub Pages).
 * Required Environment Secrets / Variables in Cloudflare Worker Settings:
 *   - TEXTLK_API_TOKEN     (Secret)  Your regenerated Text.lk Bearer API token
 *   - FIREBASE_WEB_API_KEY (Secret)  Your Firebase project's Web API key (for ID token verification)
 *   - ALLOWED_ORIGINS      (Text)    e.g. https://msglowing.com,https://oneclickshopyou-dotcom.github.io
 *   - ADMIN_EMAILS         (Text)    Comma-separated allowed admin/staff emails (lowercase)
 *   - DEFAULT_SENDER_ID    (Text)    Optional default sender ID, e.g. TextLKDemo
 */

const TEXTLK_SEND_URL = 'https://app.text.lk/api/v3/sms/send';
const MAX_MESSAGES_PER_REQUEST = 50;

function parseList(value) {
  return String(value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function getCorsHeaders(origin, allowedOrigins) {
  const isAllowed = origin && allowedOrigins.includes(origin);
  if (!isAllowed) return null;
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function jsonResponse(body, status, corsHeaders) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...(corsHeaders || {}),
    },
  });
}

async function verifyFirebaseUser(idToken, env) {
  if (!env.FIREBASE_WEB_API_KEY) {
    throw new Error('Server missing FIREBASE_WEB_API_KEY.');
  }
  const verifyUrl = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
    env.FIREBASE_WEB_API_KEY
  )}`;
  const res = await fetch(verifyUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  const user = data && Array.isArray(data.users) ? data.users[0] : null;
  if (!user || !user.email || !user.emailVerified) return null;

  const allowedEmails = parseList(env.ADMIN_EMAILS).map((e) => e.toLowerCase());
  if (!allowedEmails.includes(String(user.email).toLowerCase())) {
    return null;
  }
  return user;
}

function normalizePhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (/^947\d{8}$/.test(digits)) return digits;
  if (/^07\d{8}$/.test(digits)) return `94${digits.slice(1)}`;
  if (/^7\d{8}$/.test(digits)) return `94${digits}`;
  return '';
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowedOrigins = parseList(env.ALLOWED_ORIGINS);
    const corsHeaders = getCorsHeaders(origin, allowedOrigins);

    if (request.method === 'OPTIONS') {
      if (!corsHeaders) {
        return new Response('Forbidden origin', { status: 403 });
      }
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (!corsHeaders) {
      return jsonResponse({ error: 'Origin not allowed.' }, 403, {});
    }

    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed.' }, 405, corsHeaders);
    }

    if (!env.TEXTLK_API_TOKEN) {
      return jsonResponse({ error: 'Server missing TEXTLK_API_TOKEN secret.' }, 500, corsHeaders);
    }

    const authHeader = request.headers.get('Authorization') || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return jsonResponse({ error: 'Missing Authorization bearer token.' }, 401, corsHeaders);
    }

    try {
      const user = await verifyFirebaseUser(match[1].trim(), env);
      if (!user) {
        return jsonResponse({ error: 'Unauthorized account.' }, 403, corsHeaders);
      }
    } catch {
      return jsonResponse({ error: 'Auth verification failed.' }, 500, corsHeaders);
    }

    let payload;
    try {
      payload = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON body.' }, 400, corsHeaders);
    }

    const senderId = String(payload.senderId || env.DEFAULT_SENDER_ID || 'TextLKDemo').trim();
    if (!/^[A-Za-z0-9 ]{1,11}$/.test(senderId)) {
      return jsonResponse(
        { error: 'Sender ID must be 1–11 letters or numbers.' },
        400,
        corsHeaders
      );
    }

    const incoming = Array.isArray(payload.messages) ? payload.messages : [];
    if (incoming.length === 0 || incoming.length > MAX_MESSAGES_PER_REQUEST) {
      return jsonResponse(
        { error: `Send between 1 and ${MAX_MESSAGES_PER_REQUEST} messages per request.` },
        400,
        corsHeaders
      );
    }

    const results = [];
    for (const item of incoming) {
      const recipient = normalizePhone(item && item.recipient);
      const message = String((item && item.message) || '').trim().slice(0, 480);
      const orderId = item && item.orderId ? String(item.orderId).slice(0, 128) : undefined;

      if (!recipient || !message) {
        results.push({
          orderId,
          recipient: recipient || 'invalid',
          ok: false,
          error: !recipient ? 'Invalid Sri Lanka mobile number' : 'Empty message',
        });
        continue;
      }

      try {
        const smsRes = await fetch(TEXTLK_SEND_URL, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.TEXTLK_API_TOKEN}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            recipient,
            sender_id: senderId,
            type: 'plain',
            message,
          }),
        });
        const smsData = await smsRes.json().catch(() => ({}));
        if (smsRes.ok && smsData.status !== 'error') {
          results.push({ orderId, recipient, ok: true });
        } else {
          results.push({
            orderId,
            recipient,
            ok: false,
            error: smsData.message || `Text.lk error (HTTP ${smsRes.status})`,
          });
        }
      } catch {
        results.push({ orderId, recipient, ok: false, error: 'Network error calling Text.lk' });
      }
    }

    const sentCount = results.filter((r) => r.ok).length;
    return jsonResponse(
      {
        sentCount,
        failedCount: results.length - sentCount,
        results,
      },
      200,
      corsHeaders
    );
  },
};
