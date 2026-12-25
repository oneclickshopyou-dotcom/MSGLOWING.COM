import { useEffect, useMemo, useState } from 'react';
import { Download, Copy, CheckCircle2, FileSpreadsheet, MessageCircle, MessageSquare } from 'lucide-react';
import { OperationsSettings, Order, ORDER_STATUS_META, OrderStatus } from '../../types';
import {
  buildWhatsAppUrl,
  fillWhatsAppTemplate,
  formatPhoneForCourier,
  formatRs,
  formatTimestamp,
  timestampToMillis,
} from '../../utils/formatters';
import { exportCourierExcel, ordersToCourierTSV } from '../../utils/excelExport';
import { bulkTransitionOrders } from '../../lib/firestoreService';
import { extractFriendlyErrorMessage } from '../../lib/firestoreErrors';
import { WhatsAppListView } from './WhatsAppListView';
import { SmsBulkView } from './SmsBulkView';

interface CourierExportViewProps {
  orders: Order[];
  opsSettings: OperationsSettings;
  shopName: string;
  isAdmin?: boolean;
  onOpenSettings?: () => void;
  initialMode?: 'excel' | 'whatsapp' | 'sms';
  onNotify: (text: string, tone: 'success' | 'error' | 'info') => void;
}

export function CourierExportView({
  orders,
  opsSettings,
  shopName,
  isAdmin = false,
  onOpenSettings = () => undefined,
  initialMode = 'excel',
  onNotify,
}: CourierExportViewProps) {
  const [subMode, setSubMode] = useState<'excel' | 'whatsapp' | 'sms'>(initialMode);
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('ready');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'unpaid' | 'paid'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [pendingCompleteAction, setPendingCompleteAction] = useState<'selected' | 'all_ready' | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setSubMode(initialMode);
  }, [initialMode]);

  const filtered = useMemo(() => {
    const fromMs = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : 0;
    const toMs = dateTo ? new Date(`${dateTo}T23:59:59`).getTime() : Infinity;

    return orders.filter((order) => {
      if (statusFilter !== 'all' && order.status !== statusFilter) return false;
      if (paymentFilter === 'paid' && !order.codReceived) return false;
      if (
        paymentFilter === 'unpaid' &&
        (order.codReceived || order.status === 'cancelled' || order.status === 'returned')
      ) {
        return false;
      }
      const ms = timestampToMillis(order.createdAt);
      if (fromMs && ms < fromMs) return false;
      if (dateTo && ms > toMs) return false;
      return true;
    });
  }, [orders, statusFilter, paymentFilter, dateFrom, dateTo]);

  // Clear selection whenever status/date filters change so hidden orders aren't accidentally changed
  useEffect(() => {
    setSelectedIds(new Set());
    setPendingCompleteAction(null);
  }, [statusFilter, paymentFilter, dateFrom, dateTo]);

  function getDirectWhatsAppUrl(order: Order): string {
    const vars = {
      name: order.receiverName,
      order_number: order.orderNumber,
      description: order.description,
      qty: order.totalQty,
      cod: order.codAmount,
      waybill: order.waybillId || '-',
      courier: order.courier || opsSettings.defaultCourier || '-',
      shop: shopName,
    };
    const msg =
      order.status === 'ready'
        ? fillWhatsAppTemplate(
            'Hi {name}, your order {order_number} ({description}) is packed & ready for courier pickup via {courier}. Tracking / Waybill: {waybill}. Total COD: Rs {cod}. - {shop}',
            vars
          )
        : order.status === 'dispatched'
          ? fillWhatsAppTemplate(opsSettings.dispatchTemplate, vars)
          : order.status === 'completed'
            ? fillWhatsAppTemplate(opsSettings.deliveredTemplate, vars)
            : fillWhatsAppTemplate(opsSettings.confirmTemplate, vars);
    return buildWhatsAppUrl(order.receiverPhone, msg);
  }

  const readyInList = useMemo(
    () => filtered.filter((o) => o.status === 'ready'),
    [filtered]
  );

  const selectedOrders = useMemo(
    () => filtered.filter((o) => selectedIds.has(o.id)),
    [filtered, selectedIds]
  );

  const selectedCompletable = useMemo(
    () => selectedOrders.filter((o) => o.status !== 'completed' && o.status !== 'cancelled' && o.status !== 'returned'),
    [selectedOrders]
  );

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((o) => selectedIds.has(o.id));

  function toggleRow(id: string) {
    setPendingCompleteAction(null);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    setPendingCompleteAction(null);
    if (allFilteredSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((o) => o.id)));
    }
  }

  function selectAllReady() {
    setPendingCompleteAction(null);
    setSelectedIds(new Set(readyInList.map((o) => o.id)));
  }

  const exportTarget = selectedOrders.length > 0 ? selectedOrders : filtered;

  function handleExportExcel() {
    if (!exportTarget.length) {
      onNotify('No orders match the current filter.', 'error');
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    exportCourierExcel(exportTarget, `MS-Glowing-${statusFilter}-${stamp}.xlsx`);
    onNotify(`Exported ${exportTarget.length} order(s) to Excel.`, 'success');
  }

  async function handleCopyTSV() {
    if (!exportTarget.length) {
      onNotify('No orders match the current filter.', 'error');
      return;
    }
    try {
      await navigator.clipboard.writeText(ordersToCourierTSV(exportTarget));
      onNotify(`Copied ${exportTarget.length} row(s) — paste directly into Excel or your courier portal.`, 'success');
    } catch {
      onNotify('Clipboard copy failed.', 'error');
    }
  }

  async function executeComplete(action: 'selected' | 'all_ready') {
    const targets = action === 'selected' ? selectedCompletable : readyInList;
    if (!targets.length) {
      setPendingCompleteAction(null);
      onNotify('No eligible orders to mark Completed.', 'info');
      return;
    }
    setBusy(true);
    try {
      await bulkTransitionOrders(targets, 'completed');
      setSelectedIds(new Set());
      setPendingCompleteAction(null);
      onNotify(`Marked ${targets.length} order(s) as Completed.`, 'success');
    } catch (error) {
      onNotify(extractFriendlyErrorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-neutral-900">
            {subMode === 'excel'
              ? 'Courier Export'
              : subMode === 'whatsapp'
                ? 'Bulk WhatsApp List'
                : 'Bulk SMS (Text.lk)'}
          </h2>
          <p className="text-sm text-neutral-500 mt-1">
            {subMode === 'excel'
              ? 'Export ready orders in Sri Lankan courier Excel format (includes District sheet) or copy rows straight into your courier portal.'
              : subMode === 'whatsapp'
                ? 'Send Confirm, Ready + Waybill, Dispatched, and Tracking messages to customers one-by-one or copy the full list.'
                : 'Send individual or bulk SMS updates to Ready orders via Text.lk without removing WhatsApp.'}
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-neutral-100 rounded-lg self-start shrink-0 overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => setSubMode('excel')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer transition-colors ${
              subMode === 'excel'
                ? 'bg-white text-neutral-900 shadow-sm'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Courier Excel</span>
          </button>
          <button
            type="button"
            onClick={() => setSubMode('whatsapp')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer transition-colors ${
              subMode === 'whatsapp'
                ? 'bg-white text-neutral-900 shadow-sm'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
            <span>WhatsApp</span>
          </button>
          <button
            type="button"
            onClick={() => setSubMode('sms')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer transition-colors ${
              subMode === 'sms'
                ? 'bg-white text-neutral-900 shadow-sm'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 text-sky-600" />
            <span>Bulk SMS</span>
          </button>
        </div>
      </div>

      {subMode === 'whatsapp' ? (
        <WhatsAppListView
          orders={orders}
          opsSettings={opsSettings}
          shopName={shopName}
          onNotify={onNotify}
        />
      ) : subMode === 'sms' ? (
        <SmsBulkView
          orders={orders}
          opsSettings={opsSettings}
          shopName={shopName}
          isAdmin={isAdmin}
          onOpenSettings={onOpenSettings}
          onNotify={onNotify}
        />
      ) : (
        <>

      {/* Filters & Actions */}
      <div className="bg-white border border-neutral-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 flex-1">
          <div>
            <label className="block text-xs font-medium text-neutral-600 mb-1">Status</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | OrderStatus)}
              className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg"
            >
              <option value="ready">Ready (Courier Default)</option>
              <option value="pending">Pending</option>
              <option value="dispatched">Dispatched</option>
              <option value="completed">Completed</option>
              <option value="customer_order">New Orders</option>
              <option value="all">All Statuses</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-neutral-600 mb-1">Payment</label>
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value as 'all' | 'unpaid' | 'paid')}
              className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg"
            >
              <option value="all">All Payments</option>
              <option value="unpaid">Unpaid Only</option>
              <option value="paid">Paid Only</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-neutral-600 mb-1">Date From</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-neutral-600 mb-1">Date To</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleCopyTSV}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium border border-neutral-300 rounded-lg hover:bg-neutral-50 cursor-pointer whitespace-nowrap"
          >
            <Copy className="w-4 h-4" />
            <span>
              {selectedOrders.length > 0 ? `Copy Selected (${selectedOrders.length})` : 'Copy Rows'}
            </span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium bg-neutral-900 text-white rounded-lg hover:bg-neutral-800 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>
              Download Excel ({exportTarget.length})
            </span>
          </button>
        </div>
      </div>

      {/* Selection & Bulk Complete Action Bar */}
      {(readyInList.length > 0 || selectedOrders.length > 0) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-emerald-50 border border-emerald-200 rounded-xl px-5 py-3.5 text-sm">
          {pendingCompleteAction !== null ? (
            <>
              <span className="text-emerald-950 font-medium">
                Confirm moving{' '}
                <strong className="tabular-nums">
                  {pendingCompleteAction === 'selected'
                    ? selectedCompletable.length
                    : readyInList.length}
                </strong>{' '}
                order(s) to Completed?
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => executeComplete(pendingCompleteAction)}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-emerald-700 text-white text-xs font-medium rounded-lg hover:bg-emerald-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{busy ? 'Updating...' : 'Yes, Mark Completed'}</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPendingCompleteAction(null)}
                  className="px-3.5 py-2 border border-emerald-300 bg-white text-emerald-900 text-xs font-medium rounded-lg hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
                >
                  Cancel
                </button>
              </div>
            </>
          ) : selectedOrders.length > 0 ? (
            <>
              <span className="text-emerald-900">
                <strong className="font-semibold tabular-nums">{selectedOrders.length}</strong> order(s) selected from the list.
                {selectedCompletable.length !== selectedOrders.length && (
                  <span className="text-xs text-emerald-800 ml-1">
                    ({selectedCompletable.length} can move to Completed)
                  </span>
                )}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="px-3 py-2 border border-emerald-300 bg-white text-emerald-900 text-xs font-medium rounded-lg hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
                >
                  Clear Selection
                </button>
                <button
                  type="button"
                  disabled={busy || selectedCompletable.length === 0}
                  onClick={() => setPendingCompleteAction('selected')}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-emerald-700 text-white text-xs font-medium rounded-lg hover:bg-emerald-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Mark Selected Completed ({selectedCompletable.length})</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <span className="text-emerald-900">
                <strong className="font-semibold tabular-nums">{readyInList.length}</strong> Ready order(s) can be marked Completed after uploading to your courier app.
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={selectAllReady}
                  className="px-3 py-2 border border-emerald-300 bg-white text-emerald-900 text-xs font-medium rounded-lg hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
                >
                  Select All Ready
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPendingCompleteAction('all_ready')}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-emerald-700 text-white text-xs font-medium rounded-lg hover:bg-emerald-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Mark All Ready Completed</span>
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Preview Table */}
      <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-neutral-50 border-b border-neutral-200 text-xs text-neutral-500">
              <tr>
                <th className="px-4 py-3 w-10">
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    onChange={toggleSelectAll}
                    aria-label="Select all orders in list"
                    className="w-4 h-4 accent-emerald-700 cursor-pointer"
                  />
                </th>
                <th className="px-4 py-3 font-medium">Waybill</th>
                <th className="px-4 py-3 font-medium">Order</th>
                <th className="px-4 py-3 font-medium">Receiver</th>
                <th className="px-4 py-3 font-medium">District / City</th>
                <th className="px-4 py-3 font-medium">Phone</th>
                <th className="px-4 py-3 font-medium">Status / Payment</th>
                <th className="px-4 py-3 font-medium text-right">COD</th>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium text-right">Chat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-12 text-center text-neutral-500">
                    No orders match your selected filters.
                  </td>
                </tr>
              ) : (
                filtered.map((order) => {
                  const isSelected = selectedIds.has(order.id);
                  return (
                    <tr
                      key={order.id}
                      onClick={() => toggleRow(order.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-emerald-50/60 hover:bg-emerald-50' : 'hover:bg-neutral-50'
                      }`}
                    >
                      <td
                        className="px-4 py-3"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleRow(order.id)}
                          aria-label={`Select order ${order.orderNumber}`}
                          className="w-4 h-4 accent-emerald-700 cursor-pointer"
                        />
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-neutral-700">
                        {order.waybillId || '-'}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-neutral-900">
                        {order.orderNumber}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-neutral-900">{order.receiverName}</p>
                        <p className="text-xs text-neutral-500 truncate max-w-[200px]">
                          {order.description}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-neutral-700 text-xs">
                        {order.district || '-'}
                        {order.city ? `, ${order.city}` : ''}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-neutral-700 tabular-nums">
                        {formatPhoneForCourier(order.receiverPhone)}
                      </td>
                      <td className="px-4 py-3 text-xs text-neutral-700 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-medium ${
                            ORDER_STATUS_META[order.status].colorClass
                          }`}
                        >
                          {ORDER_STATUS_META[order.status].label}
                        </span>
                        {order.codReceived ? (
                          <span className="ml-1.5 text-[11px] text-emerald-700 font-semibold">
                            Paid
                          </span>
                        ) : (
                          order.status !== 'cancelled' &&
                          order.status !== 'returned' && (
                            <span className="ml-1.5 text-[11px] text-amber-700 font-medium">
                              Unpaid
                            </span>
                          )
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-neutral-900 tabular-nums whitespace-nowrap">
                        {formatRs(order.codAmount)}
                      </td>
                      <td className="px-4 py-3 text-xs text-neutral-500 whitespace-nowrap">
                        {formatTimestamp(order.createdAt)}
                      </td>
                      <td
                        className="px-4 py-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <a
                          href={getDirectWhatsAppUrl(order)}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={`WhatsApp ${order.receiverName}`}
                          aria-label={`WhatsApp ${order.receiverName}`}
                          className="inline-flex items-center justify-center p-2 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </a>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}
    </div>
  );
}
