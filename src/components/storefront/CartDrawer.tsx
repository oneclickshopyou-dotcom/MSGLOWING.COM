import React, { useState } from 'react';
import { X, Minus, Plus, Trash2, CheckCircle2, MessageCircle, ShoppingBag } from 'lucide-react';
import { CartItem, SRI_LANKA_DISTRICTS, StorefrontSettings } from '../../types';
import {
  buildWhatsAppUrl,
  formatRs,
  getCartItemKey,
  getColorSwatchHex,
  normalizeSriLankaPhone,
} from '../../utils/formatters';
import { placeCustomerOrder } from '../../lib/firestoreService';
import { extractFriendlyErrorMessage } from '../../lib/firestoreErrors';
import { WhatsAppOrderForm } from './WhatsAppOrderForm';
import { CitySelect } from '../CitySelect';

interface CartDrawerProps {
  open: boolean;
  cart: CartItem[];
  settings: StorefrontSettings;
  onClose: () => void;
  onUpdateQty: (cartKey: string, qty: number) => void;
  onRemoveItem: (cartKey: string) => void;
  onClearCart: () => void;
  onNotify: (text: string, tone: 'success' | 'error' | 'info') => void;
}

export function CartDrawer({
  open,
  cart,
  settings,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onNotify,
}: CartDrawerProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [district, setDistrict] = useState('Colombo');
  const [city, setCity] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmed, setConfirmed] = useState<{
    orderNumber: string;
    total: number;
    items: CartItem[];
  } | null>(null);
  const [waFormOpen, setWaFormOpen] = useState(false);

  if (!open) return null;

  const subtotal = cart.reduce((sum, item) => sum + item.price * item.qty, 0);
  const deliveryFee = cart.length > 0 ? Math.max(0, Number(settings.defaultDeliveryFee) || 0) : 0;
  const total = subtotal + deliveryFee;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!cart.length) return;

    const cleanPhone = normalizeSriLankaPhone(phone);
    if (name.trim().length < 2) {
      onNotify('Please enter your full name.', 'error');
      return;
    }
    if (!/^0\d{9}$/.test(cleanPhone) && cleanPhone.length < 9) {
      onNotify('Please enter a valid Sri Lanka phone number (e.g. 0771234567).', 'error');
      return;
    }
    if (address.trim().length < 4) {
      onNotify('Please enter your complete delivery address.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const orderNumber = await placeCustomerOrder({
        receiverName: name,
        receiverPhone: cleanPhone,
        deliveryAddress: address,
        district,
        city,
        postalCode,
        notes,
        deliveryFee,
        items: cart.map((item) => ({
          productId: item.productId,
          name: item.color ? `${item.name} (${item.color})` : item.name,
          qty: item.qty,
          unitPrice: item.price,
          unitCost: 0,
        })),
      });

      setConfirmed({ orderNumber, total, items: [...cart] });
      onClearCart();
      setName('');
      setPhone('');
      setAddress('');
      setCity('');
      setPostalCode('');
      setNotes('');
      onNotify(`Order ${orderNumber} placed successfully.`, 'success');
    } catch (error) {
      onNotify(extractFriendlyErrorMessage(error), 'error');
    } finally {
      setSubmitting(false);
    }
  }

  function handleClose() {
    setConfirmed(null);
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-[130] bg-neutral-950/50 backdrop-blur-sm flex justify-end"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-label="Shopping bag and checkout"
    >
      <div
        className="w-full max-w-md bg-white h-full max-h-[100dvh] flex flex-col border-l border-neutral-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-neutral-200 shrink-0">
          <h2 className="font-display text-2xl text-neutral-900">
            {confirmed ? 'Order Confirmed' : 'Your Bag'}
          </h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close bag"
            className="w-9 h-9 rounded-full hover:bg-neutral-100 flex items-center justify-center text-neutral-600 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
          {confirmed ? (
            <div className="py-8 text-center space-y-5">
              <div className="w-14 h-14 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div>
                <h3 className="font-display text-3xl text-neutral-900 mb-2">
                  Thank you for your order
                </h3>
                <p className="text-sm text-neutral-600">
                  We have received your Cash on Delivery request and will confirm it shortly.
                </p>
              </div>
              <div className="bg-[#f2efea] rounded-xl p-4 text-left space-y-2 border border-neutral-200">
                <div className="flex justify-between text-xs text-neutral-500">
                  <span>Order Reference</span>
                  <span className="font-mono font-semibold text-neutral-900">
                    {confirmed.orderNumber}
                  </span>
                </div>
                {confirmed.items.map((item) => (
                  <div
                    key={getCartItemKey(item)}
                    className="flex justify-between text-sm text-neutral-800 pt-1 border-t border-neutral-200/70"
                  >
                    <span className="truncate pr-3">
                      {item.qty}x {item.name}
                      {item.color ? ` (${item.color})` : ''}
                    </span>
                    <span className="tabular-nums font-medium shrink-0">
                      {formatRs(item.price * item.qty)}
                    </span>
                  </div>
                ))}
                <div className="flex justify-between text-sm font-semibold text-neutral-900 pt-2 border-t border-neutral-300 tabular-nums">
                  <span>Total COD (incl. delivery)</span>
                  <span>{formatRs(confirmed.total)}</span>
                </div>
              </div>
              <p className="text-xs text-neutral-500">
                Save your reference <span className="font-mono font-medium">{confirmed.orderNumber}</span> to track delivery status anytime on our website.
              </p>
              <div className="space-y-2.5 pt-2">
                <a
                  href={buildWhatsAppUrl(
                    settings.whatsappNumber,
                    `Hi MS Glowing, I just placed order ${confirmed.orderNumber} (Total COD ${formatRs(
                      confirmed.total
                    )}). Please confirm!`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3 px-4 border border-neutral-300 text-neutral-900 text-sm font-medium rounded-lg hover:bg-neutral-50 flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4 text-emerald-600" />
                  <span>Confirm on WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={handleClose}
                  className="w-full py-3 px-4 bg-neutral-900 text-white text-sm font-medium rounded-lg hover:bg-neutral-800 cursor-pointer"
                >
                  Continue Shopping
                </button>
              </div>
            </div>
          ) : cart.length === 0 ? (
            <div className="py-16 text-center space-y-4">
              <ShoppingBag className="w-12 h-12 text-neutral-300 mx-auto" strokeWidth={1.25} />
              <p className="text-sm text-neutral-500">Your shopping bag is currently empty.</p>
              <button
                type="button"
                onClick={handleClose}
                className="px-6 py-2.5 bg-neutral-900 text-white text-sm font-medium rounded-lg hover:bg-neutral-800 cursor-pointer"
              >
                Browse Collection
              </button>
            </div>
          ) : (
            <form id="cod-checkout-form" onSubmit={handleSubmit} className="space-y-6">
              {/* Items */}
              <div className="divide-y divide-neutral-200 border-b border-neutral-200">
                {cart.map((item) => {
                  const itemKey = getCartItemKey(item);
                  return (
                    <div key={itemKey} className="flex gap-3 py-3.5 items-center">
                      <div className="w-16 h-16 rounded-lg overflow-hidden bg-[#f2efea] shrink-0 flex items-center justify-center">
                        {item.image ? (
                          <img
                            src={item.image}
                            alt={item.color ? `${item.name} - ${item.color}` : item.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <ShoppingBag className="w-6 h-6 text-neutral-400" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-neutral-900 truncate">{item.name}</p>
                        {item.color && (
                          <p className="text-[11px] text-neutral-600 flex items-center gap-1.5 mt-0.5">
                            <span
                              className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                              style={{ backgroundColor: getColorSwatchHex(item.color) }}
                              aria-hidden="true"
                            />
                            <span>{item.color}</span>
                          </p>
                        )}
                        <p className="text-xs text-neutral-500 tabular-nums mt-0.5">
                          {formatRs(item.price)} each
                        </p>
                        <div className="inline-flex items-center gap-1 mt-2 border border-neutral-200 rounded-md">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(itemKey, item.qty - 1)}
                            aria-label={`Decrease quantity for ${item.name}`}
                            className="w-7 h-7 flex items-center justify-center text-neutral-600 hover:bg-neutral-100 cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-6 text-center text-xs font-semibold tabular-nums">
                            {item.qty}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateQty(itemKey, Math.min(item.maxStock, item.qty + 1))
                            }
                            aria-label={`Increase quantity for ${item.name}`}
                            className="w-7 h-7 flex items-center justify-center text-neutral-600 hover:bg-neutral-100 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <div className="text-right shrink-0 space-y-2">
                        <p className="text-sm font-semibold text-neutral-900 tabular-nums">
                          {formatRs(item.price * item.qty)}
                        </p>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(itemKey)}
                          aria-label={`Remove ${item.name}`}
                          className="text-neutral-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4 ml-auto" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Delivery Details */}
              <div className="space-y-3.5">
                <h3 className="text-sm font-semibold text-neutral-900">
                  Cash on Delivery Details
                </h3>

                <div>
                  <label htmlFor="co-name" className="block text-xs font-medium text-neutral-600 mb-1">
                    Full Name *
                  </label>
                  <input
                    id="co-name"
                    type="text"
                    required
                    maxLength={120}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Nimal Perera"
                    className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:border-neutral-900"
                  />
                </div>

                <div>
                  <label htmlFor="co-phone" className="block text-xs font-medium text-neutral-600 mb-1">
                    Phone Number *
                  </label>
                  <input
                    id="co-phone"
                    type="tel"
                    required
                    maxLength={20}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="07XXXXXXXX"
                    className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:border-neutral-900 tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="co-address" className="block text-xs font-medium text-neutral-600 mb-1">
                    Delivery Address *
                  </label>
                  <textarea
                    id="co-address"
                    required
                    rows={2}
                    maxLength={400}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="House no., street, town"
                    className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:border-neutral-900 resize-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="co-district" className="block text-xs font-medium text-neutral-600 mb-1">
                      District *
                    </label>
                    <select
                      id="co-district"
                      value={district}
                      onChange={(e) => {
                        setDistrict(e.target.value);
                        setCity('');
                      }}
                      className="w-full px-3 py-2.5 text-sm border border-neutral-300 rounded-lg bg-white focus:outline-none focus:border-neutral-900"
                    >
                      {SRI_LANKA_DISTRICTS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="co-city" className="block text-xs font-medium text-neutral-600 mb-1">
                      City / Town *
                    </label>
                    <CitySelect
                      id="co-city"
                      district={district}
                      value={city}
                      onChange={setCity}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="co-postal" className="block text-xs font-medium text-neutral-600 mb-1">
                      Postal Code
                    </label>
                    <input
                      id="co-postal"
                      type="text"
                      maxLength={20}
                      value={postalCode}
                      onChange={(e) => setPostalCode(e.target.value)}
                      placeholder="Optional"
                      className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:border-neutral-900 tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="co-note" className="block text-xs font-medium text-neutral-600 mb-1">
                      Order Note
                    </label>
                    <input
                      id="co-note"
                      type="text"
                      maxLength={500}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Color preference, etc."
                      className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:border-neutral-900"
                    />
                  </div>
                </div>
              </div>
            </form>
          )}
        </div>

        {!confirmed && cart.length > 0 && (
          <div className="border-t border-[#e5dfd3] px-4 sm:px-6 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-[#faf8f5] space-y-2.5 shrink-0">
            <div className="space-y-1 text-sm">
              <div className="flex justify-between text-neutral-600 tabular-nums">
                <span>Subtotal</span>
                <span>{formatRs(subtotal)}</span>
              </div>
              <div className="flex justify-between text-neutral-600 tabular-nums">
                <span>Island-wide Delivery</span>
                <span>{formatRs(deliveryFee)}</span>
              </div>
              <div className="flex justify-between font-semibold text-[#121110] pt-1.5 border-t border-[#e5dfd3] tabular-nums">
                <span>Total (Cash on Delivery)</span>
                <span>{formatRs(total)}</span>
              </div>
            </div>
            <button
              type="submit"
              form="cod-checkout-form"
              disabled={submitting}
              className="w-full py-3.5 px-6 bg-[#121110] text-[#f6f1e7] text-sm font-medium rounded-lg hover:bg-[#26231f] transition-colors disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Placing Order...' : `Place COD Order — ${formatRs(total)}`}
            </button>
            <button
              type="button"
              onClick={() => setWaFormOpen(true)}
              className="w-full py-2.5 px-4 border border-[#c9a24b] text-[#121110] text-xs font-medium rounded-lg hover:bg-[#faf4e4] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <MessageCircle className="w-3.5 h-3.5 text-[#9a7420]" />
              <span>Copy / Order via WhatsApp</span>
            </button>
          </div>
        )}
      </div>

      <WhatsAppOrderForm
        open={waFormOpen}
        onClose={() => setWaFormOpen(false)}
        whatsappNumber={settings.whatsappNumber}
        shopName={settings.shopName}
        deliveryFee={deliveryFee}
        initialNote={notes}
        items={cart.map((item) => ({
          name: item.name,
          qty: item.qty,
          unitPrice: item.price,
          color: item.color,
        }))}
        onNotify={onNotify}
      />
    </div>
  );
}
