import React, { useEffect, useState } from 'react';
import { Trash2, Plus, Download, MessageCircle, Pencil, Check, X, AlertTriangle } from 'lucide-react';
import {
  ActivityLog,
  Courier,
  Customer,
  OperationsSettings,
  Order,
  Product,
  StaffRole,
  StaffRoleType,
  StorefrontSettings,
  WaybillRange,
} from '../../types';
import {
  buildWhatsAppUrl,
  computeRangeStats,
  formatDateTime,
  formatRs,
} from '../../utils/formatters';
import {
  addCourier,
  addWaybillRange,
  clearDatabaseData,
  deleteCourier,
  deleteStaffRole,
  deleteWaybillRange,
  saveOperationsSettings,
  saveStorefrontSettings,
  updateCourier,
  updateWaybillRange,
  upsertStaffRole,
} from '../../lib/firestoreService';
import { extractFriendlyErrorMessage } from '../../lib/firestoreErrors';

interface SettingsAndTeamViewProps {
  section: 'couriers' | 'customers' | 'team' | 'settings';
  orders: Order[];
  products: Product[];
  customers: Customer[];
  couriers: Courier[];
  waybillRanges: WaybillRange[];
  staffRoles: StaffRole[];
  activityLogs: ActivityLog[];
  storefrontSettings: StorefrontSettings;
  opsSettings: OperationsSettings;
  nextOrderNumber: number;
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
  onNotify: (text: string, tone: 'success' | 'error' | 'info') => void;
}

export function SettingsAndTeamView({
  section,
  orders,
  products,
  customers,
  couriers,
  waybillRanges,
  staffRoles,
  activityLogs,
  storefrontSettings,
  opsSettings,
  nextOrderNumber,
  isAdmin,
  onRefresh,
  onNotify,
}: SettingsAndTeamViewProps) {
  // Waybill Range form
  const [editingRangeId, setEditingRangeId] = useState<string | null>(null);
  const [rangeLabel, setRangeLabel] = useState('');
  const [rangeStart, setRangeStart] = useState('');
  const [rangeEnd, setRangeEnd] = useState('');

  // Courier form
  const [editingCourierId, setEditingCourierId] = useState<string | null>(null);
  const [confirmDeleteCourierId, setConfirmDeleteCourierId] = useState<string | null>(null);
  const [confirmDeleteRangeId, setConfirmDeleteRangeId] = useState<string | null>(null);
  const [courierName, setCourierName] = useState('');
  const [courierPhone, setCourierPhone] = useState('');
  const [courierCharge, setCourierCharge] = useState(350);

  // Staff role form
  const [staffEmail, setStaffEmail] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState<StaffRoleType>('staff');
  const [confirmDeleteStaffId, setConfirmDeleteStaffId] = useState<string | null>(null);

  // Settings local draft
  const [sf, setSf] = useState<StorefrontSettings>(storefrontSettings);
  const [ops, setOps] = useState<OperationsSettings>(opsSettings);
  const [nextNum, setNextNum] = useState(nextOrderNumber);
  const [saving, setSaving] = useState(false);

  // Clear test/dummy data state (Admin only)
  const [clearOrders, setClearOrders] = useState(true);
  const [clearCustomers, setClearCustomers] = useState(true);
  const [clearProducts, setClearProducts] = useState(false);
  const [clearCouriersRanges, setClearCouriersRanges] = useState(false);
  const [resetCounter, setResetCounter] = useState(true);
  const [clearConfirmText, setClearConfirmText] = useState('');
  const [clearingDb, setClearingDb] = useState(false);

  useEffect(() => {
    setSf(storefrontSettings);
  }, [storefrontSettings]);

  useEffect(() => {
    setOps(opsSettings);
  }, [opsSettings]);

  useEffect(() => {
    setNextNum(nextOrderNumber);
  }, [nextOrderNumber]);

  function resetRangeForm() {
    setEditingRangeId(null);
    setRangeLabel('');
    setRangeStart('');
    setRangeEnd('');
  }

  function startEditRange(r: WaybillRange) {
    setEditingRangeId(r.id);
    setRangeLabel(r.label);
    setRangeStart(r.startCode);
    setRangeEnd(r.endCode);
  }

  async function handleSaveRange(e: React.FormEvent) {
    e.preventDefault();
    if (!rangeLabel.trim() || !rangeStart.trim() || !rangeEnd.trim()) return;
    const check = computeRangeStats(
      rangeStart,
      rangeEnd,
      orders.map((o) => o.waybillId).filter(Boolean)
    );
    if (check.total === 0) {
      onNotify(
        'Start and End codes must share the same prefix and end with numbers (e.g. PX10001 to PX10500).',
        'error'
      );
      return;
    }
    try {
      if (editingRangeId) {
        await updateWaybillRange(editingRangeId, rangeLabel, rangeStart, rangeEnd);
        onNotify(`Waybill range "${rangeLabel}" updated (Next auto: ${check.next || rangeStart}).`, 'success');
      } else {
        await addWaybillRange(rangeLabel, rangeStart, rangeEnd);
        onNotify(
          `Waybill range added (${check.total} codes · Next auto: ${check.next || rangeStart}).`,
          'success'
        );
      }
      resetRangeForm();
      await onRefresh();
    } catch (error) {
      onNotify(extractFriendlyErrorMessage(error), 'error');
    }
  }

  function resetCourierForm() {
    setEditingCourierId(null);
    setCourierName('');
    setCourierPhone('');
    setCourierCharge(350);
  }

  function startEditCourier(c: Courier) {
    setEditingCourierId(c.id);
    setCourierName(c.name);
    setCourierPhone(c.phone || '');
    setCourierCharge(c.charge || 0);
  }

  async function handleSaveCourier(e: React.FormEvent) {
    e.preventDefault();
    if (!courierName.trim()) return;
    try {
      if (editingCourierId) {
        await updateCourier(editingCourierId, courierName, courierPhone, courierCharge);
        onNotify(`Courier "${courierName}" updated.`, 'success');
      } else {
        await addCourier(courierName, courierPhone, courierCharge);
        onNotify('Courier added.', 'success');
      }
      resetCourierForm();
      await onRefresh();
    } catch (error) {
      onNotify(extractFriendlyErrorMessage(error), 'error');
    }
  }

  async function handleAddStaff(e: React.FormEvent) {
    e.preventDefault();
    if (!staffEmail.includes('@') || !staffName.trim()) {
      onNotify('Enter a valid Google email and full name.', 'error');
      return;
    }
    try {
      await upsertStaffRole(staffEmail, staffName, staffRole);
      setStaffEmail('');
      setStaffName('');
      setStaffRole('staff');
      await onRefresh();
      onNotify('Team member access updated.', 'success');
    } catch (error) {
      onNotify(extractFriendlyErrorMessage(error), 'error');
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await saveStorefrontSettings(sf);
      await saveOperationsSettings(ops, nextNum);
      await onRefresh();
      onNotify('Settings saved.', 'success');
    } catch (error) {
      onNotify(extractFriendlyErrorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  }

  function handleDownloadBackup() {
    const backup = {
      exportedAt: new Date().toISOString(),
      app: 'MS Glowing',
      counts: {
        products: products.length,
        orders: orders.length,
        customers: customers.length,
        couriers: couriers.length,
        waybillRanges: waybillRanges.length,
      },
      data: {
        products,
        orders,
        customers,
        couriers,
        waybillRanges,
        storefrontSettings: sf,
        operationsSettings: ops,
      },
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ms-glowing-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Backup JSON downloaded.', 'success');
  }

  if (section === 'couriers') {
    return (
      <div className="space-y-8">
        <div>
          <h2 className="text-xl font-semibold text-neutral-900">Couriers &amp; Waybill Ranges</h2>
          <p className="text-sm text-neutral-500 mt-1">
            Configure courier fees and sequential waybill ranges for automatic assignment.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Couriers */}
          <div className="bg-white border border-neutral-200 rounded-xl p-6 space-y-5">
            <h3 className="text-base font-semibold text-neutral-900">
              {editingCourierId ? 'Edit Courier Partner' : 'Courier Partners'}
            </h3>
            {isAdmin && (
              <form onSubmit={handleSaveCourier} className="space-y-3">
                <input
                  type="text"
                  required
                  value={courierName}
                  onChange={(e) => setCourierName(e.target.value)}
                  placeholder="Courier name (e.g. PromptXpress)"
                  className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
                />
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={courierPhone}
                    onChange={(e) => setCourierPhone(e.target.value)}
                    placeholder="Hotline (optional)"
                    className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
                  />
                  <input
                    type="number"
                    min={0}
                    value={courierCharge}
                    onChange={(e) => setCourierCharge(Number(e.target.value) || 0)}
                    placeholder="Fee (Rs)"
                    className="w-full px-3 py-2 text-sm tabular-nums border border-neutral-300 rounded-lg"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-neutral-900 text-white text-xs font-medium rounded-lg hover:bg-neutral-800 cursor-pointer"
                  >
                    {editingCourierId ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                    <span>{editingCourierId ? 'Update Courier' : 'Add Courier'}</span>
                  </button>
                  {editingCourierId && (
                    <button
                      type="button"
                      onClick={resetCourierForm}
                      className="inline-flex items-center gap-1 px-3 py-2 border border-neutral-300 text-neutral-700 text-xs font-medium rounded-lg hover:bg-neutral-50 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Cancel</span>
                    </button>
                  )}
                </div>
              </form>
            )}
            <div className="divide-y divide-neutral-100">
              {couriers.map((c) => (
                <div
                  key={c.id}
                  className={`py-3 flex items-center justify-between gap-2 text-sm rounded-lg ${
                    editingCourierId === c.id ? 'bg-amber-50 px-2 -mx-2' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-medium text-neutral-900 truncate">{c.name}</p>
                    <p className="text-xs text-neutral-500 tabular-nums">
                      {c.phone || 'No hotline'} · {formatRs(c.charge)}
                    </p>
                  </div>
                  {isAdmin && (
                    <div className="flex items-center gap-1 shrink-0">
                      {confirmDeleteCourierId === c.id ? (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteCourier(c.id);
                              setConfirmDeleteCourierId(null);
                              if (editingCourierId === c.id) resetCourierForm();
                              await onRefresh();
                              onNotify('Courier removed.', 'info');
                            }}
                            className="px-2.5 py-1 text-xs font-medium bg-rose-700 text-white rounded-md hover:bg-rose-800 cursor-pointer"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCourierId(null)}
                            className="px-2 py-1 text-xs font-medium border border-neutral-300 bg-white text-neutral-700 rounded-md hover:bg-neutral-50 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => startEditCourier(c)}
                            aria-label={`Edit ${c.name}`}
                            title="Edit courier"
                            className="p-1.5 text-neutral-600 hover:bg-neutral-100 rounded-lg cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCourierId(c.id)}
                            aria-label={`Delete ${c.name}`}
                            title="Delete courier"
                            className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              ))}
              {couriers.length === 0 && (
                <p className="text-xs text-neutral-500 py-4">No courier partners added yet.</p>
              )}
            </div>
          </div>

          {/* Waybill Ranges */}
          <div className="bg-white border border-neutral-200 rounded-xl p-6 space-y-5">
            <h3 className="text-base font-semibold text-neutral-900">
              {editingRangeId ? 'Edit Waybill Range' : 'Waybill Ranges'}
            </h3>
            {isAdmin && (
              <form onSubmit={handleSaveRange} className="space-y-3">
                <input
                  type="text"
                  required
                  value={rangeLabel}
                  onChange={(e) => setRangeLabel(e.target.value)}
                  placeholder="Label (e.g. Prompt Batch Jan)"
                  className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
                />
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    value={rangeStart}
                    onChange={(e) => setRangeStart(e.target.value)}
                    placeholder="Start (e.g. PX10001)"
                    className="w-full px-3 py-2 text-sm font-mono border border-neutral-300 rounded-lg"
                  />
                  <input
                    type="text"
                    required
                    value={rangeEnd}
                    onChange={(e) => setRangeEnd(e.target.value)}
                    placeholder="End (e.g. PX10500)"
                    className="w-full px-3 py-2 text-sm font-mono border border-neutral-300 rounded-lg"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-neutral-900 text-white text-xs font-medium rounded-lg hover:bg-neutral-800 cursor-pointer"
                  >
                    {editingRangeId ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                    <span>{editingRangeId ? 'Update Range' : 'Add Range'}</span>
                  </button>
                  {editingRangeId && (
                    <button
                      type="button"
                      onClick={resetRangeForm}
                      className="inline-flex items-center gap-1 px-3 py-2 border border-neutral-300 text-neutral-700 text-xs font-medium rounded-lg hover:bg-neutral-50 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Cancel</span>
                    </button>
                  )}
                </div>
              </form>
            )}
            <div className="divide-y divide-neutral-100">
              {waybillRanges.map((r) => {
                const usedCodes = orders.map((o) => o.waybillId).filter(Boolean);
                const stats = computeRangeStats(r.startCode, r.endCode, usedCodes);
                return (
                  <div
                    key={r.id}
                    className={`py-3 flex items-center justify-between gap-3 text-sm rounded-lg ${
                      editingRangeId === r.id ? 'bg-amber-50 px-2 -mx-2' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-neutral-900">{r.label}</p>
                      <p className="text-xs font-mono text-neutral-500">
                        {r.startCode} → {r.endCode}
                      </p>
                      <p className="text-[11px] tabular-nums mt-0.5 text-neutral-600">
                        Next:{' '}
                        <span className="font-mono font-semibold text-emerald-700">
                          {stats.next || 'Exhausted'}
                        </span>
                        {' · '}
                        {stats.remaining} left ({stats.used}/{stats.total} used)
                      </p>
                    </div>
                    {isAdmin && (
                      <div className="flex items-center gap-1 shrink-0">
                        {confirmDeleteRangeId === r.id ? (
                          <>
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteWaybillRange(r.id);
                                setConfirmDeleteRangeId(null);
                                if (editingRangeId === r.id) resetRangeForm();
                                await onRefresh();
                                onNotify('Waybill range deleted.', 'info');
                              }}
                              className="px-2.5 py-1 text-xs font-medium bg-rose-700 text-white rounded-md hover:bg-rose-800 cursor-pointer"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteRangeId(null)}
                              className="px-2 py-1 text-xs font-medium border border-neutral-300 bg-white text-neutral-700 rounded-md hover:bg-neutral-50 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => startEditRange(r)}
                              aria-label={`Edit ${r.label}`}
                              title="Edit range"
                              className="p-1.5 text-neutral-600 hover:bg-neutral-100 rounded-lg cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteRangeId(r.id)}
                              aria-label={`Delete ${r.label}`}
                              title="Delete range"
                              className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              {waybillRanges.length === 0 && (
                <p className="text-xs text-neutral-500 py-4">
                  No waybill ranges yet. Add your courier book (e.g. PX10001 → PX10500) so new orders, detail panels, and batch Ready modals auto-fill waybill numbers automatically.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (section === 'customers') {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-xl font-semibold text-neutral-900">Customers</h2>
          <p className="text-sm text-neutral-500 mt-1">
            Repeat customer directory saved automatically when orders are approved or created.
          </p>
        </div>
        <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-neutral-50 border-b border-neutral-200 text-xs text-neutral-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Name</th>
                  <th className="px-4 py-3 font-medium">Phone</th>
                  <th className="px-4 py-3 font-medium">Address</th>
                  <th className="px-4 py-3 font-medium text-right">Orders</th>
                  <th className="px-4 py-3 font-medium text-right">Contact</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {customers.map((c) => (
                  <tr key={c.id} className="hover:bg-neutral-50">
                    <td className="px-4 py-3 font-medium text-neutral-900">{c.name}</td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-neutral-700">
                      {c.phone}
                    </td>
                    <td className="px-4 py-3 text-xs text-neutral-600 max-w-xs truncate">
                      {c.address}
                      {c.city ? `, ${c.city}` : ''}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-neutral-900">
                      {c.orderCount}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <a
                        href={buildWhatsAppUrl(c.phone, `Hi ${c.name}, `)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </a>
                    </td>
                  </tr>
                ))}
                {customers.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-12 text-center text-neutral-500">
                      No saved customers yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (section === 'team') {
    return (
      <div className="space-y-8">
        <div>
          <h2 className="text-xl font-semibold text-neutral-900">Team Access &amp; Audit Logs</h2>
          <p className="text-sm text-neutral-500 mt-1">
            Add any Gmail / Google account below as <strong>Admin</strong> (full access) or <strong>Staff</strong> (orders &amp; courier export only). Added users can sign in immediately with Google.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-neutral-200 rounded-xl p-6 space-y-5">
            <h3 className="text-base font-semibold text-neutral-900">Authorized Accounts</h3>
            <form onSubmit={handleAddStaff} className="space-y-3">
              <input
                type="email"
                required
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                placeholder="Google email address"
                className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  placeholder="Full name"
                  className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
                />
                <select
                  value={staffRole}
                  onChange={(e) => setStaffRole(e.target.value as StaffRoleType)}
                  className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg"
                >
                  <option value="staff">Staff (Orders &amp; Export)</option>
                  <option value="admin">Admin (Full Access)</option>
                </select>
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-neutral-900 text-white text-xs font-medium rounded-lg hover:bg-neutral-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Grant Access</span>
              </button>
            </form>

            <div className="divide-y divide-neutral-100">
              {staffRoles.map((r) => (
                <div key={r.id} className="py-3 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-medium text-neutral-900">{r.fullName}</p>
                    <p className="text-xs text-neutral-500">
                      {r.email} · {r.role === 'admin' ? 'Admin' : 'Staff'}
                    </p>
                  </div>
                  {confirmDeleteStaffId === r.id ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteStaffRole(r.id, r.email);
                          setConfirmDeleteStaffId(null);
                          await onRefresh();
                          onNotify('Access revoked.', 'info');
                        }}
                        className="px-2.5 py-1 text-xs font-medium bg-rose-700 text-white rounded-md hover:bg-rose-800 cursor-pointer"
                      >
                        Remove
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteStaffId(null)}
                        className="px-2 py-1 text-xs font-medium border border-neutral-300 bg-white text-neutral-700 rounded-md hover:bg-neutral-50 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteStaffId(r.id)}
                      aria-label={`Revoke ${r.email}`}
                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
              {staffRoles.length === 0 && (
                <p className="text-xs text-neutral-500 py-4">
                  Only the primary owner account currently has admin access.
                </p>
              )}
            </div>
          </div>

          <div className="bg-white border border-neutral-200 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-neutral-900">Recent Activity Logs</h3>
            <div className="divide-y divide-neutral-100 max-h-[420px] overflow-y-auto">
              {activityLogs.map((log) => (
                <div key={log.id} className="py-2.5 text-xs">
                  <div className="flex justify-between gap-2 text-neutral-900 font-medium">
                    <span>{log.action}</span>
                    <span className="text-neutral-400 font-normal">
                      {formatDateTime(log.createdAt)}
                    </span>
                  </div>
                  <p className="text-neutral-600 mt-0.5">
                    {log.actorEmail} — {log.details}
                  </p>
                </div>
              ))}
              {activityLogs.length === 0 && (
                <p className="text-xs text-neutral-500 py-4">No activity recorded yet.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-neutral-900">Settings &amp; Backup</h2>
          <p className="text-sm text-neutral-500 mt-1">
            Configure storefront contact info, default delivery fees, order numbering, and WhatsApp message templates.
          </p>
        </div>
        <button
          type="button"
          onClick={handleDownloadBackup}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium border border-neutral-300 bg-white rounded-lg hover:bg-neutral-50 cursor-pointer whitespace-nowrap"
        >
          <Download className="w-4 h-4" />
          <span>Download JSON Backup</span>
        </button>
      </div>

      <form onSubmit={handleSaveSettings} className="space-y-6">
        <div className="bg-white border border-neutral-200 rounded-xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-neutral-900">Storefront Details</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">Shop Name</label>
              <input
                type="text"
                value={sf.shopName}
                onChange={(e) => setSf({ ...sf, shopName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">
                WhatsApp Number (with 94)
              </label>
              <input
                type="text"
                value={sf.whatsappNumber}
                onChange={(e) => setSf({ ...sf, whatsappNumber: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-neutral-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">
                Default Storefront Delivery Fee (Rs)
              </label>
              <input
                type="number"
                min={0}
                value={sf.defaultDeliveryFee}
                onChange={(e) => setSf({ ...sf, defaultDeliveryFee: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2 text-sm tabular-nums border border-neutral-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">
                Facebook Page URL
              </label>
              <input
                type="url"
                value={sf.facebookUrl}
                onChange={(e) => setSf({ ...sf, facebookUrl: e.target.value })}
                placeholder="https://facebook.com/..."
                className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-neutral-600 mb-1">
              Hero Delivery Line
            </label>
            <input
              type="text"
              value={sf.deliveryNote}
              onChange={(e) => setSf({ ...sf, deliveryNote: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
            />
          </div>

          <div className="pt-2 border-t border-neutral-100 space-y-2">
            <label className="block text-xs font-medium text-neutral-700">
              How should bag colors appear on the website?
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setSf({ ...sf, showColorsAsCards: true })}
                className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                  sf.showColorsAsCards !== false
                    ? 'border-neutral-900 bg-neutral-900 text-white'
                    : 'border-neutral-200 bg-[#faf8f5] text-neutral-800 hover:border-neutral-400'
                }`}
              >
                <p className="text-xs font-semibold">Separate Card Per Color</p>
                <p
                  className={`text-[11px] mt-0.5 ${
                    sf.showColorsAsCards !== false ? 'text-neutral-300' : 'text-neutral-500'
                  }`}
                >
                  Shows Black, White &amp; Pink as 3 separate cards so the shop looks full.
                </p>
              </button>
              <button
                type="button"
                onClick={() => setSf({ ...sf, showColorsAsCards: false })}
                className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                  sf.showColorsAsCards === false
                    ? 'border-neutral-900 bg-neutral-900 text-white'
                    : 'border-neutral-200 bg-[#faf8f5] text-neutral-800 hover:border-neutral-400'
                }`}
              >
                <p className="text-xs font-semibold">Grouped (1 Card Per Bag)</p>
                <p
                  className={`text-[11px] mt-0.5 ${
                    sf.showColorsAsCards === false ? 'text-neutral-300' : 'text-neutral-500'
                  }`}
                >
                  Shows 1 card with color dots underneath. Best when you have many bags.
                </p>
              </button>
            </div>
          </div>
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-neutral-900">Order &amp; Courier Defaults</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">Order Prefix</label>
              <input
                type="text"
                value={ops.orderPrefix}
                onChange={(e) => setOps({ ...ops, orderPrefix: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-neutral-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">
                Next Sequence #
              </label>
              <input
                type="number"
                min={1}
                value={nextNum}
                onChange={(e) => setNextNum(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-neutral-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">
                Default Courier
              </label>
              <select
                value={ops.defaultCourier}
                onChange={(e) => {
                  const selectedName = e.target.value;
                  const matched = couriers.find((c) => c.name === selectedName);
                  setOps({
                    ...ops,
                    defaultCourier: selectedName,
                    defaultCourierCharge: matched ? matched.charge : ops.defaultCourierCharge,
                  });
                }}
                className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:border-neutral-900"
              >
                <option value="">-- Select Courier Partner --</option>
                {ops.defaultCourier &&
                  !couriers.some((c) => c.name === ops.defaultCourier) && (
                    <option value={ops.defaultCourier}>
                      {ops.defaultCourier} (Current)
                    </option>
                  )}
                {couriers.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name} ({formatRs(c.charge)})
                  </option>
                ))}
              </select>
              {couriers.length === 0 && (
                <p className="text-[11px] text-amber-700 mt-1">
                  Add courier partners under Waybill &amp; Couriers first.
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">
                Default Extra Charge
              </label>
              <input
                type="number"
                min={0}
                value={ops.defaultExtraCharge}
                onChange={(e) => setOps({ ...ops, defaultExtraCharge: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2 text-sm tabular-nums border border-neutral-300 rounded-lg"
              />
            </div>
          </div>
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-neutral-900">WhatsApp Message Templates</h3>
          <p className="text-xs text-neutral-500">
            Available placeholders: {'{name}'}, {'{order_number}'}, {'{description}'}, {'{qty}'}, {'{cod}'}, {'{waybill}'}, {'{courier}'}, {'{shop}'}
          </p>
          <div>
            <label className="block text-xs font-medium text-neutral-600 mb-1">Confirm Order</label>
            <textarea
              rows={2}
              value={ops.confirmTemplate}
              onChange={(e) => setOps({ ...ops, confirmTemplate: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-neutral-600 mb-1">Dispatched</label>
            <textarea
              rows={2}
              value={ops.dispatchTemplate}
              onChange={(e) => setOps({ ...ops, dispatchTemplate: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-neutral-600 mb-1">Delivered</label>
            <textarea
              rows={2}
              value={ops.deliveredTemplate}
              onChange={(e) => setOps({ ...ops, deliveredTemplate: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
            />
          </div>
        </div>

        {/* SMS Gateway (Text.lk) Settings */}
        <div className="bg-white border border-neutral-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-neutral-900">SMS Gateway (Text.lk)</h3>
              <p className="text-xs text-neutral-500 mt-0.5">
                Keep your Text.lk API token strictly inside your Cloudflare Worker secret — never paste API tokens here.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-neutral-800 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={Boolean(ops.smsEnabled)}
                onChange={(e) => setOps({ ...ops, smsEnabled: e.target.checked })}
                className="w-4 h-4 accent-sky-700"
              />
              <span>Enable Gateway SMS</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-neutral-600 mb-1">
                HTTPS SMS Proxy URL (Cloudflare Worker)
              </label>
              <input
                type="url"
                value={ops.smsProxyUrl || ''}
                onChange={(e) => setOps({ ...ops, smsProxyUrl: e.target.value })}
                placeholder="https://ms-glowing-sms.your-name.workers.dev"
                className="w-full px-3 py-2 text-sm font-mono border border-neutral-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">
                Sender ID (max 11 chars)
              </label>
              <input
                type="text"
                maxLength={11}
                value={ops.smsSenderId || 'TextLKDemo'}
                onChange={(e) => setOps({ ...ops, smsSenderId: e.target.value })}
                placeholder="TextLKDemo"
                className="w-full px-3 py-2 text-sm font-mono border border-neutral-300 rounded-lg"
              />
            </div>
          </div>

          <p className="text-xs text-neutral-500">
            SMS templates (keep under 160 characters to use just 1 SMS credit). Placeholders: {'{name}'}, {'{order_number}'}, {'{waybill}'}, {'{courier}'}, {'{cod}'}, {'{shop}'}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex justify-between mb-1">
                <label className="text-xs font-medium text-neutral-600">SMS · Confirm Order</label>
                <span className="text-[11px] text-neutral-400 tabular-nums">
                  {(ops.smsConfirmTemplate || '').length}/160
                </span>
              </div>
              <textarea
                rows={2}
                maxLength={320}
                value={ops.smsConfirmTemplate || ''}
                onChange={(e) => setOps({ ...ops, smsConfirmTemplate: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg"
              />
            </div>
            <div>
              <div className="flex justify-between mb-1">
                <label className="text-xs font-medium text-neutral-600">SMS · Ready + Waybill</label>
                <span className="text-[11px] text-neutral-400 tabular-nums">
                  {(ops.smsReadyTemplate || '').length}/160
                </span>
              </div>
              <textarea
                rows={2}
                maxLength={320}
                value={ops.smsReadyTemplate || ''}
                onChange={(e) => setOps({ ...ops, smsReadyTemplate: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg"
              />
            </div>
            <div>
              <div className="flex justify-between mb-1">
                <label className="text-xs font-medium text-neutral-600">SMS · Dispatched</label>
                <span className="text-[11px] text-neutral-400 tabular-nums">
                  {(ops.smsDispatchTemplate || '').length}/160
                </span>
              </div>
              <textarea
                rows={2}
                maxLength={320}
                value={ops.smsDispatchTemplate || ''}
                onChange={(e) => setOps({ ...ops, smsDispatchTemplate: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg"
              />
            </div>
            <div>
              <div className="flex justify-between mb-1">
                <label className="text-xs font-medium text-neutral-600">SMS · Delivered</label>
                <span className="text-[11px] text-neutral-400 tabular-nums">
                  {(ops.smsDeliveredTemplate || '').length}/160
                </span>
              </div>
              <textarea
                rows={2}
                maxLength={320}
                value={ops.smsDeliveredTemplate || ''}
                onChange={(e) => setOps({ ...ops, smsDeliveredTemplate: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 bg-neutral-900 text-white text-sm font-medium rounded-lg hover:bg-neutral-800 disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save All Settings'}
          </button>
        </div>
      </form>

      {/* Safe Database Cleanup (Launch Fresh) */}
      <div className="bg-white border border-rose-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-700 shrink-0 mt-0.5">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-neutral-900">
              Clear Test / Dummy Data (Fresh Start)
            </h3>
            <p className="text-xs text-neutral-600 mt-0.5 leading-relaxed">
              Delete selected test records before launching your business. Admin/Staff logins, shop name, WhatsApp number, Facebook link, and message templates are always kept safe. Download a JSON backup above first if needed.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm">
          <label className="flex items-center gap-2.5 p-3 rounded-lg border border-neutral-200 bg-neutral-50/70 cursor-pointer">
            <input
              type="checkbox"
              checked={clearOrders}
              onChange={(e) => setClearOrders(e.target.checked)}
              className="w-4 h-4 accent-rose-700"
            />
            <span className="text-xs font-medium text-neutral-800">
              Orders &amp; Tracking ({orders.length})
            </span>
          </label>
          <label className="flex items-center gap-2.5 p-3 rounded-lg border border-neutral-200 bg-neutral-50/70 cursor-pointer">
            <input
              type="checkbox"
              checked={clearCustomers}
              onChange={(e) => setClearCustomers(e.target.checked)}
              className="w-4 h-4 accent-rose-700"
            />
            <span className="text-xs font-medium text-neutral-800">
              Saved Customers ({customers.length})
            </span>
          </label>
          <label className="flex items-center gap-2.5 p-3 rounded-lg border border-neutral-200 bg-neutral-50/70 cursor-pointer">
            <input
              type="checkbox"
              checked={clearProducts}
              onChange={(e) => setClearProducts(e.target.checked)}
              className="w-4 h-4 accent-rose-700"
            />
            <span className="text-xs font-medium text-neutral-800">
              Products &amp; Stock ({products.length})
            </span>
          </label>
          <label className="flex items-center gap-2.5 p-3 rounded-lg border border-neutral-200 bg-neutral-50/70 cursor-pointer">
            <input
              type="checkbox"
              checked={clearCouriersRanges}
              onChange={(e) => setClearCouriersRanges(e.target.checked)}
              className="w-4 h-4 accent-rose-700"
            />
            <span className="text-xs font-medium text-neutral-800">
              Couriers ({couriers.length}) &amp; Waybill Ranges ({waybillRanges.length})
            </span>
          </label>
          <label className="flex items-center gap-2.5 p-3 rounded-lg border border-neutral-200 bg-neutral-50/70 cursor-pointer sm:col-span-2">
            <input
              type="checkbox"
              checked={resetCounter}
              onChange={(e) => setResetCounter(e.target.checked)}
              className="w-4 h-4 accent-rose-700"
            />
            <span className="text-xs font-medium text-neutral-800">
              Reset next order number back to 1001
            </span>
          </label>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
          <input
            type="text"
            value={clearConfirmText}
            onChange={(e) => setClearConfirmText(e.target.value)}
            placeholder="Type CLEAR to confirm"
            aria-label="Type CLEAR to confirm database reset"
            className="w-full sm:w-56 px-3.5 py-2 text-sm font-mono uppercase border border-rose-300 rounded-lg focus:outline-none focus:border-rose-700"
          />
          <button
            type="button"
            disabled={
              clearingDb ||
              clearConfirmText.trim().toUpperCase() !== 'CLEAR' ||
              (!clearOrders &&
                !clearCustomers &&
                !clearProducts &&
                !clearCouriersRanges &&
                !resetCounter)
            }
            onClick={async () => {
              setClearingDb(true);
              try {
                const res = await clearDatabaseData({
                  orders: clearOrders,
                  customers: clearCustomers,
                  products: clearProducts,
                  couriersAndRanges: clearCouriersRanges,
                  resetOrderCounter: resetCounter,
                });
                setClearConfirmText('');
                await onRefresh();
                onNotify(
                  `Cleared: ${res.ordersDeleted} orders, ${res.customersDeleted} customers, ${res.productsDeleted} products, ${res.couriersDeleted} couriers, ${res.rangesDeleted} ranges.`,
                  'success'
                );
              } catch (error) {
                onNotify(extractFriendlyErrorMessage(error), 'error');
              } finally {
                setClearingDb(false);
              }
            }}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-rose-700 text-white text-xs font-semibold rounded-lg hover:bg-rose-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-4 h-4" />
            <span>{clearingDb ? 'Clearing...' : 'Clear Selected Data'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
