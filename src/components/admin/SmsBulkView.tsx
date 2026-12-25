import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCheck,
  Copy,
  MessageSquare,
  RotateCcw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import {
  DEFAULT_OPERATIONS_SETTINGS,
  OperationsSettings,
  ORDER_STATUS_META,
  Order,
  OrderStatus,
} from '../../types';
import {
  buildSmsUrl,
  fillWhatsAppTemplate,
  formatRs,
  toTextLkPhone,
} from '../../utils/formatters';
import {
  countSmsParts,
  isValidSmsProxyUrl,
  sendSmsViaProxy,
} from '../../lib/smsService';

export type SmsMessageMode = 'ready' | 'confirm' | 'dispatch' | 'delivered' | 'custom';

const SMS_SENT_STORAGE_KEY = 'ms_glowing_sms_sent_v1';

const SMS_MODE_META: Record<
  SmsMessageMode,
  { label: string; defaultStatus: 'all' | OrderStatus }
> = {
  ready: { label: 'Ready + Waybill', defaultStatus: 'ready' },
  confirm: { label: 'Confirm Order', defaultStatus: 'pending' },
  dispatch: { label: 'Dispatched', defaultStatus: 'dispatched' },
  delivered: { label: 'Delivered', defaultStatus: 'completed' },
  custom: { label: 'Custom SMS', defaultStatus: 'ready' },
};

function loadSentMap(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(SMS_SENT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

interface SmsBulkViewProps {
  orders: Order[];
  opsSettings: OperationsSettings;
  shopName: string;
  isAdmin: boolean;
  onOpenSettings: () => void;
  onNotify: (text: string, tone: 'success' | 'error' | 'info') => void;
}

export function SmsBulkView({
  orders,
  opsSettings,
  shopName,
  isAdmin,
  onOpenSettings,
  onNotify,
}: SmsBulkViewProps) {
  const [mode, setMode] = useState<SmsMessageMode>('ready');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('ready');
  const [searchQuery, setSearchQuery] = useState('');
  const [customMessage, setCustomMessage] = useState(
    'Hi {name}, thank you for ordering from {shop}! Order {order_number} update.'
  );
  const [hideSent, setHideSent] = useState(false);
  const [sentMap, setSentMap] = useState<Record<string, boolean>>(() => loadSentMap());
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmBulkOpen, setConfirmBulkOpen] = useState(false);
  const [confirmClearSent, setConfirmClearSent] = useState(false);
  const [sendingBulk, setSendingBulk] = useState(false);
  const [sendingOrderId, setSendingOrderId] = useState<string | null>(null);

  // Test SMS box
  const [showTestBox, setShowTestBox] = useState(false);
  const [testPhone, setTestPhone] = useState('');
  const [testMessage, setTestMessage] = useState(
    'MS Glowing test SMS via Text.lk (Sender ID: TextLKDemo).'
  );
  const [sendingTest, setSendingTest] = useState(false);

  const proxyUrl = (opsSettings.smsProxyUrl || '').trim();
  const senderId = (opsSettings.smsSenderId || 'TextLKDemo').trim() || 'TextLKDemo';
  const gatewayConfigured = isValidSmsProxyUrl(proxyUrl) && opsSettings.smsEnabled !== false;

  useEffect(() => {
    try {
      localStorage.setItem(SMS_SENT_STORAGE_KEY, JSON.stringify(sentMap));
    } catch {
      // Ignore storage errors
    }
  }, [sentMap]);

  useEffect(() => {
    setSelectedIds(new Set());
    setConfirmBulkOpen(false);
  }, [statusFilter, mode]);

  function handleModeChange(nextMode: SmsMessageMode) {
    setMode(nextMode);
    setStatusFilter(SMS_MODE_META[nextMode].defaultStatus);
  }

  function getTemplateForMode(targetMode: SmsMessageMode): string {
    switch (targetMode) {
      case 'confirm':
        return opsSettings.smsConfirmTemplate || DEFAULT_OPERATIONS_SETTINGS.smsConfirmTemplate || '';
      case 'ready':
        return opsSettings.smsReadyTemplate || DEFAULT_OPERATIONS_SETTINGS.smsReadyTemplate || '';
      case 'dispatch':
        return opsSettings.smsDispatchTemplate || DEFAULT_OPERATIONS_SETTINGS.smsDispatchTemplate || '';
      case 'delivered':
        return opsSettings.smsDeliveredTemplate || DEFAULT_OPERATIONS_SETTINGS.smsDeliveredTemplate || '';
      case 'custom':
        return customMessage;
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

  const selectedOrders = useMemo(
    () => visibleOrders.filter((o) => selectedIds.has(o.id)),
    [visibleOrders, selectedIds]
  );

  const totalSelectedCredits = useMemo(
    () =>
      selectedOrders.reduce((sum, o) => sum + countSmsParts(buildMessage(o)).parts, 0),
    [selectedOrders, mode, customMessage, opsSettings, shopName]
  );

  const allVisibleSelected =
    visibleOrders.length > 0 && visibleOrders.every((o) => selectedIds.has(o.id));

  function toggleRow(id: string) {
    setConfirmBulkOpen(false);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAllUnsent() {
    setConfirmBulkOpen(false);
    setSelectedIds(
      new Set(visibleOrders.filter((o) => !sentMap[`${o.id}:${mode}`]).map((o) => o.id))
    );
  }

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
    setSentMap((prev) => {
      const next = { ...prev };
      const suffix = `:${mode}`;
      Object.keys(next).forEach((k) => {
        if (k.endsWith(suffix)) delete next[k];
      });
      return next;
    });
    setConfirmClearSent(false);
    onNotify('SMS sent marks cleared.', 'info');
  }

  async function handleSendTestSms() {
    if (!toTextLkPhone(testPhone)) {
      onNotify('Enter a valid Sri Lanka mobile number (e.g. 0771234567).', 'error');
      return;
    }
    if (!gatewayConfigured) {
      onNotify('Connect your SMS Proxy URL in Settings first to send via Text.lk.', 'info');
      return;
    }
    setSendingTest(true);
    try {
      const res = await sendSmsViaProxy({
        proxyUrl,
        senderId,
        messages: [{ recipient: testPhone, message: testMessage }],
      });
      if (res.sentCount > 0) {
        onNotify(`Test SMS sent to ${testPhone} via ${senderId}.`, 'success');
      } else {
        onNotify(res.results[0]?.error || 'Test SMS failed.', 'error');
      }
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Test SMS failed.', 'error');
    } finally {
      setSendingTest(false);
    }
  }

  async function handleSendSingle(order: Order) {
    if (!gatewayConfigured) {
      onNotify('Gateway proxy URL not set yet — use Phone SMS button or configure in Settings.', 'info');
      return;
    }
    setSendingOrderId(order.id);
    try {
      const res = await sendSmsViaProxy({
        proxyUrl,
        senderId,
        messages: [{ orderId: order.id, recipient: order.receiverPhone, message: buildMessage(order) }],
      });
      if (res.sentCount > 0) {
        markSent(order.id, true);
        onNotify(`SMS sent to ${order.receiverName} (${order.receiverPhone}).`, 'success');
      } else {
        onNotify(res.results[0]?.error || 'SMS failed to send.', 'error');
      }
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'SMS send failed.', 'error');
    } finally {
      setSendingOrderId(null);
    }
  }

  async function handleSendBulk() {
    if (!selectedOrders.length) return;
    if (!gatewayConfigured) {
      onNotify('Configure your SMS Proxy URL in Settings first.', 'error');
      return;
    }
    setSendingBulk(true);
    try {
      const payload = selectedOrders.map((order) => ({
        orderId: order.id,
        recipient: order.receiverPhone,
        message: buildMessage(order),
      }));
      const res = await sendSmsViaProxy({
        proxyUrl,
        senderId,
        messages: payload,
      });

      setSentMap((prev) => {
        const next = { ...prev };
        res.results.forEach((r) => {
          if (r.ok && r.orderId) next[`${r.orderId}:${mode}`] = true;
        });
        return next;
      });
      setSelectedIds(new Set());
      setConfirmBulkOpen(false);
      onNotify(
        res.failedCount > 0
          ? `Sent ${res.sentCount} SMS, ${res.failedCount} failed.`
          : `Successfully sent ${res.sentCount} SMS via ${senderId}!`,
        res.failedCount > 0 ? 'info' : 'success'
      );
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Bulk SMS failed.', 'error');
    } finally {
      setSendingBulk(false);
    }
  }

  async function handleCopySingleMessage(order: Order) {
    try {
      await navigator.clipboard.writeText(buildMessage(order));
      onNotify(`SMS text copied for ${order.receiverName}.`, 'success');
    } catch {
      onNotify('Clipboard copy failed.', 'error');
    }
  }

  return (
    <div className="space-y-5">
      {/* Gateway Status & Test Bar */}
      <div
        className={`rounded-xl border p-4 space-y-3 ${
          gatewayConfigured
            ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
            : 'bg-amber-50 border-amber-200 text-amber-950'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs">
            <ShieldCheck
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                gatewayConfigured ? 'text-emerald-700' : 'text-amber-700'
              }`}
            />
            <div>
              <p className="font-semibold">
                {gatewayConfigured
                  ? `Text.lk SMS Gateway Ready · Sender ID: ${senderId}`
                  : `Text.lk SMS Gateway Setup Needed (Default test ID: ${senderId})`}
              </p>
              <p className="opacity-85 mt-0.5 leading-relaxed">
                {gatewayConfigured
                  ? 'API token stays safely in your server proxy. Select Ready orders below to send Bulk SMS or tap Send SMS per row.'
                  : 'For security, your Text.lk API token must stay inside the free Cloudflare Worker proxy (never in GitHub Pages). You can still use Phone SMS per order right now.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 shrink-0">
            {gatewayConfigured && (
              <button
                type="button"
                onClick={() => setShowTestBox((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-emerald-300 text-emerald-900 rounded-lg hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Test SMS</span>
              </button>
            )}
            {isAdmin && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-neutral-900 text-white rounded-lg hover:bg-neutral-800 cursor-pointer whitespace-nowrap"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>{gatewayConfigured ? 'SMS Settings' : 'Configure in Settings'}</span>
              </button>
            )}
          </div>
        </div>

        {showTestBox && gatewayConfigured && (
          <div className="pt-3 border-t border-emerald-200 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
            <div className="sm:col-span-3">
              <label className="block text-[11px] font-medium mb-1">Your Test Mobile</label>
              <input
                type="tel"
                value={testPhone}
                onChange={(e) => setTestPhone(e.target.value)}
                placeholder="07XXXXXXXX"
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-emerald-300 rounded-lg text-neutral-900"
              />
            </div>
            <div className="sm:col-span-7">
              <label className="block text-[11px] font-medium mb-1">
                Test Message ({countSmsParts(testMessage).length} chars ·{' '}
                {countSmsParts(testMessage).parts} credit)
              </label>
              <input
                type="text"
                value={testMessage}
                onChange={(e) => setTestMessage(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-emerald-300 rounded-lg text-neutral-900"
              />
            </div>
            <div className="sm:col-span-2">
              <button
                type="button"
                disabled={sendingTest}
                onClick={handleSendTestSms}
                className="w-full py-2 px-3 bg-emerald-700 text-white text-xs font-medium rounded-lg hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
              >
                {sendingTest ? 'Sending...' : 'Send Test'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Mode Switcher & Filters */}
      <div className="bg-white border border-neutral-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-lg overflow-x-auto">
            {(Object.keys(SMS_MODE_META) as SmsMessageMode[]).map((key) => {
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
                  {SMS_MODE_META[key].label}
                </button>
              );
            })}
          </div>

          <div className="text-xs text-neutral-600 tabular-nums whitespace-nowrap shrink-0">
            Sent: <strong className="text-sky-700">{sentCountInFiltered}</strong> /{' '}
            <strong>{baseFiltered.length}</strong>
          </div>
        </div>

        {mode === 'custom' && (
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-neutral-700">
                Custom SMS Template
              </label>
              <span className="text-[11px] text-neutral-500 tabular-nums">
                {countSmsParts(customMessage).length} chars · {countSmsParts(customMessage).parts} SMS part(s)
              </span>
            </div>
            <textarea
              rows={2}
              value={customMessage}
              onChange={(e) => setCustomMessage(e.target.value)}
              placeholder="Use {name}, {order_number}, {waybill}, {courier}, {cod}, {shop}"
              className="w-full px-3 py-2 text-xs bg-white border border-neutral-300 rounded-lg focus:outline-none focus:border-neutral-900"
            />
          </div>
        )}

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

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-neutral-100">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 text-xs text-neutral-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allVisibleSelected}
                onChange={() =>
                  allVisibleSelected
                    ? setSelectedIds(new Set())
                    : setSelectedIds(new Set(visibleOrders.map((o) => o.id)))
                }
                className="accent-neutral-900 cursor-pointer"
              />
              <span>Select all ({visibleOrders.length})</span>
            </label>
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
                    className="px-2 py-0.5 text-[11px] font-medium bg-neutral-900 text-white rounded cursor-pointer"
                  >
                    Confirm Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearSent(false)}
                    className="px-2 py-0.5 text-[11px] font-medium border border-neutral-300 text-neutral-700 rounded cursor-pointer"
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
              onClick={selectAllUnsent}
              className="px-3 py-2 text-xs font-medium border border-neutral-300 bg-white text-neutral-800 rounded-lg hover:bg-neutral-50 cursor-pointer whitespace-nowrap"
            >
              Select Unsent
            </button>

            {confirmBulkOpen ? (
              <>
                <button
                  type="button"
                  disabled={sendingBulk}
                  onClick={handleSendBulk}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-sky-700 text-white text-xs font-medium rounded-lg hover:bg-sky-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {sendingBulk
                      ? 'Sending...'
                      : `Confirm Send ${selectedOrders.length} SMS (~${totalSelectedCredits} credits)`}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={sendingBulk}
                  onClick={() => setConfirmBulkOpen(false)}
                  className="px-3 py-2 text-xs font-medium border border-neutral-300 bg-white text-neutral-700 rounded-lg hover:bg-neutral-50 cursor-pointer"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={selectedOrders.length === 0 || !gatewayConfigured}
                onClick={() => setConfirmBulkOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-neutral-900 text-white text-xs font-medium rounded-lg hover:bg-neutral-800 disabled:opacity-45 cursor-pointer whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  Send Bulk SMS ({selectedOrders.length})
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Order Rows */}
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
            const isSelected = selectedIds.has(order.id);
            const msg = buildMessage(order);
            const partsMeta = countSmsParts(msg);
            const phoneSmsUrl = buildSmsUrl(order.receiverPhone, msg);
            const isBusy = sendingOrderId === order.id;

            return (
              <div
                key={order.id}
                onClick={() => toggleRow(order.id)}
                className={`border rounded-xl p-4 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-sky-50/50 border-sky-300'
                    : isSent
                      ? 'bg-emerald-50/35 border-emerald-200'
                      : 'bg-white border-neutral-200 hover:border-neutral-300'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => toggleRow(order.id)}
                      aria-label={`Select order ${order.orderNumber} for SMS`}
                      className="w-4 h-4 mt-0.5 accent-neutral-900 cursor-pointer shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="font-mono text-xs font-semibold text-neutral-900">
                          {order.orderNumber}
                        </span>
                        <span className="font-mono text-xs text-neutral-600">
                          WB: <strong className="text-neutral-900">{order.waybillId || '-'}</strong>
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
                            <span>SMS Sent</span>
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
                        <span className="text-[11px] text-neutral-500 tabular-nums">
                          {partsMeta.length} chars · {partsMeta.parts} SMS credit{partsMeta.parts > 1 ? 's' : ''}
                        </span>
                      </div>

                      <p className="text-xs text-neutral-700 bg-neutral-50 border border-neutral-200/80 rounded-lg px-3 py-2 leading-relaxed">
                        {msg}
                      </p>
                    </div>
                  </div>

                  <div
                    className="flex flex-row lg:flex-col items-center lg:items-stretch gap-2 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      disabled={isBusy || !gatewayConfigured}
                      onClick={() => handleSendSingle(order)}
                      className="flex-1 lg:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-sky-700 text-white text-xs font-medium rounded-lg hover:bg-sky-800 disabled:opacity-45 cursor-pointer whitespace-nowrap"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>{isBusy ? 'Sending...' : 'Send SMS'}</span>
                    </button>
                    <div className="flex gap-2">
                      <a
                        href={phoneSmsUrl}
                        onClick={() => markSent(order.id, true)}
                        title="Open native phone SMS app"
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-medium border border-neutral-300 bg-white text-neutral-700 rounded-lg hover:bg-neutral-50 whitespace-nowrap"
                      >
                        <Smartphone className="w-3.5 h-3.5" />
                        <span>Phone</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => handleCopySingleMessage(order)}
                        aria-label={`Copy SMS for ${order.receiverName}`}
                        className="inline-flex items-center justify-center px-2.5 py-2 text-xs font-medium border border-neutral-300 bg-white text-neutral-700 rounded-lg hover:bg-neutral-50 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => markSent(order.id, !isSent)}
                        className={`inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-medium border rounded-lg cursor-pointer whitespace-nowrap ${
                          isSent
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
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
