import React, {useMemo, useState} from 'react';
import {Printer, RotateCcw, Search} from 'lucide-react';
import type {AuditLog, TransactionRecord} from '../types/pos';
import {formatDateTime, rp} from '../utils/format';
import {Modal} from './Modal';

interface HistoryViewProps {
  transactions: TransactionRecord[];
  auditLogs: AuditLog[];
  onReprint: (trx: TransactionRecord) => void;
  onVoid: (trxId: string, reason: string) => boolean;
  onNotify: (msg: string, tone?: 'default' | 'error' | 'success') => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  transactions,
  auditLogs,
  onReprint,
  onVoid,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PAID' | 'VOID'>('ALL');
  const [voidTarget, setVoidTarget] = useState<TransactionRecord | null>(null);
  const [voidReason, setVoidReason] = useState('');

  const filteredTrxs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((t) => {
      const matchStatus = statusFilter === 'ALL' || t.status === statusFilter;
      const matchQ =
        !q ||
        t.invoiceNo.toLowerCase().includes(q) ||
        t.cashierName.toLowerCase().includes(q) ||
        t.items.some((i) => i.name.toLowerCase().includes(q));
      return matchStatus && matchQ;
    });
  }, [search, statusFilter, transactions]);

  const handleConfirmVoid = () => {
    if (!voidTarget) return;
    if (!voidReason.trim()) {
      onNotify('Alasan void wajib diisi agar tercatat di log audit.', 'error');
      return;
    }
    const ok = onVoid(voidTarget.id, voidReason);
    if (ok) {
      onNotify(`Transaksi ${voidTarget.invoiceNo} di-void dan stok dikembalikan.`, 'success');
      setVoidTarget(null);
      setVoidReason('');
    }
  };

  return (
    <div className="space-y-6">
      <section className="surface-card rounded-2xl p-6">
        <div className="flex flex-col gap-3 border-b border-stone-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-xl font-semibold text-stone-900">Riwayat Transaksi</h2>
            <p className="text-xs text-stone-500 tabular-nums">
              Total {transactions.length} transaksi tercatat
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(
                [
                  {id: 'ALL', label: 'Semua'},
                  {id: 'PAID', label: 'Sukses'},
                  {id: 'VOID', label: 'Void'},
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`min-h-[34px] whitespace-nowrap rounded-md px-3 text-xs font-semibold ${
                    statusFilter === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari invoice / menu..."
                className="min-h-[38px] w-48 rounded-lg border border-slate-200 bg-white pr-3 pl-8 text-xs focus:border-red-700 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {filteredTrxs.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            Belum ada transaksi yang sesuai filter.
          </p>
        ) : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 pr-4 font-semibold">Invoice</th>
                  <th className="py-2.5 pr-4 font-semibold">Waktu &amp; Kasir</th>
                  <th className="py-2.5 pr-4 font-semibold">Item</th>
                  <th className="py-2.5 pr-4 font-semibold">Metode</th>
                  <th className="py-2.5 pr-4 text-right font-semibold">Total</th>
                  <th className="py-2.5 pr-4 font-semibold">Status</th>
                  <th className="py-2.5 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTrxs.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4">
                      <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {t.invoiceNo}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {t.orderType === 'TAKEAWAY' ? 'Takeaway' : 'Dine-In'}
                      </div>
                    </td>
                    <td className="py-3 pr-4">
                      <div className="text-xs font-medium text-slate-800">{t.cashierName}</div>
                      <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {formatDateTime(t.createdAt)}
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-700">
                      {t.items.map((i) => `${i.name} (${i.variantName}) x${i.qty}`).join(', ')}
                    </td>
                    <td className="py-3 pr-4 text-xs font-medium text-slate-700">
                      {t.paymentMethod}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono text-sm font-bold text-slate-900 tabular-nums">
                      {rp(t.total)}
                    </td>
                    <td className="py-3 pr-4 text-xs">
                      <span
                        className={`font-semibold ${
                          t.status === 'PAID' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {t.status === 'PAID' ? 'Lunas' : 'Void'}
                      </span>
                      {t.voidReason ? (
                        <div className="mt-0.5 text-[11px] text-slate-500">{t.voidReason}</div>
                      ) : null}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onReprint(t)}
                          className="inline-flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Struk
                        </button>
                        {t.status === 'PAID' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setVoidReason('');
                              setVoidTarget(t);
                            }}
                            className="inline-flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-md border border-red-200 bg-white px-2.5 text-xs font-medium text-red-700 hover:bg-red-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Void
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="surface-card rounded-2xl p-6">
        <h2 className="font-display text-lg font-semibold text-stone-900">Log Aktivitas Penting</h2>
        <p className="mt-0.5 text-xs text-stone-500">
          Catatan void, perubahan harga, opname stok, serta buka/tutup shift
        </p>
        {auditLogs.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500">Belum ada aktivitas tercatat.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-4 font-semibold">Waktu</th>
                  <th className="py-2 pr-4 font-semibold">Pengguna</th>
                  <th className="py-2 pr-4 font-semibold">Aksi</th>
                  <th className="py-2 font-semibold">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.slice(0, 40).map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pr-4 font-mono text-slate-500 tabular-nums">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="py-2.5 pr-4 font-medium text-slate-800">{log.userName}</td>
                    <td className="py-2.5 pr-4 font-semibold text-slate-700">
                      {log.action.replace(/_/g, ' ')}
                    </td>
                    <td className="py-2.5 text-slate-600">{log.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {voidTarget ? (
        <Modal
          title={`Void Transaksi ${voidTarget.invoiceNo}`}
          subtitle="Data tetap tersimpan di log dan stok otomatis dikembalikan"
          onClose={() => setVoidTarget(null)}
          maxWidthClass="max-w-sm"
        >
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Anda akan membatalkan transaksi senilai{' '}
              <strong className="font-mono text-slate-900 tabular-nums">
                {rp(voidTarget.total)}
              </strong>{' '}
              ({voidTarget.paymentMethod}).
            </p>
            <div>
              <label htmlFor="void-reason" className="block text-xs font-semibold text-slate-600">
                Alasan Void (Wajib)
              </label>
              <input
                id="void-reason"
                type="text"
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="Contoh: Salah pilih varian / pembeli batal"
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-red-700 focus:outline-none focus:ring-2 focus:ring-red-100"
              />
            </div>
            <button
              type="button"
              onClick={handleConfirmVoid}
              className="flex min-h-[46px] w-full items-center justify-center rounded-xl bg-red-700 text-sm font-bold text-white hover:bg-red-800"
            >
              Konfirmasi Void Transaksi
            </button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
};
