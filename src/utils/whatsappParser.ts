import { SRI_LANKA_DISTRICTS } from '../types';
import { normalizeSriLankaPhone } from './formatters';

export interface ParsedWhatsAppOrder {
  receiverName: string;
  receiverPhone: string;
  deliveryAddress: string;
  district: string;
  city: string;
  description: string;
  qty: number;
  codHint: number;
}

export function parseWhatsAppOrder(raw: string): ParsedWhatsAppOrder {
  const lines = raw
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const out: ParsedWhatsAppOrder = {
    receiverName: '',
    receiverPhone: '',
    deliveryAddress: '',
    district: '',
    city: '',
    description: '',
    qty: 1,
    codHint: 0,
  };

  const matchers: Array<[keyof ParsedWhatsAppOrder, RegExp]> = [
    ['receiverName', /^(?:name|full\s*name|receiver)\s*[:\-=]\s*(.+)$/i],
    ['receiverPhone', /^(?:phone|tel|mobile|contact|no)\s*[:\-=]\s*(.+)$/i],
    ['deliveryAddress', /^(?:address|delivery\s*address|addr)\s*[:\-=]\s*(.+)$/i],
    ['district', /^district\s*[:\-=]\s*(.+)$/i],
    ['city', /^(?:city|town)\s*[:\-=]\s*(.+)$/i],
    ['description', /^(?:item|items|product|bag|description)\s*[:\-=]\s*(.+)$/i],
    ['qty', /^(?:qty|quantity)\s*[:\-=]\s*(.+)$/i],
    ['codHint', /^(?:cod|amount|total|price)\s*[:\-=]\s*(.+)$/i],
  ];

  for (const line of lines) {
    for (const [key, regex] of matchers) {
      const m = line.match(regex);
      if (!m) continue;
      const value = m[1].trim();
      if (key === 'qty') {
        const parsed = parseInt(value.replace(/\D/g, ''), 10);
        if (parsed > 0) out.qty = Math.min(parsed, 999);
      } else if (key === 'codHint') {
        const num = parseFloat(value.replace(/[^\d.]/g, ''));
        if (Number.isFinite(num) && num >= 0) out.codHint = num;
      } else {
        out[key] = value;
      }
      break;
    }
  }

  if (!out.receiverPhone) {
    const phoneMatch = raw.replace(/[^\d]/g, '').match(/(?:94|0)?7\d{8}/);
    if (phoneMatch) {
      out.receiverPhone = phoneMatch[0];
    }
  }

  if (out.receiverPhone) {
    out.receiverPhone = normalizeSriLankaPhone(out.receiverPhone);
  }

  if (!out.district) {
    for (const d of SRI_LANKA_DISTRICTS) {
      if (new RegExp(`\\b${d}\\b`, 'i').test(raw)) {
        out.district = d;
        break;
      }
    }
  }

  return out;
}
