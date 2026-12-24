import React, { useEffect, useRef, useState } from 'react';
import { X, Plus, Trash2, Camera, ClipboardPaste, Wand2 } from 'lucide-react';
import {
  Courier,
  Customer,
  OperationsSettings,
  Order,
  OrderLineItem,
  OrderStatus,
  Product,
  SRI_LANKA_DISTRICTS,
  WaybillRange,
} from '../../types';
import {
  computeNextAvailableWaybill,
  computeNextWaybillFromOrders,
  computeRangeStats,
  extractItemColor,
  formatItemNameWithColor,
  formatRs,
  getColorSwatchHex,
  getEffectivePrice,
  getProductColorOptions,
  safeUrl,
} from '../../utils/formatters';
import { parseWhatsAppOrder } from '../../utils/whatsappParser';
import {
  addWaybillRange,
  createAdminOrder,
  updateAdminOrder,
} from '../../lib/firestoreService';
import { extractFriendlyErrorMessage } from '../../lib/firestoreErrors';
import { CitySelect } from '../CitySelect';

interface OrderFormModalProps {
  open: boolean;
  editingOrder: Order | null;
  products: Product[];
  productCosts: Record<string, number>;
  customers: Customer[];
  couriers: Courier[];
  waybillRanges: WaybillRange[];
  existingWaybills: string[];
  opsSettings: OperationsSettings;
  nextOrderNumber: number;
  isAdmin: boolean;
  onClose: () => void;
  onRangesChanged: () => Promise<void>;
  onOpenScanner: (onScanned: (val: string) => void) => void;
  onNotify: (text: string, tone: 'success' | 'error' | 'info') => void;
}

export function OrderFormModal({
  open,
  editingOrder,
  products,
  productCosts,
  customers,
  couriers,
  waybillRanges,
  existingWaybills,
  opsSettings,
  nextOrderNumber,
  isAdmin,
  onClose,
  onRangesChanged,
  onOpenScanner,
  onNotify,
}: OrderFormModalProps) {
  const [orderNumber, setOrderNumber] = useState('');
  const [waybillId, setWaybillId] = useState('');
  const [selectedRangeId, setSelectedRangeId] = useState('');
  const [receiverName, setReceiverName] = useState('');
  const [receiverPhone, setReceiverPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [district, setDistrict] = useState('Colombo');
  const [city, setCity] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [notes, setNotes] = useState('');
  const [courier, setCourier] = useState('');
  const [courierCharge, setCourierCharge] = useState(0);
  const [extraCharge, setExtraCharge] = useState(0);
  const [status, setStatus] = useState<OrderStatus>('pending');
  const [deductStockNow, setDeductStockNow] = useState(true);
  const [items, setItems] = useState<OrderLineItem[]>([]);

  // Item builder state
  const [selectedProductId, setSelectedProductId] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemColor, setItemColor] = useState('');
  const [itemQty, setItemQty] = useState(1);
  const [itemPrice, setItemPrice] = useState(0);
  const [itemCost, setItemCost] = useState(0);

  // WhatsApp paste parser
  const [showParser, setShowParser] = useState(false);
  const [waRaw, setWaRaw] = useState('');
  const [saving, setSaving] = useState(false);

  // Quick inline waybill range setup (when no ranges exist or user clicks + Range)
  const [showQuickRange, setShowQuickRange] = useState(false);
  const [quickLabel, setQuickLabel] = useState('Main Courier Book');
  const [quickStart, setQuickStart] = useState('');
  const [quickEnd, setQuickEnd] = useState('');
  const [savingRange, setSavingRange] = useState(false);
  const initializedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      initializedKeyRef.current = null;
      return;
    }
    const sessionKey = editingOrder ? `edit:${editingOrder.id}` : 'new';
    if (initializedKeyRef.current === sessionKey) return;
    initializedKeyRef.current = sessionKey;

    setShowParser(false);
    setWaRaw('');
    setSelectedRangeId(waybillRanges[0]?.id || '');

    if (editingOrder) {
      setOrderNumber(editingOrder.orderNumber);
      setWaybillId(editingOrder.waybillId || '');
      setReceiverName(editingOrder.receiverName);
      setReceiverPhone(editingOrder.receiverPhone);
      setDeliveryAddress(editingOrder.deliveryAddress);
      setDistrict(editingOrder.district || 'Colombo');
      setCity(editingOrder.city || '');
      setPostalCode(editingOrder.postalCode || '');
      setNotes(editingOrder.notes || '');
      setCourier(editingOrder.courier || '');
      setCourierCharge(editingOrder.courierCharge || 0);
      setExtraCharge(editingOrder.extraCharge || 0);
      setStatus(editingOrder.status);
      setItems(editingOrder.items.map((i) => ({ ...i })));
      setDeductStockNow(editingOrder.stockDeducted);
    } else {
      const prefix = opsSettings.orderPrefix || 'MS-';
      setOrderNumber(`${prefix}${nextOrderNumber}`);
      setReceiverName('');
      setReceiverPhone('');
      setDeliveryAddress('');
      setDistrict('Colombo');
      setCity('');
      setPostalCode('');
      setNotes('');
      setCourier(opsSettings.defaultCourier || couriers[0]?.name || '');
      setCourierCharge(opsSettings.defaultCourierCharge ?? 350);
      setExtraCharge(isAdmin ? opsSettings.defaultExtraCharge ?? 0 : 0);
      setStatus('pending');
      setItems([]);
      setDeductStockNow(true);

      const nextAvailable = computeNextAvailableWaybill(waybillRanges, existingWaybills);
      if (nextAvailable) {
        setSelectedRangeId(nextAvailable.rangeId);
        setWaybillId(nextAvailable.waybill);
      } else {
        setWaybillId('');
      }
      setShowQuickRange(false);
    }
    setSelectedProductId('');
    setItemName('');
    setItemColor('');
    setItemQty(1);
    setItemPrice(0);
    setItemCost(0);
  }, [
    open,
    editingOrder,
    opsSettings,
    nextOrderNumber,
    waybillRanges,
    existingWaybills,
    couriers,
    isAdmin,
  ]);

  // If a range is added while New Order modal is open, fill waybill if still empty
  useEffect(() => {
    if (!open || editingOrder || waybillId.trim() || waybillRanges.length === 0) return;
    const nextAvailable = computeNextAvailableWaybill(waybillRanges, existingWaybills);
    if (nextAvailable) {
      setSelectedRangeId(nextAvailable.rangeId);
      setWaybillId(nextAvailable.waybill);
    }
  }, [open, editingOrder, waybillId, waybillRanges, existingWaybills]);

  if (!open) return null;

  const subtotal = items.reduce((sum, i) => sum + i.unitPrice * i.qty, 0);
  const totalCost = items.reduce((sum, i) => sum + i.unitCost * i.qty, 0);
  const codAmount = subtotal + Number(courierCharge || 0) + (isAdmin ? Number(extraCharge || 0) : 0);
  const estimatedProfit = subtotal - totalCost;
  const selectedProduct = products.find((x) => x.id === selectedProductId) || null;
  const selectedProductColors = selectedProduct ? getProductColorOptions(selectedProduct) : [];
  const selectedColorOption =
    selectedProductColors.find(
      (opt) => opt.color.toLowerCase() === itemColor.trim().toLowerCase()
    ) || null;

  function handleSelectProduct(productId: string) {
    setSelectedProductId(productId);
    const p = products.find((x) => x.id === productId);
    if (p) {
      const colorOpts = getProductColorOptions(p);
      const firstInStock = colorOpts.find((c) => c.stock === undefined || c.stock > 0);
      setItemName(p.name);
      setItemColor(firstInStock?.color || colorOpts[0]?.color || '');
      setItemPrice(getEffectivePrice(p));
      setItemCost(isAdmin ? productCosts[p.id] || 0 : 0);
    } else {
      setItemName('');
      setItemColor('');
      setItemPrice(0);
      setItemCost(0);
    }
  }

  function handlePhoneLookup(phoneValue: string) {
    setReceiverPhone(phoneValue);
    const match = customers.find(
      (c) => c.phone.replace(/\D/g, '').slice(-9) === phoneValue.replace(/\D/g, '').slice(-9)
    );
    if (match && !editingOrder) {
      if (!receiverName) setReceiverName(match.name);
      if (!deliveryAddress) setDeliveryAddress(match.address);
      if (match.district) setDistrict(match.district);
      if (!city) setCity(match.city);
      if (!postalCode) setPostalCode(match.postalCode);
    }
  }

  function handleAddLineItem() {
    if (!itemName.trim()) {
      onNotify('Enter or select an item name.', 'error');
      return;
    }
    if (itemPrice < 0) {
      onNotify('Price cannot be negative.', 'error');
      return;
    }
    const finalName = formatItemNameWithColor(itemName, itemColor);
    setItems((prev) => [
      ...prev,
      {
        productId: selectedProductId,
        name: finalName,
        qty: Math.max(1, Math.min(999, Math.floor(Number(itemQty) || 1))),
        unitPrice: Number(itemPrice) || 0,
        unitCost: isAdmin ? Number(itemCost) || 0 : 0,
      },
    ]);
    setSelectedProductId('');
    setItemName('');
    setItemColor('');
    setItemQty(1);
    setItemPrice(0);
    setItemCost(0);
  }

  function handleGenerateNextWaybill(rangeId?: string) {
    if (waybillRanges.length === 0) {
      setShowQuickRange(true);
      onNotify('Add your courier waybill range below to auto-fill waybills.', 'info');
      return;
    }
    const target = waybillRanges.find((r) => r.id === (rangeId ?? selectedRangeId));
    if (target) {
      const next = computeNextWaybillFromOrders(target.startCode, target.endCode, existingWaybills);
      if (next) {
        setWaybillId(next);
        onNotify(`Assigned waybill ${next}`, 'info');
        return;
      }
    }
    const fallback = computeNextAvailableWaybill(waybillRanges, existingWaybills);
    if (!fallback) {
      setShowQuickRange(true);
      onNotify('All waybill ranges are exhausted. Add a new range.', 'error');
      return;
    }
    setSelectedRangeId(fallback.rangeId);
    setWaybillId(fallback.waybill);
    onNotify(`Assigned waybill ${fallback.waybill}`, 'info');
  }

  async function handleSaveQuickRange() {
    if (!quickStart.trim() || !quickEnd.trim()) {
      onNotify('Enter both Start and End waybill numbers.', 'error');
      return;
    }
    const preview = computeNextWaybillFromOrders(quickStart, quickEnd, existingWaybills);
    if (!preview) {
      onNotify('Start and End codes must share the same prefix and end with numbers.', 'error');
      return;
    }
    setSavingRange(true);
    try {
      await addWaybillRange(quickLabel.trim() || 'Waybill Book', quickStart.trim(), quickEnd.trim());
      await onRangesChanged();
      setWaybillId(preview);
      setShowQuickRange(false);
      setQuickStart('');
      setQuickEnd('');
      onNotify(`Range saved! Auto-assigned waybill ${preview}.`, 'success');
    } catch (error) {
      onNotify(extractFriendlyErrorMessage(error), 'error');
    } finally {
      setSavingRange(false);
    }
  }

  function handleParseWhatsApp() {
    if (!waRaw.trim()) return;
    const parsed = parseWhatsAppOrder(waRaw);
    let filled = 0;
    if (parsed.receiverName) {
      setReceiverName(parsed.receiverName);
      filled++;
    }
    if (parsed.receiverPhone) {
      setReceiverPhone(parsed.receiverPhone);
      filled++;
    }
    if (parsed.deliveryAddress) {
      setDeliveryAddress(parsed.deliveryAddress);
      filled++;
    }
    if (parsed.district) {
      setDistrict(parsed.district);
      filled++;
    }
    if (parsed.city) {
      setCity(parsed.city);
      filled++;
    }
    if (parsed.description) {
      setItemName(parsed.description);
      setItemQty(parsed.qty);
      filled++;
    }
    setShowParser(false);
    setWaRaw('');
    onNotify(
      filled > 0 ? `Auto-filled ${filled} field(s) from WhatsApp message.` : 'No structured fields detected.',
      filled > 0 ? 'success' : 'info'
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (receiverName.trim().length < 2 || receiverPhone.trim().length < 9) {
      onNotify('Receiver name and valid phone are required.', 'error');
      return;
    }
    if (deliveryAddress.trim().length < 4) {
      onNotify('Delivery address is required.', 'error');
      return;
    }

    let finalItems = items;
    if (finalItems.length === 0 && itemName.trim()) {
      finalItems = [
        {
          productId: selectedProductId,
          name: formatItemNameWithColor(itemName, itemColor),
          qty: Math.max(1, Math.min(999, Math.floor(Number(itemQty) || 1))),
          unitPrice: Number(itemPrice) || 0,
          unitCost: isAdmin ? Number(itemCost) || 0 : 0,
        },
      ];
    }

    if (finalItems.length === 0) {
      onNotify('Add at least one item to the order.', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        orderNumber: orderNumber.trim(),
        waybillId: waybillId.trim(),
        receiverName: receiverName.trim(),
        receiverPhone: receiverPhone.trim(),
        deliveryAddress: deliveryAddress.trim(),
        district,
        city: city.trim(),
        postalCode: postalCode.trim(),
        notes: notes.trim(),
        items: finalItems,
        courier: courier.trim(),
        courierCharge: Number(courierCharge) || 0,
        extraCharge: isAdmin ? Number(extraCharge) || 0 : 0,
        status,
        deductStockNow,
      };

      if (editingOrder) {
        await updateAdminOrder(editingOrder, payload, isAdmin);
        onNotify(`Order ${editingOrder.orderNumber} updated.`, 'success');
      } else {
        const res = await createAdminOrder(payload, opsSettings.orderPrefix || 'MS-', isAdmin);
        onNotify(`Order ${res.orderNumber} saved.`, 'success');
      }
      onClose();
    } catch (error) {
      onNotify(extractFriendlyErrorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[120] bg-neutral-950/55 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-3xl bg-white rounded-t-2xl sm:rounded-2xl border border-neutral-200 max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-neutral-200 shrink-0">
          <h2 className="font-display text-xl sm:text-2xl text-neutral-900">
            {editingOrder ? `Edit Order · ${editingOrder.orderNumber}` : 'New Order'}
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowParser((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-neutral-300 rounded-lg hover:bg-neutral-50 cursor-pointer whitespace-nowrap"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Paste WhatsApp</span>
              <span className="sm:hidden">Paste</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close order form"
              className="p-1.5 rounded-lg hover:bg-neutral-100 text-neutral-600 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSave} className="overflow-y-auto p-4 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-6">
          {showParser && (
            <div className="p-4 bg-[#f2efea] rounded-xl space-y-3 border border-neutral-200">
              <p className="text-xs font-medium text-neutral-700">
                Paste a WhatsApp order message to auto-fill customer fields
              </p>
              <textarea
                rows={4}
                value={waRaw}
                onChange={(e) => setWaRaw(e.target.value)}
                placeholder={'Name: Nimal Perera\nPhone: 0771234567\nAddress: No 12, Galle Road\nDistrict: Colombo\nItem: Noir Structured Tote'}
                className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:border-neutral-900"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowParser(false)}
                  className="px-3 py-1.5 text-xs font-medium text-neutral-600 hover:text-neutral-900 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleParseWhatsApp}
                  className="px-4 py-1.5 text-xs font-medium bg-neutral-900 text-white rounded-lg hover:bg-neutral-800 cursor-pointer"
                >
                  Parse Message
                </button>
              </div>
            </div>
          )}

          {/* Reference & Waybill */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">
                Order Number
              </label>
              <input
                type="text"
                value={orderNumber}
                disabled={Boolean(editingOrder)}
                onChange={(e) => setOrderNumber(e.target.value)}
                className="w-full px-3 py-2.5 text-sm font-mono border border-neutral-300 rounded-lg bg-neutral-50 focus:outline-none focus:border-neutral-900 disabled:text-neutral-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-medium text-neutral-600 flex items-center gap-1.5">
                  <span>Waybill ID</span>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
                    AUTO
                  </span>
                </label>
                {waybillRanges.length > 0 && (() => {
                  const activeRange = waybillRanges.find((r) => r.id === selectedRangeId) || waybillRanges[0];
                  const stats = computeRangeStats(activeRange.startCode, activeRange.endCode, existingWaybills);
                  return (
                    <span className="text-[11px] text-neutral-500 tabular-nums">
                      {stats.remaining} left in range
                    </span>
                  );
                })()}
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={waybillId}
                  onChange={(e) => setWaybillId(e.target.value)}
                  placeholder="Auto / Scan / Type"
                  className="flex-1 min-w-0 px-3 py-2.5 text-sm font-mono border border-neutral-300 rounded-lg focus:outline-none focus:border-neutral-900"
                />
                <button
                  type="button"
                  onClick={() => onOpenScanner((val) => setWaybillId(val))}
                  title="Scan barcode"
                  className="px-2.5 border border-neutral-300 rounded-lg hover:bg-neutral-50 cursor-pointer text-neutral-700"
                >
                  <Camera className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleGenerateNextWaybill()}
                  title="Auto next waybill"
                  className="inline-flex items-center gap-1 px-3 bg-neutral-900 text-white text-xs font-medium rounded-lg hover:bg-neutral-800 cursor-pointer whitespace-nowrap"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>Next</span>
                </button>
              </div>
              {waybillRanges.length > 0 && (
                <div className="flex items-center gap-2 mt-1.5">
                  <select
                    value={selectedRangeId}
                    onChange={(e) => {
                      setSelectedRangeId(e.target.value);
                      handleGenerateNextWaybill(e.target.value);
                    }}
                    className="flex-1 px-2.5 py-1.5 text-xs border border-neutral-200 rounded-lg bg-white"
                  >
                    {waybillRanges.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label} ({r.startCode} – {r.endCode})
                      </option>
                    ))}
                  </select>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setShowQuickRange((v) => !v)}
                      className="text-[11px] font-medium text-neutral-600 hover:text-neutral-900 underline underline-offset-2 whitespace-nowrap cursor-pointer"
                    >
                      + Range
                    </button>
                  )}
                </div>
              )}
              {(showQuickRange || (waybillRanges.length === 0 && !editingOrder && isAdmin)) && (
                <div className="mt-2 p-3 rounded-lg bg-amber-50 border border-amber-200 space-y-2">
                  <p className="text-[11px] font-medium text-amber-950">
                    Quick Waybill Range Setup (auto-fills every order)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={quickLabel}
                      onChange={(e) => setQuickLabel(e.target.value)}
                      placeholder="Label (e.g. PromptX)"
                      className="px-2.5 py-1.5 text-xs bg-white border border-amber-300 rounded-md"
                    />
                    <input
                      type="text"
                      value={quickStart}
                      onChange={(e) => setQuickStart(e.target.value)}
                      placeholder="Start (e.g. PX10001)"
                      className="px-2.5 py-1.5 text-xs font-mono bg-white border border-amber-300 rounded-md"
                    />
                    <input
                      type="text"
                      value={quickEnd}
                      onChange={(e) => setQuickEnd(e.target.value)}
                      placeholder="End (e.g. PX10500)"
                      className="px-2.5 py-1.5 text-xs font-mono bg-white border border-amber-300 rounded-md"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    {waybillRanges.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowQuickRange(false)}
                        className="text-[11px] text-amber-900 hover:underline cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={savingRange}
                      onClick={handleSaveQuickRange}
                      className="px-3 py-1.5 bg-neutral-900 text-white text-[11px] font-medium rounded-md hover:bg-neutral-800 disabled:opacity-60 cursor-pointer"
                    >
                      {savingRange ? 'Saving...' : 'Save Range & Auto-Fill'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Customer Info */}
          <div className="border-t border-neutral-200 pt-5 space-y-4">
            <h3 className="text-sm font-semibold text-neutral-900">Receiver Details</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">
                  Phone Number *
                </label>
                <input
                  type="tel"
                  list="ms-customer-phones"
                  required
                  value={receiverPhone}
                  onChange={(e) => handlePhoneLookup(e.target.value)}
                  placeholder="07XXXXXXXX"
                  className="w-full px-3 py-2.5 text-sm tabular-nums border border-neutral-300 rounded-lg focus:outline-none focus:border-neutral-900"
                />
                <datalist id="ms-customer-phones">
                  {customers.map((c) => (
                    <option key={c.id} value={c.phone}>
                      {c.name}
                    </option>
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">
                  Receiver Name *
                </label>
                <input
                  type="text"
                  required
                  value={receiverName}
                  onChange={(e) => setReceiverName(e.target.value)}
                  placeholder="Full name"
                  className="w-full px-3 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:border-neutral-900"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">
                Delivery Address *
              </label>
              <textarea
                rows={2}
                required
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                placeholder="No, Street, Town"
                className="w-full px-3 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:border-neutral-900 resize-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">District</label>
                <select
                  value={district}
                  onChange={(e) => {
                    setDistrict(e.target.value);
                    setCity('');
                  }}
                  className="w-full px-3 py-2.5 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:border-neutral-900"
                >
                  {SRI_LANKA_DISTRICTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">City</label>
                <CitySelect
                  district={district}
                  value={city}
                  onChange={setCity}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">Postal Code</label>
                <input
                  type="text"
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3 py-2.5 text-sm tabular-nums border border-neutral-300 rounded-lg focus:outline-none focus:border-neutral-900"
                />
              </div>
            </div>
          </div>

          {/* Multi-Item Builder */}
          <div className="border-t border-neutral-200 pt-5 space-y-4">
            <h3 className="text-sm font-semibold text-neutral-900">
              Items ({items.length})
            </h3>

            <div className="bg-[#f8fafc] p-3.5 rounded-xl border border-neutral-200 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-12 gap-2.5 items-end">
                <div className="col-span-2 sm:col-span-5">
                  <label className="block text-xs font-medium text-neutral-600 mb-1">
                    Pick from Catalog
                  </label>
                  <select
                    value={selectedProductId}
                    onChange={(e) => handleSelectProduct(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm bg-white border border-neutral-300 rounded-lg"
                  >
                    <option value="">Custom item...</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.stock} left · {formatRs(getEffectivePrice(p))})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2 sm:col-span-4">
                  <label className="block text-xs font-medium text-neutral-600 mb-1">
                    Item Name
                  </label>
                  <input
                    type="text"
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                    placeholder="Bag name"
                    className="w-full px-2.5 py-2 text-sm bg-white border border-neutral-300 rounded-lg"
                  />
                </div>
                <div className="col-span-1 sm:col-span-1">
                  <label className="block text-xs font-medium text-neutral-600 mb-1">Qty</label>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={itemQty}
                    onChange={(e) => setItemQty(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-2 py-2 text-sm tabular-nums bg-white border border-neutral-300 rounded-lg"
                  />
                </div>
                <div className="col-span-1 sm:col-span-2">
                  <label className="block text-xs font-medium text-neutral-600 mb-1">Price</label>
                  <input
                    type="number"
                    min={0}
                    value={itemPrice}
                    onChange={(e) => setItemPrice(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-2 text-sm tabular-nums bg-white border border-neutral-300 rounded-lg"
                  />
                </div>
              </div>

              {/* Color Selection (Catalog Swatches or Custom Color) */}
              {selectedProductColors.length > 0 ? (
                <div className="p-3 bg-white border border-neutral-200 rounded-lg space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-neutral-800">
                      Select Color
                      {itemColor ? (
                        <span className="font-normal text-neutral-500"> · {itemColor}</span>
                      ) : null}
                    </span>
                    {selectedColorOption && selectedColorOption.stock !== undefined && (
                      <span
                        className={`text-[11px] font-medium tabular-nums ${
                          selectedColorOption.stock === 0
                            ? 'text-rose-600'
                            : itemQty > selectedColorOption.stock
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {selectedColorOption.stock === 0
                          ? 'Out of stock'
                          : `${selectedColorOption.stock} left`}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    {selectedColorOption?.image && safeUrl(selectedColorOption.image) && (
                      <img
                        src={safeUrl(selectedColorOption.image)}
                        alt={selectedColorOption.color}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-lg object-cover border border-neutral-200 shrink-0 bg-[#f2efea]"
                      />
                    )}
                    <div className="flex flex-wrap gap-2">
                      {selectedProductColors.map((opt) => {
                        const active = opt.color.toLowerCase() === itemColor.trim().toLowerCase();
                        return (
                          <button
                            key={opt.color}
                            type="button"
                            onClick={() => setItemColor(opt.color)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                              active
                                ? 'bg-neutral-900 text-white border-neutral-900'
                                : 'bg-white text-neutral-800 border-neutral-300 hover:bg-neutral-50'
                            }`}
                          >
                            <span
                              className={`w-3 h-3 rounded-full shrink-0 border ${
                                active ? 'border-white/50' : 'border-black/20'
                              }`}
                              style={{ backgroundColor: getColorSwatchHex(opt.color) }}
                              aria-hidden="true"
                            />
                            <span>{opt.color}</span>
                            {opt.stock !== undefined && (
                              <span
                                className={`text-[10px] tabular-nums ${
                                  active ? 'text-neutral-300' : 'text-neutral-400'
                                }`}
                              >
                                ({opt.stock})
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-neutral-600">
                    Color (optional)
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
                    <input
                      type="text"
                      value={itemColor}
                      onChange={(e) => setItemColor(e.target.value)}
                      placeholder="e.g. Black, White, Pink"
                      className="w-full sm:w-48 px-2.5 py-2 text-sm bg-white border border-neutral-300 rounded-lg"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {['Black', 'White', 'Pink', 'Brown', 'Beige'].map((c) => {
                        const active = itemColor.trim().toLowerCase() === c.toLowerCase();
                        return (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setItemColor(active ? '' : c)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border cursor-pointer ${
                              active
                                ? 'bg-neutral-900 text-white border-neutral-900'
                                : 'bg-white text-neutral-700 border-neutral-300 hover:bg-neutral-50'
                            }`}
                          >
                            <span
                              className={`w-2.5 h-2.5 rounded-full border ${
                                active ? 'border-white/50' : 'border-black/20'
                              }`}
                              style={{ backgroundColor: getColorSwatchHex(c) }}
                              aria-hidden="true"
                            />
                            <span>{c}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                {isAdmin && (
                  <div className="sm:col-span-4">
                    <label className="block text-xs font-medium text-neutral-600 mb-1">
                      Unit Cost (Admin)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={itemCost}
                      onChange={(e) => setItemCost(Number(e.target.value) || 0)}
                      className="w-full px-2.5 py-2 text-sm tabular-nums bg-white border border-neutral-300 rounded-lg"
                    />
                  </div>
                )}
                <div className={isAdmin ? 'sm:col-span-8 flex justify-end' : 'sm:col-span-12 flex justify-end'}>
                  <button
                    type="button"
                    onClick={handleAddLineItem}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-neutral-900 text-white text-xs font-medium rounded-lg hover:bg-neutral-800 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Line Item</span>
                  </button>
                </div>
              </div>
            </div>

            {items.length > 0 && (
              <div className="divide-y divide-neutral-200 border border-neutral-200 rounded-xl overflow-hidden">
                {items.map((item, idx) => {
                  const parsed = extractItemColor(item.name);
                  return (
                    <div
                      key={`${item.productId}-${idx}`}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm bg-white"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-medium text-neutral-900 truncate">{parsed.baseName}</p>
                          {parsed.color && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-neutral-100 border border-neutral-200 text-[11px] font-medium text-neutral-800">
                              <span
                                className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                                style={{ backgroundColor: getColorSwatchHex(parsed.color) }}
                                aria-hidden="true"
                              />
                              <span>{parsed.color}</span>
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-neutral-500 tabular-nums mt-0.5">
                          {item.qty} × {formatRs(item.unitPrice)}
                          {isAdmin && ` · Cost ${formatRs(item.unitCost)}`}
                        </p>
                      </div>
                      <span className="font-semibold text-neutral-900 tabular-nums shrink-0">
                        {formatRs(item.qty * item.unitPrice)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label={`Remove ${item.name}`}
                        className="text-neutral-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Courier, Fees & Totals */}
          <div className="border-t border-neutral-200 pt-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">Courier</label>
                <input
                  type="text"
                  list="ms-courier-list"
                  value={courier}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCourier(val);
                    const matched = couriers.find((c) => c.name === val);
                    if (matched) setCourierCharge(matched.charge);
                  }}
                  placeholder="Courier name"
                  className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
                />
                <datalist id="ms-courier-list">
                  {couriers.map((c) => (
                    <option key={c.id} value={c.name} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">
                  Courier Fee (Rs)
                </label>
                <input
                  type="number"
                  min={0}
                  value={courierCharge}
                  onChange={(e) => setCourierCharge(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 text-sm tabular-nums border border-neutral-300 rounded-lg"
                />
              </div>
              {isAdmin && (
                <div>
                  <label className="block text-xs font-medium text-neutral-600 mb-1">
                    Extra Fee (Admin)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={extraCharge}
                    onChange={(e) => setExtraCharge(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 text-sm tabular-nums border border-neutral-300 rounded-lg"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as OrderStatus)}
                  className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg"
                >
                  <option value="customer_order">New Order</option>
                  <option value="pending">Pending</option>
                  <option value="ready">Ready</option>
                  <option value="dispatched">Dispatched</option>
                  <option value="completed">Completed</option>
                  <option value="returned">Returned</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">Note</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional delivery instructions"
                className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
              />
            </div>

            {!editingOrder && (
              <label className="flex items-center gap-2 text-xs text-neutral-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={deductStockNow}
                  onChange={(e) => setDeductStockNow(e.target.checked)}
                  className="rounded border-neutral-300 accent-neutral-900"
                />
                <span>Automatically deduct stock for linked catalog items</span>
              </label>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-neutral-200 text-sm tabular-nums">
              <div className="flex flex-wrap gap-6">
                <div>
                  <p className="text-xs text-neutral-500">Items Subtotal</p>
                  <p className="font-semibold text-neutral-900">{formatRs(subtotal)}</p>
                </div>
                <div>
                  <p className="text-xs text-neutral-500">Total COD</p>
                  <p className="font-semibold text-neutral-900">{formatRs(codAmount)}</p>
                </div>
                {isAdmin && (
                  <div>
                    <p className="text-xs text-neutral-500">Net Profit</p>
                    <p className="font-semibold text-emerald-700">{formatRs(estimatedProfit)}</p>
                  </div>
                )}
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 text-sm font-medium border border-neutral-300 rounded-lg hover:bg-neutral-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-6 py-2.5 text-sm font-medium bg-neutral-900 text-white rounded-lg hover:bg-neutral-800 disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Saving...' : editingOrder ? 'Update Order' : 'Save Order'}
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
