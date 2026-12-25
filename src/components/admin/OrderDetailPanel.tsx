import { useEffect, useRef, useState } from 'react';
import {
  X,
  MessageCircle,
  MessageSquare,
  Copy,
  CheckCircle2,
  Truck,
  Package,
  Pencil,
  Trash2,
  Camera,
  Wand2,
} from 'lucide-react';
import {
  DEFAULT_OPERATIONS_SETTINGS,
  OperationsSettings,
  ORDER_STATUS_META,
  Order,
  OrderStatus,
  WaybillRange,
} from '../../types';
import {
  buildSmsUrl,
  buildWhatsAppUrl,
  computeNextAvailableWaybill,
  computeNextWaybillFromOrders,
  extractItemColor,
  fillWhatsAppTemplate,
  formatDateTime,
  formatRs,
  getColorSwatchHex,
} from '../../utils/formatters';
import { isValidSmsProxyUrl, sendSmsViaProxy } from '../../lib/smsService';
import { singleOrderToCourierText } from '../../utils/excelExport';
import {
  approveCustomerOrder,
  batchAssignWaybillAndReady,
  deleteOrderPermanently,
  toggleOrderCodReceived,
  transitionOrderStatus,
} from '../../lib/firestoreService';
import { extractFriendlyErrorMessage } from '../../lib/firestoreErrors';

interface OrderDetailPanelProps {
  order: Order | null;
  shopName: string;
  opsSettings: OperationsSettings;
  productCosts: Record<string, number>;
  waybillRanges: WaybillRange[];
  existingWaybills: string[];
  isAdmin: boolean;
  onClose: () => void;
  onEdit: (order: Order) => void;
  onOpenScanner: (cb: (val: string) => void) => void;
  onOpenCouriers: () => void;
  onNotify: (text: string, tone: 'success' | 'error' | 'info') => void;
}

export function OrderDetailPanel({
  order,
  shopName,
  opsSettings,
  productCosts,
  waybillRanges,
  existingWaybills,
  isAdmin,
  onClose,
  onEdit,
  onOpenScanner,
  onOpenCouriers,
  onNotify,
}: OrderDetailPanelProps) {
  const [busy, setBusy] = useState(false);
  const [sendingSms, setSendingSms] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [quickWaybill, setQuickWaybill] = useState('');
  const [quickCourier, setQuickCourier] = useState('');
  const [selectedRangeId, setSelectedRangeId] = useState('');
  const lastOrderIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!order) {
      lastOrderIdRef.current = null;
      return;
    }
    if (lastOrderIdRef.current === order.id) return;
    lastOrderIdRef.current = order.id;
    setConfirmDelete(false);

    if (order.waybillId) {
      setQuickWaybill(order.waybillId);
      setSelectedRangeId(waybillRanges[0]?.id || '');
    } else {
      const nextAvailable = computeNextAvailableWaybill(waybillRanges, existingWaybills);
      setQuickWaybill(nextAvailable?.waybill || '');
      setSelectedRangeId(nextAvailable?.rangeId || waybillRanges[0]?.id || '');
    }
    setQuickCourier(order.courier || opsSettings.defaultCourier || '');
  }, [order, waybillRanges, existingWaybills, opsSettings.defaultCourier]);

  if (!order) return null;

  const isNew = order.status === 'customer_order';
  const needsWaybillPending = order.status === 'pending' && !order.waybillId;

  function handleFillNextWaybill(rangeId?: string) {
    const target = waybillRanges.find((r) => r.id === (rangeId ?? selectedRangeId));
    if (target) {
      const next = computeNextWaybillFromOrders(target.startCode, target.endCode, existingWaybills);
      if (next) {
        setQuickWaybill(next);
        onNotify(`Assigned waybill ${next}.`, 'info');
        return;
      }
    }
    const fallback = computeNextAvailableWaybill(waybillRanges, existingWaybills);
    if (!fallback) {
      onNotify('Add a Waybill Range under Waybill & Couriers to auto-fill.', 'info');
      return;
    }
    setSelectedRangeId(fallback.rangeId);
    setQuickWaybill(fallback.waybill);
    onNotify(`Assigned waybill ${fallback.waybill}.`, 'info');
  }
  const netProfit = order.subtotal - order.totalCost;
  const templateVars = {
    name: order.receiverName,
    order_number: order.orderNumber,
    description: order.description,
    qty: order.totalQty,
    cod: order.codAmount,
    waybill: order.waybillId || '-',
    courier: order.courier || '-',
    shop: shopName,
  };

  async function handleCopy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      onNotify(`${label} copied.`, 'success');
    } catch {
      onNotify('Copy failed.', 'error');
    }
  }

  async function handleApprove() {
    if (!order) return;
    setBusy(true);
    try {
      const assignedWb = quickWaybill.trim();
      await approveCustomerOrder(order, {
        waybillId: assignedWb,
        courier: quickCourier.trim() || opsSettings.defaultCourier || '',
        courierCharge:
          order.courierCharge > 0
            ? order.courierCharge
            : opsSettings.defaultCourierCharge || 0,
        extraCharge: isAdmin ? opsSettings.defaultExtraCharge || 0 : 0,
        costsByProduct: productCosts,
        isAdmin,
      });
      onNotify(
        `Order ${order.orderNumber} approved${assignedWb ? ` · Waybill ${assignedWb}` : ''}.`,
        'success'
      );
      onClose();
    } catch (error) {
      onNotify(extractFriendlyErrorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleApproveAndMarkReady() {
    if (!order) return;
    const wb = quickWaybill.trim();
    if (!wb) {
      onNotify('Enter a waybill number before marking Ready.', 'error');
      return;
    }
    setBusy(true);
    try {
      await batchAssignWaybillAndReady(
        [
          {
            order,
            waybillId: wb,
            courier: quickCourier.trim() || opsSettings.defaultCourier || '',
            courierCharge:
              order.courierCharge > 0
                ? order.courierCharge
                : opsSettings.defaultCourierCharge || 0,
            extraCharge: isAdmin ? opsSettings.defaultExtraCharge || 0 : 0,
          },
        ],
        productCosts,
        isAdmin
      );
      onNotify(`Order ${order.orderNumber} assigned ${wb} & marked Ready!`, 'success');
      onClose();
    } catch (error) {
      onNotify(extractFriendlyErrorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleStatusChange(nextStatus: OrderStatus) {
    if (!order || nextStatus === order.status) return;
    setBusy(true);
    try {
      await transitionOrderStatus(order, nextStatus);
      onNotify(`Status updated to ${ORDER_STATUS_META[nextStatus].label}.`, 'success');
    } catch (error) {
      onNotify(extractFriendlyErrorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleCodToggle(received: boolean) {
    if (!order) return;
    setBusy(true);
    try {
      await toggleOrderCodReceived(order, received);
      onNotify(received ? 'Marked COD as received.' : 'Marked COD as pending.', 'success');
    } catch (error) {
      onNotify(extractFriendlyErrorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!order) return;
    setBusy(true);
    try {
      await deleteOrderPermanently(order);
      setConfirmDelete(false);
      onNotify(`Order ${order.orderNumber} deleted.`, 'info');
      onClose();
    } catch (error) {
      onNotify(extractFriendlyErrorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleSendSms(kind: 'confirm' | 'ready' | 'dispatch' | 'delivered') {
    if (!order) return;
    const rawTpl =
      kind === 'confirm'
        ? opsSettings.smsConfirmTemplate || DEFAULT_OPERATIONS_SETTINGS.smsConfirmTemplate || ''
        : kind === 'ready'
          ? opsSettings.smsReadyTemplate || DEFAULT_OPERATIONS_SETTINGS.smsReadyTemplate || ''
          : kind === 'dispatch'
            ? opsSettings.smsDispatchTemplate || DEFAULT_OPERATIONS_SETTINGS.smsDispatchTemplate || ''
            : opsSettings.smsDeliveredTemplate || DEFAULT_OPERATIONS_SETTINGS.smsDeliveredTemplate || '';
    const message = fillWhatsAppTemplate(rawTpl, templateVars);
    const proxyUrl = (opsSettings.smsProxyUrl || '').trim();
    const senderId = (opsSettings.smsSenderId || 'TextLKDemo').trim() || 'TextLKDemo';

    if (!isValidSmsProxyUrl(proxyUrl) || opsSettings.smsEnabled === false) {
      // Fallback gracefully to the phone's built-in SMS composer
      window.location.href = buildSmsUrl(order.receiverPhone, message);
      onNotify('Opening phone SMS app (configure Text.lk Proxy URL in Settings for instant send).', 'info');
      return;
    }

    setSendingSms(kind);
    try {
      const res = await sendSmsViaProxy({
        proxyUrl,
        senderId,
        messages: [{ orderId: order.id, recipient: order.receiverPhone, message }],
      });
      if (res.sentCount > 0) {
        onNotify(`SMS sent to ${order.receiverName} via ${senderId}.`, 'success');
      } else {
        onNotify(res.results[0]?.error || 'SMS send failed.', 'error');
      }
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'SMS send failed.', 'error');
    } finally {
      setSendingSms(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[120] bg-neutral-950/55 backdrop-blur-sm flex justify-end"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-lg bg-white h-full flex flex-col border-l border-neutral-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="font-mono text-xs text-neutral-500">{order.orderNumber}</p>
            <h2 className="text-lg font-semibold text-neutral-900 truncate">
              {order.receiverName}
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                ORDER_STATUS_META[order.status].colorClass
              }`}
            >
              {ORDER_STATUS_META[order.status].label}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close order details"
              className="p-1.5 rounded-lg hover:bg-neutral-100 text-neutral-600 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {(isNew || needsWaybillPending) && (
            <div className={`p-4 rounded-xl border text-sm space-y-3 ${isNew ? 'bg-amber-50 border-amber-200 text-amber-950' : 'bg-[#faf8f5] border-neutral-200 text-neutral-900'}`}>
              <div className="flex items-center justify-between gap-2">
                <p className="font-medium">
                  {isNew
                    ? 'New storefront order awaiting confirmation.'
                    : 'Assign waybill number & mark parcel Ready.'}
                </p>
                {waybillRanges.length === 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenCouriers();
                    }}
                    className="text-[11px] font-medium underline underline-offset-2 text-amber-900 whitespace-nowrap cursor-pointer"
                  >
                    + Add Range
                  </button>
                )}
              </div>

              <div className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium mb-1">
                      Waybill Number <span className="text-emerald-700 font-semibold">AUTO</span>
                    </label>
                    <div className="flex gap-1">
                      <input
                        type="text"
                        maxLength={60}
                        value={quickWaybill}
                        onChange={(e) => setQuickWaybill(e.target.value)}
                        placeholder={waybillRanges.length > 0 ? 'Auto-filled' : 'Type or scan'}
                        className="flex-1 min-w-0 px-2.5 py-2 text-xs font-mono bg-white border border-neutral-300 rounded-lg focus:outline-none focus:border-neutral-900"
                      />
                      <button
                        type="button"
                        onClick={() => onOpenScanner((val) => setQuickWaybill(val))}
                        title="Scan barcode"
                        className="px-2 bg-white border border-neutral-300 rounded-lg hover:bg-neutral-50 cursor-pointer text-neutral-700"
                      >
                        <Camera className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleFillNextWaybill()}
                        title="Next auto waybill"
                        className="px-2 bg-neutral-900 text-white rounded-lg hover:bg-neutral-800 cursor-pointer"
                      >
                        <Wand2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Courier</label>
                    <input
                      type="text"
                      maxLength={80}
                      value={quickCourier}
                      onChange={(e) => setQuickCourier(e.target.value)}
                      placeholder="e.g. PromptXpress"
                      className="w-full px-3 py-2 text-xs bg-white border border-neutral-300 rounded-lg focus:outline-none focus:border-neutral-900"
                    />
                  </div>
                </div>

                {waybillRanges.length > 1 && (
                  <select
                    value={selectedRangeId}
                    onChange={(e) => {
                      setSelectedRangeId(e.target.value);
                      handleFillNextWaybill(e.target.value);
                    }}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-neutral-300 rounded-lg"
                  >
                    {waybillRanges.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label} ({r.startCode} – {r.endCode})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleApproveAndMarkReady}
                  className="flex-1 py-2.5 px-4 bg-emerald-700 text-white text-xs font-medium rounded-lg hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                >
                  {busy ? 'Processing...' : 'Assign Waybill & Mark Ready'}
                </button>
                {isNew && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleApprove}
                    className="flex-1 py-2.5 px-4 bg-neutral-900 text-white text-xs font-medium rounded-lg hover:bg-neutral-800 disabled:opacity-60 cursor-pointer"
                  >
                    {busy ? 'Approving...' : 'Approve as Pending'}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Receiver */}
          <div className="space-y-2.5 text-sm">
            <div className="flex justify-between items-center gap-4 border-b border-neutral-100 pb-2">
              <span className="text-neutral-500">Phone</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy(order.receiverPhone, 'Phone number')}
                  className="font-mono font-medium text-neutral-900 hover:text-[#9a7420] flex items-center gap-1.5 cursor-pointer"
                >
                  <span>{order.receiverPhone}</span>
                  <Copy className="w-3.5 h-3.5 text-neutral-400" />
                </button>
                <a
                  href={buildWhatsAppUrl(
                    order.receiverPhone,
                    `Hi ${order.receiverName}, regarding your order ${order.orderNumber} - ${shopName}`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`Direct WhatsApp chat with ${order.receiverName}`}
                  aria-label={`Direct WhatsApp chat with ${order.receiverName}`}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-600 text-white text-[11px] font-medium hover:bg-emerald-700 whitespace-nowrap"
                >
                  <MessageCircle className="w-3 h-3" />
                  <span>WhatsApp</span>
                </a>
              </div>
            </div>
            <div className="flex justify-between gap-4 border-b border-neutral-100 pb-2">
              <span className="text-neutral-500 shrink-0">Address</span>
              <span className="text-right text-neutral-900">{order.deliveryAddress}</span>
            </div>
            <div className="flex justify-between gap-4 border-b border-neutral-100 pb-2">
              <span className="text-neutral-500">District / City</span>
              <span className="text-neutral-900">
                {order.district || '-'}
                {order.city ? ` / ${order.city}` : ''}
                {order.postalCode ? ` (${order.postalCode})` : ''}
              </span>
            </div>
            <div className="flex justify-between gap-4 border-b border-neutral-100 pb-2">
              <span className="text-neutral-500">Courier</span>
              <span className="text-neutral-900">{order.courier || 'Unassigned'}</span>
            </div>
            <div className="flex justify-between gap-4 border-b border-neutral-100 pb-2">
              <span className="text-neutral-500">Waybill ID</span>
              <span className="font-mono text-neutral-900">{order.waybillId || '-'}</span>
            </div>
            {order.notes && (
              <div className="flex justify-between gap-4 border-b border-neutral-100 pb-2">
                <span className="text-neutral-500 shrink-0">Note</span>
                <span className="text-right text-amber-800">{order.notes}</span>
              </div>
            )}
            <div className="flex justify-between gap-4">
              <span className="text-neutral-500">Placed</span>
              <span className="text-neutral-700 text-xs">{formatDateTime(order.createdAt)}</span>
            </div>
          </div>

          {/* Items */}
          <div>
            <h3 className="text-xs font-semibold text-neutral-500 mb-2">
              Order Items ({order.totalQty})
            </h3>
            <div className="border border-neutral-200 rounded-xl divide-y divide-neutral-200">
              {order.items.map((item, idx) => {
                const parsed = extractItemColor(item.name);
                return (
                  <div
                    key={`${item.productId}-${idx}`}
                    className="flex justify-between items-center gap-3 px-4 py-2.5 text-sm"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium text-neutral-900">{parsed.baseName}</p>
                        {parsed.color && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-neutral-100 border border-neutral-200 text-[11px] font-medium text-neutral-800 shrink-0">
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
                        {isAdmin && ` · Unit cost ${formatRs(item.unitCost)}`}
                      </p>
                    </div>
                    <span className="font-medium tabular-nums shrink-0">
                      {formatRs(item.qty * item.unitPrice)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Financials */}
          <div className="bg-[#f8fafc] border border-neutral-200 rounded-xl p-4 space-y-2 text-sm tabular-nums">
            <div className="flex justify-between text-neutral-600">
              <span>Actual Value (Subtotal)</span>
              <span>{formatRs(order.subtotal)}</span>
            </div>
            <div className="flex justify-between text-neutral-600">
              <span>Courier Charge</span>
              <span>{formatRs(order.courierCharge)}</span>
            </div>
            {isAdmin && order.extraCharge > 0 && (
              <div className="flex justify-between text-neutral-600">
                <span>Extra Charge</span>
                <span>{formatRs(order.extraCharge)}</span>
              </div>
            )}
            <div className="flex justify-between font-semibold text-neutral-900 pt-2 border-t border-neutral-200">
              <span>Total COD</span>
              <span>{formatRs(order.codAmount)}</span>
            </div>
            {isAdmin && (
              <div className="flex justify-between text-emerald-700 font-medium pt-1">
                <span>Estimated Net Profit</span>
                <span>{formatRs(netProfit)}</span>
              </div>
            )}
          </div>

          {/* Quick Courier Copy */}
          <button
            type="button"
            onClick={() => handleCopy(singleOrderToCourierText(order), 'Courier details')}
            className="w-full py-2.5 px-4 border border-neutral-300 text-neutral-800 text-xs font-medium rounded-lg hover:bg-neutral-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copy Formatted Details for Courier App</span>
          </button>

          {/* Status Workflow */}
          <div className="space-y-3 border-t border-neutral-200 pt-5">
            <h3 className="text-xs font-semibold text-neutral-500">Workflow Actions</h3>
            <div className="flex flex-wrap gap-2">
              {order.status === 'pending' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleStatusChange('ready')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 text-white text-xs font-medium rounded-lg hover:bg-emerald-800 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Mark Ready</span>
                </button>
              )}
              {order.status === 'ready' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleStatusChange('dispatched')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-sky-700 text-white text-xs font-medium rounded-lg hover:bg-sky-800 cursor-pointer"
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>Mark Dispatched</span>
                </button>
              )}
              {order.status === 'dispatched' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleStatusChange('completed')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-neutral-900 text-white text-xs font-medium rounded-lg hover:bg-neutral-800 cursor-pointer"
                >
                  <Package className="w-3.5 h-3.5" />
                  <span>Mark Completed</span>
                </button>
              )}
              {order.status === 'completed' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleCodToggle(!order.codReceived)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg cursor-pointer ${
                    order.codReceived
                      ? 'border border-neutral-300 text-neutral-700 hover:bg-neutral-50'
                      : 'bg-emerald-700 text-white hover:bg-emerald-800'
                  }`}
                >
                  <span>{order.codReceived ? 'COD Received (Undo)' : 'Mark COD Received'}</span>
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs text-neutral-500 mb-1">Change Status</label>
              <select
                disabled={busy}
                value={order.status}
                onChange={(e) => handleStatusChange(e.target.value as OrderStatus)}
                className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg"
              >
                <option value="customer_order">New Order</option>
                <option value="pending">Pending</option>
                <option value="ready">Ready</option>
                <option value="dispatched">Dispatched</option>
                <option value="completed">Completed</option>
                <option value="returned">Returned (restores stock)</option>
                <option value="cancelled">Cancelled (restores stock)</option>
              </select>
            </div>
          </div>

          {/* WhatsApp Messages */}
          <div className="space-y-2 border-t border-neutral-200 pt-5">
            <h3 className="text-xs font-semibold text-neutral-500 mb-2">WhatsApp Updates</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <a
                href={buildWhatsAppUrl(
                  order.receiverPhone,
                  fillWhatsAppTemplate(opsSettings.confirmTemplate, templateVars)
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="py-2 px-2 border border-neutral-300 rounded-lg text-xs font-medium text-neutral-800 hover:bg-neutral-50 flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Confirm</span>
              </a>
              <a
                href={buildWhatsAppUrl(
                  order.receiverPhone,
                  fillWhatsAppTemplate(
                    'Hi {name}, your order {order_number} ({description}) is packed & ready for courier pickup via {courier}. Tracking / Waybill: {waybill}. Total COD: Rs {cod}. - {shop}',
                    templateVars
                  )
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="py-2 px-2 border border-emerald-300 bg-emerald-50 rounded-lg text-xs font-medium text-emerald-900 hover:bg-emerald-100 flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span>Ready / WB</span>
              </a>
              <a
                href={buildWhatsAppUrl(
                  order.receiverPhone,
                  fillWhatsAppTemplate(opsSettings.dispatchTemplate, templateVars)
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="py-2 px-2 border border-neutral-300 rounded-lg text-xs font-medium text-neutral-800 hover:bg-neutral-50 flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Dispatched</span>
              </a>
              <a
                href={buildWhatsAppUrl(
                  order.receiverPhone,
                  fillWhatsAppTemplate(opsSettings.deliveredTemplate, templateVars)
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="py-2 px-2 border border-neutral-300 rounded-lg text-xs font-medium text-neutral-800 hover:bg-neutral-50 flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Delivered</span>
              </a>
            </div>
          </div>

          {/* SMS Messages (Text.lk / Phone fallback) */}
          <div className="space-y-2 border-t border-neutral-200 pt-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-neutral-500">SMS Updates</h3>
              <span className="text-[10px] text-neutral-400">
                {isValidSmsProxyUrl(opsSettings.smsProxyUrl || '') && opsSettings.smsEnabled !== false
                  ? `Text.lk · ${opsSettings.smsSenderId || 'TextLKDemo'}`
                  : 'Phone SMS'}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  ['confirm', 'Confirm'],
                  ['ready', 'Ready / WB'],
                  ['dispatch', 'Dispatched'],
                  ['delivered', 'Delivered'],
                ] as const
              ).map(([kind, label]) => (
                <button
                  key={kind}
                  type="button"
                  disabled={sendingSms !== null}
                  onClick={() => handleSendSms(kind)}
                  className={`py-2 px-2 border rounded-lg text-xs font-medium flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                    kind === 'ready'
                      ? 'border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100'
                      : 'border-neutral-300 text-neutral-800 hover:bg-neutral-50'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                  <span>{sendingSms === kind ? '...' : label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-neutral-200 flex items-center justify-between gap-3 bg-[#faf9f7]">
          <button
            type="button"
            onClick={() => onEdit(order)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium border border-neutral-300 bg-white rounded-lg hover:bg-neutral-50 cursor-pointer"
          >
            <Pencil className="w-4 h-4" />
            <span>Edit Order</span>
          </button>
          {isAdmin &&
            (confirmDelete ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDelete}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-rose-700 rounded-lg hover:bg-rose-800 disabled:opacity-60 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{busy ? 'Deleting...' : 'Confirm Delete'}</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmDelete(false)}
                  className="px-3 py-2 text-xs font-medium border border-neutral-300 bg-white text-neutral-700 rounded-lg hover:bg-neutral-50 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-rose-700 border border-rose-200 bg-rose-50 rounded-lg hover:bg-rose-100 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete</span>
              </button>
            ))}
        </div>
      </div>
    </div>
  );
}
