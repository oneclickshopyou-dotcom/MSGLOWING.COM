import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCheck,
  Copy,
  MessageCircle,
  RotateCcw,
  Search,
} from 'lucide-react';
import {
  OperationsSettings,
  ORDER_STATUS_META,
  Order,
  OrderStatus,
} from '../../types';
import {
  buildWhatsAppUrl,
  fillWhatsAppTemplate,
  formatRs,
} from '../../utils/formatters';

export type WhatsAppMessageMode = 'confirm' | 'ready' | 'dispatch' | 'delivered';

const SENT_STORAGE_KEY = 'ms_glowing_wa_sent_v1';

const READY_WAYBILL_TEMPLATE =
  'Hi {name}, your order {order_number} ({description}) is packed & ready for courier pickup via {courier}. Tracking / Waybill: {waybill}. Total COD: Rs {cod}. - {shop}';

const MODE_META: Record<
  WhatsAppMessageMode,
  { label: string; shortLabel: string; defaultStatus: 'all' | OrderStatus }
> = {
  confirm: {
    label: 'Confirm Order',
    shortLabel: 'Confirm',
    defaultStatus: 'pending',
  },
  ready: {
    label: 'Ready + Waybill',
    shortLabel: 'Ready / WB',
    defaultStatus: 'ready',
  },
  dispatch: {
    label: 'Dispatched + Tracking',
    shortLabel: 'Dispatched',
    defaultStatus: 'ready',
  },
  delivered: {
    label: 'Delivered',
    shortLabel: 'Delivered',
    defaultStatus: 'completed',
  },
};

function loadSentMap(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(SENT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

interface WhatsAppListViewProps {
  orders: Order[];
  opsSettings: OperationsSettings;
  shopName: string;
  onNotify: (text: string, tone: 'success' | 'error' | 'info') => void;
}

export function WhatsAppListView({
  orders,
  opsSettings,
  shopName,
  onNotify,
}: WhatsAppListViewProps) {
  const [mode, setMode] = useState<WhatsAppMessageMode>('ready');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('ready');
  const [searchQuery, setSearchQuery] = useState('');
  const [hideSent, setHideSent] = useState(false);
  const [confirmClearSent, setConfirmClearSent] = useState(false);
  const [sentMap, setSentMap] = useState<Record<string, boolean>>(() => loadSentMap());

  useEffect(() => {
    try {
      localStorage.setItem(SENT_STORAGE_KEY, JSON.stringify(sentMap));
    } catch {
      // Ignore storage quota errors
    }
  }, [sentMap]);

  function handleModeChange(nextMode: WhatsAppMessageMode) {
    setMode(nextMode);
    setStatusFilter(MODE_META[nextMode].defaultStatus);
  }

  function getTemplateForMode(targetMode: WhatsAppMessageMode): string {
    switch (targetMode) {
      case 'confirm':
        return opsSettings.confirmTemplate;
      case 'ready':
        return READY_WAYBILL_TEMPLATE;
      case 'dispatch':
        return opsSettings.dispatchTemplate;
      case 'delivered':
        return opsSettings.deliveredTemplate;
    }
  }

  function buildMessage(order: Order): string {
    return fillWhatsAppTemplate(getTemplateForMode(mode), {
      name: order.receiverName,
      order_number: order.orderNumber,
      description: order.description,
      qty: order.totalQty,
      cod: order.codAmount,
      waybill: order.waybillId || '-',
      courier: order.courier || opsSettings.defaultCourier || '-',
      shop: shopName,
    });
  }

  const baseFiltered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (!q) return true;
      return [
        o.orderNumber,
        o.waybillId,
        o.receiverName,
        o.receiverPhone,
        o.city,
        o.district,
        o.courier,
        o.description,
      ].some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [orders, statusFilter, searchQuery]);

  const sentCountInFiltered = useMemo(
    () => baseFiltered.filter((o) => !!sentMap[`${o.id}:${mode}`]).length,
    [baseFiltered, sentMap, mode]
  );

  const visibleOrders = useMemo(() => {
    if (!hideSent) return baseFiltered;
    return baseFiltered.filter((o) => !sentMap[`${o.id}:${mode}`]);
  }, [baseFiltered, hideSent, sentMap, mode]);

  function markSent(orderId: string, sent: boolean) {
    const key = `${orderId}:${mode}`;
    setSentMap((prev) => {
      const next = { ...prev };
      if (sent) next[key] = true;
      else delete next[key];
      return next;
    });
  }

  function handleClearSentForMode() {
    if (sentCountInFiltered === 0) return;
    setSentMap((prev) => {
      const next = { ...prev };
      const suffix = `:${mode}`;
      Object.keys(next).forEach((k) => {
        if (k.endsWith(suffix)) delete next[k];
      });
      return next;
    });
    setConfirmClearSent(false);
    onNotify('Sent marks cleared.', 'info');
  }

  async function handleCopyTrackingSummary() {
    if (!visibleOrders.length) {
      onNotify('No orders in the current list.', 'error');
      return;
    }
    const header = `${shopName} — ${MODE_META[mode].label} Tracking List (${visibleOrders.length})`;
    const lines = visibleOrders.map(
      (o, idx) =>
        `${idx + 1}. ${o.orderNumber} | WB: ${o.waybillId || '-'} | ${o.receiverName} | ${o.receiverPhone} | ${o.courier || opsSettings.defaultCourier || '-'} | ${formatRs(o.codAmount)}`
    );
    try {
      await navigator.clipboard.writeText([header, ...lines].join('\n'));
      onNotify(`Copied tracking summary for ${visibleOrders.length} order(s).`, 'success');
    } catch {
      onNotify('Clipboard copy failed.', 'error');
    }
  }

  async function handleCopyAllMessages() {
    if (!visibleOrders.length) {
      onNotify('No orders in the current list.', 'error');
      return;
    }
    const blocks = visibleOrders.map(
      (o, idx) =>
        `#${idx + 1} ${o.receiverName} (${o.receiverPhone}) — ${o.orderNumber}\n${buildMessage(o)}`
    );
    try {
      await navigator.clipboard.writeText(blocks.join('\n\n'));
      onNotify(`Copied ${visibleOrders.length} WhatsApp message(s).`, 'success');
    } catch {
      onNotify('Clipboard copy failed.', 'error');
    }
  }

  async function handleCopySingleMessage(order: Order) {
    try {
      await navigator.clipboard.writeText(buildMessage(order));
      onNotify(`Message copied for ${order.receiverName}.`, 'success');
    } catch {
      onNotify('Clipboard copy failed.', 'error');
    }
  }

  return (
    <div className="space-y-5">
      {/* Message Type Switcher */}
      <div className="bg-white border border-neutral-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-lg overflow-x-auto">
            {(Object.keys(MODE_META) as WhatsAppMessageMode[]).map((key) => {
              const active = mode === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleModeChange(key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'bg-white text-neutral-900 shadow-sm'
                      : 'text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  {MODE_META[key].label}
                </button>
              );
            })}
          </div>

          <div className="text-xs text-neutral-600 tabular-nums whitespace-nowrap shrink-0">
            Sent: <strong className="text-emerald-700">{sentCountInFiltered}</strong> /{' '}
            <strong>{baseFiltered.length}</strong>
          </div>
        </div>

        {/* Filters & Bulk Copy Toolbar */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="relative md:col-span-2">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, phone, order #, waybill, city..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:border-neutral-900"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | OrderStatus)}
            className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg"
          >
            <option value="ready">Ready (Packed)</option>
            <option value="pending">Pending</option>
            <option value="customer_order">New Orders</option>
            <option value="dispatched">Dispatched</option>
            <option value="completed">Completed</option>
            <option value="all">All Statuses</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-neutral-100">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 text-xs text-neutral-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={hideSent}
                onChange={(e) => setHideSent(e.target.checked)}
                className="accent-neutral-900 cursor-pointer"
              />
              <span>Hide sent</span>
            </label>
            {sentCountInFiltered > 0 &&
              (confirmClearSent ? (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleClearSentForMode}
                    className="px-2 py-0.5 text-[11px] font-medium bg-neutral-900 text-white rounded hover:bg-neutral-800 cursor-pointer"
                  >
                    Confirm Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearSent(false)}
                    className="px-2 py-0.5 text-[11px] font-medium border border-neutral-300 text-neutral-700 rounded hover:bg-neutral-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearSent(true)}
                  className="inline-flex items-center gap-1 text-xs text-neutral-500 hover:text-neutral-900 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Clear sent marks</span>
                </button>
              ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyTrackingSummary}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-neutral-300 rounded-lg hover:bg-neutral-50 cursor-pointer whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Tracking Summary</span>
            </button>
            <button
              type="button"
              onClick={handleCopyAllMessages}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-neutral-900 text-white rounded-lg hover:bg-neutral-800 cursor-pointer whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy All Messages ({visibleOrders.length})</span>
            </button>
          </div>
        </div>
      </div>

      {/* Queue List */}
      <div className="space-y-3">
        {visibleOrders.length === 0 ? (
          <div className="bg-white border border-neutral-200 rounded-xl px-6 py-12 text-center text-sm text-neutral-500">
            {baseFiltered.length > 0 && hideSent
              ? 'All matching orders are already marked as sent.'
              : 'No orders match the current filter.'}
          </div>
        ) : (
          visibleOrders.map((order) => {
            const isSent = !!sentMap[`${order.id}:${mode}`];
            const msg = buildMessage(order);
            const waUrl = buildWhatsAppUrl(order.receiverPhone, msg);

            return (
              <div
                key={order.id}
                className={`border rounded-xl p-4 transition-colors ${
                  isSent
                    ? 'bg-emerald-50/40 border-emerald-200'
                    : 'bg-white border-neutral-200'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-mono text-xs font-semibold text-neutral-900">
                        {order.orderNumber}
                      </span>
                      <span className="font-mono text-xs text-neutral-600">
                        WB: <strong className="text-neutral-900">{order.waybillId || '-'}</strong>
                      </span>
                      <span className="text-xs text-neutral-500">
                        {order.courier || opsSettings.defaultCourier || 'Unassigned'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${
                          ORDER_STATUS_META[order.status].colorClass
                        }`}
                      >
                        {ORDER_STATUS_META[order.status].label}
                      </span>
                      {isSent && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                          <CheckCheck className="w-3.5 h-3.5" />
                          <span>Sent</span>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-sm">
                      <span className="font-semibold text-neutral-900">{order.receiverName}</span>
                      <span className="font-mono text-xs text-neutral-600 tabular-nums">
                        {order.receiverPhone}
                      </span>
                      <span className="text-xs font-semibold text-neutral-900 tabular-nums">
                        COD {formatRs(order.codAmount)}
                      </span>
                      {(order.district || order.city) && (
                        <span className="text-xs text-neutral-500">
                          {[order.district, order.city].filter(Boolean).join(' / ')}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-neutral-600 bg-neutral-50 border border-neutral-200/80 rounded-lg px-3 py-2 leading-relaxed">
                      {msg}
                    </p>
                  </div>

                  <div className="flex flex-row lg:flex-col items-center lg:items-stretch gap-2 shrink-0">
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => markSent(order.id, true)}
                      className="flex-1 lg:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-emerald-700 text-white text-xs font-medium rounded-lg hover:bg-emerald-800 whitespace-nowrap"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Send WhatsApp</span>
                    </a>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopySingleMessage(order)}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-medium border border-neutral-300 bg-white text-neutral-700 rounded-lg hover:bg-neutral-50 cursor-pointer whitespace-nowrap"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => markSent(order.id, !isSent)}
                        className={`flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-medium border rounded-lg cursor-pointer whitespace-nowrap ${
                          isSent
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            : 'border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{isSent ? 'Undo' : 'Done'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
