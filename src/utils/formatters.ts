import { Product, OrderLineItem } from '../types';

export function formatRs(amount: number): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return `Rs ${Math.round(num).toLocaleString('en-US')}`;
}

export function getEffectivePrice(product: Pick<Product, 'price' | 'offerPrice'>): number {
  const regular = Number(product.price) || 0;
  const offer = Number(product.offerPrice) || 0;
  return offer > 0 && offer < regular ? offer : regular;
}

export function hasActiveOffer(product: Pick<Product, 'price' | 'offerPrice'>): boolean {
  const regular = Number(product.price) || 0;
  const offer = Number(product.offerPrice) || 0;
  return offer > 0 && offer < regular;
}

export function slugify(input: string): string {
  const s = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 120);
  return s || 'bag-item';
}

export function emailToKey(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/\./g, '_')
    .replace(/@/g, '__at__')
    .replace(/\+/g, '__plus__');
}

export function phoneToKey(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return 'unknown';
  return digits.length >= 9 ? digits.slice(-9) : digits;
}

export function normalizeSriLankaPhone(phone: string): string {
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('94') && digits.length === 11) {
    digits = '0' + digits.slice(2);
  } else if (digits.length === 9 && digits.startsWith('7')) {
    digits = '0' + digits;
  }
  return digits;
}

export function formatPhoneForCourier(phone: string): string {
  const normalized = normalizeSriLankaPhone(phone);
  if (normalized.length === 10 && normalized.startsWith('0')) {
    return normalized.slice(1);
  }
  return normalized;
}

export function toWhatsAppNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('94')) return digits;
  if (digits.startsWith('0')) return '94' + digits.slice(1);
  return '94' + digits;
}

export function buildWhatsAppUrl(phone: string, text: string): string {
  const clean = toWhatsAppNumber(phone);
  if (!clean) return '#';
  return `https://wa.me/${clean}?text=${encodeURIComponent(text)}`;
}

export function toTextLkPhone(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (/^947\d{8}$/.test(digits)) return digits;
  if (/^07\d{8}$/.test(digits)) return `94${digits.slice(1)}`;
  if (/^7\d{8}$/.test(digits)) return `94${digits}`;
  return '';
}

export function buildSmsUrl(phone: string, text: string): string {
  const clean = toTextLkPhone(phone) || toWhatsAppNumber(phone);
  if (!clean) return '#';
  return `sms:+${clean}?body=${encodeURIComponent(text)}`;
}

export function safeUrl(url: string): string {
  const trimmed = (url || '').trim();
  if (trimmed.startsWith('https://')) {
    return trimmed;
  }
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/assets/')) {
    return `.${trimmed}`;
  }
  if (trimmed.startsWith('./src/assets/') || trimmed.startsWith('./assets/')) {
    return trimmed;
  }
  return '';
}

export function normalizeStoredUrl(url: string): string {
  const trimmed = (url || '').trim();
  if (trimmed.startsWith('https://')) {
    return trimmed;
  }
  if (trimmed.startsWith('./src/assets/') || trimmed.startsWith('./assets/')) {
    return trimmed.slice(1);
  }
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/assets/')) {
    return trimmed;
  }
  return '';
}

export function getCartItemKey(item: { productId: string; color?: string }): string {
  return `${item.productId}::${(item.color || '').trim().toLowerCase()}`;
}

export function extractItemColor(name: string): { baseName: string; color: string } {
  const trimmed = (name || '').trim();
  const match = trimmed.match(/^(.*?)\s*\(([^()]{1,32})\)$/);
  if (!match) return { baseName: trimmed, color: '' };
  const baseName = match[1].trim();
  const candidate = match[2].trim();
  // Skip parenthetical notes that look like prices or quantities
  if (!baseName || /\d/.test(candidate) || /^(pcs|qty|rs)\b/i.test(candidate)) {
    return { baseName: trimmed, color: '' };
  }
  return { baseName, color: candidate };
}

export function formatItemNameWithColor(name: string, color?: string): string {
  const trimmedName = (name || '').trim();
  const trimmedColor = (color || '').trim();
  if (!trimmedColor) return trimmedName.slice(0, 120);
  const existing = extractItemColor(trimmedName);
  const base = existing.color ? existing.baseName : trimmedName;
  return `${base} (${trimmedColor})`.slice(0, 120);
}

export function getProductColorOptions(
  product: Pick<Product, 'colorVariants' | 'colors' | 'images'>
): Array<{ color: string; image: string; stock?: number }> {
  if (Array.isArray(product.colorVariants) && product.colorVariants.length > 0) {
    return product.colorVariants
      .filter((v) => v && String(v.color || '').trim())
      .map((v) => ({
        color: String(v.color).trim(),
        image: v.image || product.images?.[0] || '',
        stock: typeof v.stock === 'number' ? v.stock : undefined,
      }));
  }
  const rawColors = String(product.colors || '')
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);
  return rawColors.map((color) => ({
    color,
    image: product.images?.[0] || '',
  }));
}

export function getColorSwatchHex(colorName: string): string {
  const raw = (colorName || '').trim().toLowerCase();
  if (!raw) return '#8c8276';

  const exactMap: Record<string, string> = {
    black: '#1a1918',
    noir: '#1a1918',
    onyx: '#1f1e1d',
    obsidian: '#161514',
    white: '#f7f6f2',
    ivory: '#f4f0e6',
    cream: '#efe7d6',
    'off white': '#f2efe8',
    offwhite: '#f2efe8',
    pink: '#e598a8',
    'baby pink': '#f2c0cb',
    'dusty pink': '#d49aa3',
    'hot pink': '#db4d82',
    blush: '#e8b4bc',
    rose: '#c97b84',
    red: '#a6262e',
    maroon: '#631d25',
    burgundy: '#6e2230',
    wine: '#5f1e2c',
    brown: '#6f4e37',
    espresso: '#3d2b22',
    coffee: '#5c4033',
    mocha: '#6e5041',
    chocolate: '#4d3326',
    tan: '#b6895b',
    camel: '#c19a6b',
    cognac: '#9f5b2d',
    saddle: '#8b4e2b',
    beige: '#d8c5a8',
    nude: '#cfa992',
    sand: '#ccb999',
    champagne: '#d9c6a3',
    taupe: '#99897c',
    khaki: '#9f9468',
    grey: '#7c7b78',
    gray: '#7c7b78',
    charcoal: '#3c3c3c',
    ash: '#9c9b98',
    silver: '#bfc1c2',
    gold: '#c9a24b',
    'rose gold': '#c99382',
    blue: '#3b6ca8',
    navy: '#1f2e4d',
    'sky blue': '#7eb4dc',
    sky: '#7eb4dc',
    teal: '#2a7b7c',
    green: '#2f6f4e',
    emerald: '#1e6e53',
    olive: '#6b7040',
    sage: '#8ca086',
    mint: '#9fd0ba',
    yellow: '#e0bc4a',
    mustard: '#c7972e',
    orange: '#d6783c',
    peach: '#eab08f',
    coral: '#df7b6b',
    purple: '#6b4c80',
    lavender: '#b399c7',
    lilac: '#c2a7d1',
  };

  if (exactMap[raw]) return exactMap[raw];

  const entries = Object.entries(exactMap).sort((a, b) => b[0].length - a[0].length);
  for (const [key, hex] of entries) {
    if (raw.includes(key)) return hex;
  }

  return '#8c8276';
}

export function generateCustomerOrderNumber(): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  const randomValues = new Uint8Array(4);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(randomValues);
    for (let i = 0; i < 4; i++) {
      suffix += alphabet[randomValues[i] % alphabet.length];
    }
  } else {
    for (let i = 0; i < 4; i++) {
      suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
  }
  return `MS-${yy}${mm}${dd}-${suffix}`;
}

export function buildItemsSummary(items: OrderLineItem[]): string {
  return items
    .map((item) => (item.qty > 1 ? `${item.qty}x ${item.name}` : item.name))
    .join(', ')
    .slice(0, 580);
}

export function formatTimestamp(value: unknown): string {
  if (!value) return '-';
  let date: Date | null = null;
  if (value instanceof Date) {
    date = value;
  } else if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    date = (value as { toDate: () => Date }).toDate();
  } else if (typeof value === 'string' || typeof value === 'number') {
    date = new Date(value);
  }
  if (!date || Number.isNaN(date.getTime())) return '-';
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(value: unknown): string {
  if (!value) return '-';
  let date: Date | null = null;
  if (value instanceof Date) {
    date = value;
  } else if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    date = (value as { toDate: () => Date }).toDate();
  } else if (typeof value === 'string' || typeof value === 'number') {
    date = new Date(value);
  }
  if (!date || Number.isNaN(date.getTime())) return '-';
  return `${date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
  })} ${date.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

export function timestampToMillis(value: unknown): number {
  if (!value) return 0;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'object' && value !== null && 'toMillis' in value && typeof (value as { toMillis: () => number }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const t = new Date(value).getTime();
    return Number.isNaN(t) ? 0 : t;
  }
  return 0;
}

export function fillWhatsAppTemplate(
  template: string,
  vars: {
    name: string;
    order_number: string;
    description: string;
    qty: number;
    cod: number;
    waybill: string;
    courier: string;
    shop: string;
  }
): string {
  return (template || '')
    .replace(/\{name\}/g, vars.name || '')
    .replace(/\{order_number\}/g, vars.order_number || '')
    .replace(/\{description\}/g, vars.description || '')
    .replace(/\{qty\}/g, String(vars.qty || 1))
    .replace(/\{cod\}/g, String(Math.round(vars.cod || 0)))
    .replace(/\{waybill\}/g, vars.waybill || '-')
    .replace(/\{courier\}/g, vars.courier || '-')
    .replace(/\{shop\}/g, vars.shop || 'MS Glowing');
}

export function parseWaybillCode(code: string): {
  prefix: string;
  num: number;
  pad: number;
} | null {
  const m = code.trim().match(/^(.*?)(\d+)$/);
  if (!m) return null;
  return {
    prefix: m[1],
    num: parseInt(m[2], 10),
    pad: m[2].length,
  };
}

export function incrementWaybillCode(code: string, offset: number): string | null {
  const parsed = parseWaybillCode(code);
  if (!parsed) return null;
  const next = parsed.num + offset;
  if (next < 0) return null;
  return `${parsed.prefix}${String(next).padStart(parsed.pad, '0')}`;
}

export function computeNextWaybillFromOrders(
  startCode: string,
  endCode: string,
  existingWaybills: string[]
): string | null {
  const p1 = parseWaybillCode(startCode);
  const p2 = parseWaybillCode(endCode);
  if (!p1 || !p2) return null;
  if (p1.prefix.toLowerCase() !== p2.prefix.toLowerCase()) return null;
  const minNum = Math.min(p1.num, p2.num);
  const maxNum = Math.max(p1.num, p2.num);
  const pad = Math.max(p1.pad, p2.pad);

  const usedSet = new Set<number>();
  for (const wb of existingWaybills) {
    if (!wb) continue;
    const parsed = parseWaybillCode(wb);
    if (!parsed) continue;
    if (parsed.prefix.toLowerCase() !== p1.prefix.toLowerCase()) continue;
    if (parsed.num >= minNum && parsed.num <= maxNum) {
      usedSet.add(parsed.num);
    }
  }

  // Prefer continuing after highest used code, otherwise fill first unused gap
  let maxUsed: number | null = null;
  usedSet.forEach((n) => {
    if (maxUsed === null || n > maxUsed) maxUsed = n;
  });

  if (maxUsed === null) {
    return `${p1.prefix}${String(minNum).padStart(pad, '0')}`;
  }
  if (maxUsed + 1 <= maxNum) {
    return `${p1.prefix}${String(maxUsed + 1).padStart(pad, '0')}`;
  }
  // If top reached, check if any earlier number in range was skipped/freed
  for (let n = minNum; n <= maxNum; n++) {
    if (!usedSet.has(n)) {
      return `${p1.prefix}${String(n).padStart(pad, '0')}`;
    }
  }
  return null;
}

export function computeRangeStats(
  startCode: string,
  endCode: string,
  existingWaybills: string[]
): {
  next: string | null;
  used: number;
  remaining: number;
  total: number;
} {
  const p1 = parseWaybillCode(startCode);
  const p2 = parseWaybillCode(endCode);
  if (!p1 || !p2 || p1.prefix.toLowerCase() !== p2.prefix.toLowerCase()) {
    return { next: null, used: 0, remaining: 0, total: 0 };
  }
  const minNum = Math.min(p1.num, p2.num);
  const maxNum = Math.max(p1.num, p2.num);
  const total = Math.max(0, maxNum - minNum + 1);
  const usedSet = new Set<number>();

  for (const wb of existingWaybills) {
    if (!wb) continue;
    const parsed = parseWaybillCode(wb);
    if (!parsed) continue;
    if (parsed.prefix.toLowerCase() !== p1.prefix.toLowerCase()) continue;
    if (parsed.num >= minNum && parsed.num <= maxNum) {
      usedSet.add(parsed.num);
    }
  }

  return {
    next: computeNextWaybillFromOrders(startCode, endCode, existingWaybills),
    used: usedSet.size,
    remaining: Math.max(0, total - usedSet.size),
    total,
  };
}

export function computeNextAvailableWaybill(
  ranges: Array<{ id: string; startCode: string; endCode: string }>,
  existingWaybills: string[],
  preferredRangeId?: string
): { waybill: string; rangeId: string } | null {
  if (!ranges.length) return null;
  const ordered = preferredRangeId
    ? [
        ...ranges.filter((r) => r.id === preferredRangeId),
        ...ranges.filter((r) => r.id !== preferredRangeId),
      ]
    : ranges;

  for (const range of ordered) {
    const next = computeNextWaybillFromOrders(range.startCode, range.endCode, existingWaybills);
    if (next) {
      return { waybill: next, rangeId: range.id };
    }
  }
  return null;
}

export function computeSequentialWaybills(
  startCode: string,
  count: number,
  existingWaybills: string[],
  endCode?: string
): string[] {
  const startParsed = parseWaybillCode(startCode);
  if (!startParsed || count <= 0) return [];
  const endParsed = endCode ? parseWaybillCode(endCode) : null;
  const hasValidEnd =
    endParsed && endParsed.prefix.toLowerCase() === startParsed.prefix.toLowerCase();
  const maxNum = hasValidEnd ? Math.max(startParsed.num, endParsed.num) : startParsed.num + 100000;
  const pad = hasValidEnd ? Math.max(startParsed.pad, endParsed.pad) : startParsed.pad;

  const usedUpper = new Set(existingWaybills.map((w) => w.trim().toUpperCase()).filter(Boolean));
  const out: string[] = [];
  let cursor = startParsed.num;

  while (out.length < count && cursor <= maxNum) {
    const candidate = `${startParsed.prefix}${String(cursor).padStart(pad, '0')}`;
    if (!usedUpper.has(candidate.toUpperCase())) {
      out.push(candidate);
      usedUpper.add(candidate.toUpperCase());
    }
    cursor += 1;
  }
  return out;
}
