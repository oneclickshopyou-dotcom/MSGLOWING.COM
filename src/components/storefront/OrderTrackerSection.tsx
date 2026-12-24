import React, { useState } from 'react';
import { Search, Package } from 'lucide-react';
import { fetchOrderTracking } from '../../lib/firestoreService';
import { ORDER_STATUS_META, OrderTracking } from '../../types';
import { formatDateTime } from '../../utils/formatters';

export function OrderTrackerSection() {
  const [queryNum, setQueryNum] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<OrderTracking | null>(null);
  const [searched, setSearched] = useState(false);

  async function handleTrack(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = queryNum.trim();
    if (!trimmed) return;
    setLoading(true);
    setSearched(true);
    try {
      const data = await fetchOrderTracking(trimmed);
      setResult(data);
    } catch {
      setResult(null);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section id="track" className="max-w-5xl mx-auto px-4 sm:px-6 py-14 sm:py-20 border-t border-[#e5dfd3]">
      <div className="max-w-xl mx-auto text-center">
        <p className="text-[11px] uppercase tracking-[0.2em] font-medium text-[#9a7420] mb-2">
          Delivery Status
        </p>
        <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl font-medium text-[#121110] mb-3 text-balance">
          Track Your Order
        </h2>
        <p className="text-sm text-neutral-600 mb-6 sm:mb-8 leading-relaxed">
          Enter your order reference number (for example, MS-1001 or MS-261223-XXXX) to view its current dispatch status.
        </p>

        <form onSubmit={handleTrack} className="flex flex-col sm:flex-row gap-2.5 sm:gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={queryNum}
              onChange={(e) => setQueryNum(e.target.value)}
              placeholder="Order reference number"
              aria-label="Order reference number"
              className="w-full pl-10 pr-4 py-3 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:border-neutral-900 font-mono uppercase"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="px-6 py-3 bg-neutral-900 text-white text-sm font-medium rounded-lg hover:bg-neutral-800 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loading ? 'Checking...' : 'Check Status'}
          </button>
        </form>

        {searched && !loading && (
          <div className="mt-6 text-left">
            {result ? (
              <div className="bg-white border border-neutral-200 rounded-xl p-6 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs text-neutral-500">Order Reference</p>
                    <p className="font-mono text-lg font-semibold text-neutral-900">
                      {result.orderNumber}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-neutral-900">
                    {ORDER_STATUS_META[result.status]?.label || result.status}
                  </span>
                </div>
                <div className="border-t border-neutral-100 pt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div>
                    <p className="text-xs text-neutral-500">Items ({result.totalQty})</p>
                    <p className="text-neutral-800 mt-0.5">{result.itemSummary}</p>
                  </div>
                  <div>
                    <p className="text-xs text-neutral-500">Courier &amp; Waybill</p>
                    <p className="text-neutral-800 mt-0.5 font-mono text-xs">
                      {result.courier || 'Pending assignment'}
                      {result.waybillId ? ` · ${result.waybillId}` : ''}
                    </p>
                  </div>
                </div>
                <p className="text-xs text-neutral-400">
                  Last updated: {formatDateTime(result.updatedAt)}
                </p>
              </div>
            ) : (
              <div className="bg-white border border-neutral-200 rounded-xl p-6 text-center text-sm text-neutral-500 flex flex-col items-center gap-2">
                <Package className="w-6 h-6 text-neutral-300" />
                <p>No order found with that reference number. Please double-check and try again.</p>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
