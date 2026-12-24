import { useMemo, useState } from 'react';
import { X, Copy, Check, MessageCircle } from 'lucide-react';
import { SRI_LANKA_DISTRICTS } from '../../types';
import {
  buildWhatsAppUrl,
  formatRs,
  normalizeSriLankaPhone,
} from '../../utils/formatters';
import { CitySelect } from '../CitySelect';

export interface WhatsAppOrderItem {
  name: string;
  qty: number;
  unitPrice: number;
  color?: string;
}

interface WhatsAppOrderFormProps {
  open: boolean;
  onClose: () => void;
  whatsappNumber: string;
  shopName?: string;
  items: WhatsAppOrderItem[];
  deliveryFee?: number;
  initialNote?: string;
  onNotify: (text: string, tone: 'success' | 'error' | 'info') => void;
}

export function WhatsAppOrderForm({
  open,
  onClose,
  whatsappNumber,
  shopName = 'MS Glowing',
  items,
  deliveryFee = 0,
  initialNote = '',
  onNotify,
}: WhatsAppOrderFormProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [district, setDistrict] = useState('Colombo');
  const [city, setCity] = useState('');
  const [note, setNote] = useState(initialNote);
  const [copied, setCopied] = useState(false);

  const subtotal = useMemo(
    () => items.reduce((sum, item) => sum + item.unitPrice * item.qty, 0),
    [items]
  );
  const totalQty = useMemo(
    () => items.reduce((sum, item) => sum + item.qty, 0),
    [items]
  );
  const totalCod = subtotal + Math.max(0, deliveryFee);

  const itemSummary = useMemo(() => {
    return items
      .map((item) => {
        const label = item.color ? `${item.name} (${item.color})` : item.name;
        return item.qty > 1 ? `${item.qty}x ${label}` : label;
      })
      .join(', ');
  }, [items]);

  // Formatted strictly to match Admin WhatsApp Order Parser labels
  const formattedMessage = useMemo(() => {
    const cleanPhone = phone.trim() ? normalizeSriLankaPhone(phone) : '';
    const lines = [
      `Order — ${shopName}`,
      `Name: ${name.trim() || '-'}`,
      `Phone: ${cleanPhone || '-'}`,
      `Address: ${address.trim() || '-'}`,
      `District: ${district}`,
      `City: ${city.trim() || '-'}`,
      `Item: ${itemSummary}`,
      `Qty: ${totalQty}`,
      `COD: Rs ${Math.round(totalCod)}`,
    ];
    if (deliveryFee > 0) {
      lines.push(`Delivery: Rs ${Math.round(deliveryFee)}`);
    }
    if (note.trim()) {
      lines.push(`Note: ${note.trim()}`);
    }
    return lines.join('\n');
  }, [shopName, name, phone, address, district, city, itemSummary, totalQty, totalCod, deliveryFee, note]);

  if (!open || items.length === 0) return null;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(formattedMessage);
      setCopied(true);
      onNotify('Order details copied. Ready to paste on WhatsApp.', 'success');
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      onNotify('Copy failed. Please select and copy the text manually.', 'error');
    }
  }

  const canSendDirect = name.trim().length >= 2 && phone.trim().length >= 9 && address.trim().length >= 4;

  return (
    <div
      className="fixed inset-0 z-[150] bg-neutral-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="wa-order-form-title"
    >
      <div
        className="w-full max-w-2xl bg-[#faf8f5] rounded-t-2xl sm:rounded-2xl border border-[#e4ddd0] overflow-hidden max-h-[92dvh] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 bg-[#121110] text-white flex items-center justify-between gap-4 border-b border-[#c9a24b]/30 shrink-0">
          <div>
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#d4b263]">
              WhatsApp Order Form
            </p>
            <h2
              id="wa-order-form-title"
              className="font-display text-2xl font-medium tracking-tight text-white mt-0.5"
            >
              Fill &amp; Copy Your Order
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close WhatsApp order form"
            className="w-9 h-9 rounded-full border border-white/15 flex items-center justify-center text-neutral-300 hover:text-white hover:border-white/40 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* Selected Items Strip */}
          <div className="border-b border-[#e4ddd0] pb-4 flex items-start justify-between gap-4 text-sm">
            <div className="min-w-0">
              <p className="text-xs text-neutral-500 mb-0.5">Selected Item(s)</p>
              <p className="font-medium text-neutral-900">{itemSummary}</p>
              <p className="text-xs text-neutral-500 tabular-nums mt-0.5">
                Qty {totalQty}
                {deliveryFee > 0 ? ` · Incl. ${formatRs(deliveryFee)} delivery` : ''}
              </p>
            </div>
            <p className="font-display text-2xl font-semibold text-neutral-900 tabular-nums shrink-0">
              {formatRs(totalCod)}
            </p>
          </div>

          {/* Form Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="wa-name" className="block text-xs font-medium text-neutral-700 mb-1">
                Full Name *
              </label>
              <input
                id="wa-name"
                type="text"
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Nimal Perera"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#d9d0c1] rounded-lg focus:outline-none focus:border-[#9a7420]"
              />
            </div>

            <div>
              <label htmlFor="wa-phone" className="block text-xs font-medium text-neutral-700 mb-1">
                Phone Number *
              </label>
              <input
                id="wa-phone"
                type="tel"
                maxLength={20}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="07XXXXXXXX"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#d9d0c1] rounded-lg focus:outline-none focus:border-[#9a7420] tabular-nums"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="wa-address" className="block text-xs font-medium text-neutral-700 mb-1">
                Delivery Address *
              </label>
              <textarea
                id="wa-address"
                rows={2}
                maxLength={400}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="House no., street, area"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#d9d0c1] rounded-lg focus:outline-none focus:border-[#9a7420] resize-none"
              />
            </div>

            <div>
              <label htmlFor="wa-district" className="block text-xs font-medium text-neutral-700 mb-1">
                District *
              </label>
              <select
                id="wa-district"
                value={district}
                onChange={(e) => {
                  setDistrict(e.target.value);
                  setCity('');
                }}
                className="w-full px-3 py-2.5 text-sm bg-white border border-[#d9d0c1] rounded-lg focus:outline-none focus:border-[#9a7420]"
              >
                {SRI_LANKA_DISTRICTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="wa-city" className="block text-xs font-medium text-neutral-700 mb-1">
                City / Town
              </label>
              <CitySelect
                id="wa-city"
                district={district}
                value={city}
                onChange={setCity}
                className="w-full px-3 py-2.5 text-sm bg-white border border-[#d9d0c1] rounded-lg focus:outline-none focus:border-[#9a7420]"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="wa-note" className="block text-xs font-medium text-neutral-700 mb-1">
                Color / Delivery Note (Optional)
              </label>
              <input
                id="wa-note"
                type="text"
                maxLength={300}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Preferred color, landmark, or delivery time"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#d9d0c1] rounded-lg focus:outline-none focus:border-[#9a7420]"
              />
            </div>
          </div>

          {/* Live Copyable Message Preview */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-neutral-600">
                Formatted Order Message (Copy &amp; Send)
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8a6518] hover:text-[#66490e] cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy Text'}</span>
              </button>
            </div>
            <pre className="p-4 rounded-xl bg-[#121110] text-[#f4efe6] font-mono text-xs leading-relaxed whitespace-pre-wrap select-all border border-[#c9a24b]/25">
              {formattedMessage}
            </pre>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-6 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] bg-white border-t border-[#e4ddd0] flex flex-col sm:flex-row gap-2.5 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="flex-1 py-3 px-5 border border-[#121110] text-[#121110] text-sm font-medium rounded-lg hover:bg-[#f4efe6] transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-700" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Copied Order Details!' : 'Copy Order Details'}</span>
          </button>

          <a
            href={buildWhatsAppUrl(whatsappNumber, formattedMessage)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              if (!canSendDirect) {
                e.preventDefault();
                onNotify('Please enter your Name, Phone, and Address first.', 'info');
              }
            }}
            className={`flex-1 py-3 px-5 text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 ${
              canSendDirect
                ? 'bg-[#121110] text-[#f4efe6] hover:bg-[#2a2723]'
                : 'bg-neutral-300 text-neutral-600 cursor-not-allowed'
            }`}
          >
            <MessageCircle className="w-4 h-4 text-[#d4b263]" />
            <span>Send on WhatsApp</span>
          </a>
        </div>
      </div>
    </div>
  );
}
