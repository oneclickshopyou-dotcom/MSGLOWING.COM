import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Camera, Wand2, CheckCircle2, Save } from 'lucide-react';
import {
  Courier,
  OperationsSettings,
  Order,
  ORDER_STATUS_META,
  WaybillRange,
} from '../../types';
import {
  computeNextAvailableWaybill,
  computeRangeStats,
  computeSequentialWaybills,
  formatRs,
  incrementWaybillCode,
} from '../../utils/formatters';
import {
  addWaybillRange,
  batchAssignWaybillAndReady,
} from '../../lib/firestoreService';
import { extractFriendlyErrorMessage } from '../../lib/firestoreErrors';

interface BatchWaybillModalProps {
  open: boolean;
  orders: Order[];
  couriers: Courier[];
  waybillRanges: WaybillRange[];
  existingWaybills: string[];
  opsSettings: OperationsSettings;
  productCosts: Record<string, number>;
  isAdmin: boolean;
  onClose: () => void;
  onSuccess: () => void;
  onRangesChanged: () => Promise<void>;
  onOpenScanner: (cb: (val: string) => void) => void;
  onNotify: (text: string, tone: 'success' | 'error' | 'info') => void;
}

export function BatchWaybillModal({
  open,
  orders,
  couriers,
  waybillRanges,
  existingWaybills,
  opsSettings,
  productCosts,
  isAdmin,
  onClose,
  onSuccess,
  onRangesChanged,
  onOpenScanner,
  onNotify,
}: BatchWaybillModalProps) {
  const [courier, setCourier] = useState(opsSettings.defaultCourier || '');
  const [courierCharge, setCourierCharge] = useState(opsSettings.defaultCourierCharge || 0);
  const [extraCharge, setExtraCharge] = useState(isAdmin ? opsSettings.defaultExtraCharge || 0 : 0);
  const [selectedRangeId, setSelectedRangeId] = useState(waybillRanges[0]?.id || '');
  const [customStartCode, setCustomStartCode] = useState('');
  const [waybillMap, setWaybillMap] = useState<Record<string, string>>({});
  const [savingRange, setSavingRange] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const wasOpenRef = useRef(false);

  const rangeOptions = useMemo(() => waybillRanges, [waybillRanges]);

  // Automatically populate sequential waybills immediately when the modal opens
  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    setCourier(opsSettings.defaultCourier || couriers[0]?.name || '');
    setCourierCharge(opsSettings.defaultCourierCharge || couriers[0]?.charge || 0);
    setExtraCharge(isAdmin ? opsSettings.defaultExtraCharge || 0 : 0);

    const initialMap: Record<string, string> = {};
    orders.forEach((o) => {
      initialMap[o.id] = o.waybillId || '';
    });

    const ordersNeedingWb = orders.filter((o) => !initialMap[o.id]?.trim());
    const alreadyUsed = [...existingWaybills, ...Object.values(initialMap).filter(Boolean)];

    if (rangeOptions.length > 0 && ordersNeedingWb.length > 0) {
      const nextAvail = computeNextAvailableWaybill(rangeOptions, alreadyUsed);
      const chosenRange =
        rangeOptions.find((r) => r.id === nextAvail?.rangeId) || rangeOptions[0];
      setSelectedRangeId(chosenRange.id);

      const seq = nextAvail
        ? computeSequentialWaybills(
            nextAvail.waybill,
            ordersNeedingWb.length,
            alreadyUsed,
            chosenRange.endCode
          )
        : [];

      ordersNeedingWb.forEach((order, idx) => {
        if (seq[idx]) {
          initialMap[order.id] = seq[idx];
        }
      });
    } else if (rangeOptions.length > 0) {
      setSelectedRangeId(rangeOptions[0].id);
    } else {
      setSelectedRangeId('');
    }

    setWaybillMap(initialMap);
  }, [open, orders, opsSettings, couriers, rangeOptions, existingWaybills, isAdmin]);

  if (!open || orders.length === 0) return null;

  const activeRange = rangeOptions.find((r) => r.id === selectedRangeId) || rangeOptions[0];
  const activeStats = activeRange
    ? computeRangeStats(activeRange.startCode, activeRange.endCode, existingWaybills)
    : null;

  function fillFromRange(rangeId?: string, overwriteAll = false) {
    const target = rangeOptions.find((r) => r.id === (rangeId ?? selectedRangeId)) || rangeOptions[0];
    if (!target) {
      onNotify('Enter a starting waybill number or add a range first.', 'info');
      return;
    }

    const baseMap: Record<string, string> = {};
    orders.forEach((o) => {
      baseMap[o.id] = overwriteAll ? '' : waybillMap[o.id] || '';
    });

    const missing = orders.filter((o) => !baseMap[o.id]?.trim());
    if (!missing.length) {
      onNotify('All selected orders already have waybill numbers.', 'info');
      return;
    }

    const used = [...existingWaybills, ...Object.values(baseMap).filter(Boolean)];
    const startAvail = computeNextAvailableWaybill([target], used);
    if (!startAvail) {
      onNotify(`Range "${target.label}" has no remaining waybill numbers.`, 'error');
      return;
    }

    const seq = computeSequentialWaybills(
      startAvail.waybill,
      missing.length,
      used,
      target.endCode
    );

    missing.forEach((order, idx) => {
      if (seq[idx]) {
        baseMap[order.id] = seq[idx];
      }
    });

    setWaybillMap(baseMap);
    if (seq.length < missing.length) {
      onNotify(
        `Filled ${seq.length} of ${missing.length} — range "${target.label}" ran out.`,
        'error'
      );
    } else {
      onNotify(`Auto-filled ${seq.length} sequential waybill(s) from ${target.label}.`, 'success');
    }
  }

  function handleFillFromCustomStart() {
    const start = customStartCode.trim();
    if (!start) {
      onNotify('Type a starting waybill number (e.g. PX10001 or 204501).', 'info');
      return;
    }

    const seq = computeSequentialWaybills(start, orders.length, existingWaybills);
    if (!seq.length) {
      onNotify('Starting waybill must end with digits (e.g. PX10001 or 100001).', 'error');
      return;
    }

    const nextMap: Record<string, string> = {};
    orders.forEach((order, idx) => {
      nextMap[order.id] = seq[idx] || '';
    });
    setWaybillMap(nextMap);
    onNotify(`Auto-filled ${seq.length} sequential waybill(s) starting from ${seq[0]}.`, 'success');
  }

  async function handleSaveCustomAsRange() {
    const start = customStartCode.trim();
    const end = incrementWaybillCode(start, 499);
    if (!start || !end) {
      onNotify('Type a valid starting waybill code ending in numbers first.', 'error');
      return;
    }
    setSavingRange(true);
    try {
      await addWaybillRange(courier.trim() || 'Courier Book', start, end);
      await onRangesChanged();
      handleFillFromCustomStart();
      onNotify(`Saved range ${start} – ${end}. Future orders will auto-fill automatically!`, 'success');
    } catch (error) {
      onNotify(extractFriendlyErrorMessage(error), 'error');
    } finally {
      setSavingRange(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const missingCount = orders.filter((o) => !(waybillMap[o.id] || '').trim()).length;
    if (missingCount > 0) {
      onNotify(`Please enter or auto-fill waybill numbers for all ${missingCount} remaining order(s).`, 'error');
      return;
    }

    const uniqueCheck = new Set<string>();
    for (const order of orders) {
      const wb = (waybillMap[order.id] || '').trim().toUpperCase();
      if (uniqueCheck.has(wb)) {
        onNotify(`Duplicate waybill "${wb}" detected. Each order needs a unique waybill.`, 'error');
        return;
      }
      uniqueCheck.add(wb);
    }

    setSubmitting(true);
    try {
      await batchAssignWaybillAndReady(
        orders.map((order) => ({
          order,
          waybillId: (waybillMap[order.id] || '').trim(),
          courier: courier.trim() || order.courier || '',
          courierCharge:
            courierCharge > 0
              ? courierCharge
              : order.courierCharge || opsSettings.defaultCourierCharge || 0,
          extraCharge: isAdmin ? extraCharge : order.extraCharge || 0,
        })),
        productCosts,
        isAdmin
      );
      onNotify(`${orders.length} order(s) assigned waybills and marked Ready.`, 'success');
      onSuccess();
      onClose();
    } catch (error) {
      onNotify(extractFriendlyErrorMessage(error), 'error');
    } finally {
      setSubmitting(false);
    }
  }

  const newOrderCount = orders.filter((o) => o.status === 'customer_order').length;

  return (
    <div
      className="fixed inset-0 z-[135] bg-neutral-950/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="batch-waybill-title"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl bg-white rounded-2xl border border-neutral-200 overflow-hidden max-h-[92vh] flex flex-col shadow-2xl"
      >
        {/* Header */}
        <div className="px-6 py-4 bg-[#141414] text-white flex items-center justify-between gap-4">
          <div>
            <h2 id="batch-waybill-title" className="text-base font-semibold">
              Assign Waybills &amp; Mark Ready ({orders.length})
            </h2>
            <p className="text-xs text-neutral-400 mt-0.5">
              {newOrderCount > 0
                ? `${newOrderCount} new order(s) will deduct stock atomically and move straight to Ready.`
                : 'Waybill numbers and courier fees will sync automatically for courier export.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Defaults & Auto-Fill Toolbar */}
        <div className="px-6 py-4 bg-[#faf8f5] border-b border-neutral-200 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">Courier</label>
              <input
                type="text"
                list="batch-couriers-list"
                value={courier}
                onChange={(e) => {
                  const val = e.target.value;
                  setCourier(val);
                  const matched = couriers.find((c) => c.name.toLowerCase() === val.toLowerCase());
                  if (matched) setCourierCharge(matched.charge);
                }}
                placeholder="e.g. PromptXpress"
                className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg"
              />
              <datalist id="batch-couriers-list">
                {couriers.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">
                Delivery Fee (Rs)
              </label>
              <input
                type="number"
                min={0}
                value={courierCharge}
                onChange={(e) => setCourierCharge(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 text-sm tabular-nums bg-white border border-neutral-300 rounded-lg"
              />
            </div>
            {isAdmin && (
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">
                  Extra Charge (Rs)
                </label>
                <input
                  type="number"
                  min={0}
                  value={extraCharge}
                  onChange={(e) => setExtraCharge(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 text-sm tabular-nums bg-white border border-neutral-300 rounded-lg"
                />
              </div>
            )}
          </div>

          {/* Saved Range Auto-Fill */}
          {rangeOptions.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <select
                value={selectedRangeId}
                onChange={(e) => {
                  setSelectedRangeId(e.target.value);
                  fillFromRange(e.target.value, true);
                }}
                className="px-3 py-1.5 text-xs bg-white border border-neutral-300 rounded-lg"
              >
                {rangeOptions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label} ({r.startCode} – {r.endCode})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => fillFromRange(selectedRangeId, false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-neutral-900 text-white text-xs font-medium rounded-lg hover:bg-neutral-800 cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>Auto-Fill Next Sequential</span>
              </button>
              {activeStats && (
                <span className="text-[11px] text-neutral-500 tabular-nums ml-auto">
                  {activeStats.remaining} remaining in range
                </span>
              )}
            </div>
          )}

          {/* Direct Start-Number Quick Fill (always available!) */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-neutral-200/80">
            <span className="text-[11px] font-medium text-neutral-600">
              {rangeOptions.length === 0 ? 'Quick Auto-Fill (Start #):' : 'Or start from custom #:'}
            </span>
            <input
              type="text"
              value={customStartCode}
              onChange={(e) => setCustomStartCode(e.target.value)}
              placeholder="e.g. PX10001 or 204501"
              className="px-3 py-1.5 text-xs font-mono bg-white border border-neutral-300 rounded-lg w-44 focus:outline-none focus:border-neutral-900"
            />
            <button
              type="button"
              onClick={handleFillFromCustomStart}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-neutral-300 text-neutral-900 text-xs font-medium rounded-lg hover:bg-neutral-100 cursor-pointer"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>Fill All</span>
            </button>
            {isAdmin && rangeOptions.length === 0 && (
              <button
                type="button"
                disabled={savingRange}
                onClick={handleSaveCustomAsRange}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-100 border border-amber-300 text-amber-950 text-xs font-medium rounded-lg hover:bg-amber-200 cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingRange ? 'Saving...' : 'Save as Auto Range'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Order Rows */}
        <div className="flex-1 overflow-y-auto divide-y divide-neutral-100">
          {orders.map((order) => {
            const val = waybillMap[order.id] || '';
            return (
              <div
                key={order.id}
                className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-neutral-900">
                      {order.orderNumber}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                        ORDER_STATUS_META[order.status].colorClass
                      }`}
                    >
                      {ORDER_STATUS_META[order.status].label}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-neutral-900 truncate mt-0.5">
                    {order.receiverName} · {order.receiverPhone}
                  </p>
                  <p className="text-xs text-neutral-500 truncate tabular-nums">
                    {order.description} · Subtotal {formatRs(order.subtotal)}
                  </p>
                </div>

                <div className="flex items-center gap-2 sm:w-64 shrink-0">
                  <input
                    type="text"
                    required
                    maxLength={60}
                    value={val}
                    onChange={(e) =>
                      setWaybillMap((prev) => ({ ...prev, [order.id]: e.target.value }))
                    }
                    placeholder="Waybill number"
                    className="flex-1 px-3 py-2 text-sm font-mono border border-neutral-300 rounded-lg focus:outline-none focus:border-neutral-900"
                  />
                  <button
                    type="button"
                    title="Scan barcode"
                    onClick={() =>
                      onOpenScanner((scanned) =>
                        setWaybillMap((prev) => ({ ...prev, [order.id]: scanned }))
                      )
                    }
                    className="p-2 border border-neutral-300 rounded-lg text-neutral-600 hover:bg-neutral-50 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-neutral-50 border-t border-neutral-200 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium border border-neutral-300 bg-white rounded-lg hover:bg-neutral-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-emerald-700 text-white text-xs font-medium rounded-lg hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>
              {submitting ? 'Updating Orders...' : `Confirm & Mark ${orders.length} Ready`}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
