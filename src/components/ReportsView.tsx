import React, {useMemo, useState} from 'react';
import {BrainCircuit, ChevronDown, ChevronUp, Download, Loader2, Send} from 'lucide-react';
import type {
  CashMovement,
  PaymentMethod,
  Product,
  ShiftRecord,
  StoreSettings,
  TransactionRecord,
} from '../types/pos';
import {csvCell, downloadTextFile, rp, todayStr} from '../utils/format';

interface ReportsViewProps {
  transactions: TransactionRecord[];
  cashMovements: CashMovement[];
  shifts: ShiftRecord[];
  products: Product[];
  settings: StoreSettings;
  isOnline: boolean;
  authToken: string | null;
  onNotify: (msg: string, tone?: 'default' | 'error' | 'success') => void;
}

const ANALYSIS_PROMPTS = [
  'Menu mana yang paling menguntungkan dan mana yang perlu evaluasi harga/HPP?',
  'Bagaimana kesehatan kas laci dan pengeluaran operasional periode ini?',
  'Berikan saran strategi paket hemat dan stok harian untuk Dapur FM.',
];

export const ReportsView: React.FC<ReportsViewProps> = ({
  transactions,
  cashMovements,
  shifts,
  products,
  settings,
  isOnline,
  authToken,
  onNotify,
}) => {
  const [dateFrom, setDateFrom] = useState(todayStr());
  const [dateTo, setDateTo] = useState(todayStr());
  const [methodFilter, setMethodFilter] = useState<'ALL' | PaymentMethod>('ALL');
  const [shiftFilter, setShiftFilter] = useState<string>('ALL');
  const [deductMdr, setDeductMdr] = useState(true);

  const [question, setQuestion] = useState(ANALYSIS_PROMPTS[0]);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<{
    answer: string;
    thoughtSummary: string;
  } | null>(null);
  const [analysisError, setAnalysisError] = useState('');
  const [showThoughts, setShowThoughts] = useState(false);

  const filteredTrxs = useMemo(() => {
    return transactions.filter((t) => {
      if (t.status !== 'PAID') return false;
      const d = t.createdAt.slice(0, 10);
      const matchDate = d >= dateFrom && d <= dateTo;
      const matchMethod = methodFilter === 'ALL' || t.paymentMethod === methodFilter;
      const matchShift = shiftFilter === 'ALL' || t.shiftId === shiftFilter;
      return matchDate && matchMethod && matchShift;
    });
  }, [dateFrom, dateTo, methodFilter, shiftFilter, transactions]);

  const metrics = useMemo(() => {
    const gross = filteredTrxs.reduce((s, t) => s + t.subtotal, 0);
    const discount = filteredTrxs.reduce((s, t) => s + t.discountAmount, 0);
    const netSales = filteredTrxs.reduce((s, t) => s + t.total, 0);
    const totalMdr = filteredTrxs.reduce(
      (s, t) => s + (t.paymentMethod === 'QRIS' ? t.qrisFeeAmount || 0 : 0),
      0,
    );
    const revenueAfterMdr = deductMdr ? netSales - totalMdr : netSales;
    const hpp = filteredTrxs.reduce(
      (s, t) => s + t.items.reduce((acc, item) => acc + (item.hpp || 0) * item.qty, 0),
      0,
    );
    const grossProfit = revenueAfterMdr - hpp;
    const marginPct = revenueAfterMdr > 0 ? (grossProfit / revenueAfterMdr) * 100 : 0;
    const avgOrder = filteredTrxs.length > 0 ? Math.round(netSales / filteredTrxs.length) : 0;

    const byMethod: Record<PaymentMethod, number> = {CASH: 0, QRIS: 0, TRANSFER: 0};
    filteredTrxs.forEach((t) => {
      byMethod[t.paymentMethod] += t.total;
    });

    const prodMap: Record<string, {qty: number; rev: number; hpp: number}> = {};
    filteredTrxs.forEach((t) =>
      t.items.forEach((i) => {
        const key = `${i.name} (${i.variantName})`;
        if (!prodMap[key]) prodMap[key] = {qty: 0, rev: 0, hpp: 0};
        prodMap[key].qty += i.qty;
        prodMap[key].rev += i.qty * i.price;
        prodMap[key].hpp += i.qty * (i.hpp || 0);
      }),
    );
    const topProducts = Object.entries(prodMap)
      .map(([label, val]) => ({label, ...val, profit: val.rev - val.hpp}))
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 8);

    const periodCashMoves = cashMovements.filter((m) => {
      const d = m.createdAt.slice(0, 10);
      const matchDate = d >= dateFrom && d <= dateTo;
      const matchShift = shiftFilter === 'ALL' || m.shiftId === shiftFilter;
      return matchDate && matchShift;
    });
    const totalCashOut = periodCashMoves
      .filter((m) => m.type === 'OUT')
      .reduce((s, m) => s + m.amount, 0);
    const totalCashIn = periodCashMoves
      .filter((m) => m.type === 'IN')
      .reduce((s, m) => s + m.amount, 0);

    return {
      gross,
      discount,
      netSales,
      totalMdr,
      revenueAfterMdr,
      hpp,
      grossProfit,
      marginPct,
      avgOrder,
      byMethod,
      topProducts,
      totalCashOut,
      totalCashIn,
      cashOutDetails: periodCashMoves.filter((m) => m.type === 'OUT').slice(0, 10),
    };
  }, [cashMovements, dateFrom, dateTo, deductMdr, filteredTrxs, shiftFilter]);

  const handleExportCSV = () => {
    if (filteredTrxs.length === 0) {
      onNotify('Tidak ada transaksi untuk diekspor pada periode ini.', 'error');
      return;
    }
    const headers = [
      'No Invoice',
      'Tanggal',
      'Kasir',
      'Tipe',
      'Metode',
      'Subtotal',
      'Diskon',
      'Potongan MDR',
      'Total',
      'Detail Item',
    ];
    const rows = filteredTrxs.map((t) => [
      csvCell(t.invoiceNo),
      csvCell(t.createdAt),
      csvCell(t.cashierName),
      csvCell(t.orderType),
      csvCell(t.paymentMethod),
      csvCell(t.subtotal),
      csvCell(t.discountAmount),
      csvCell(t.qrisFeeAmount || 0),
      csvCell(t.total),
      csvCell(t.items.map((i) => `${i.name} (${i.variantName}) x${i.qty}`).join('; ')),
    ]);
    const csvContent = [headers.map(csvCell).join(','), ...rows.map((r) => r.join(','))].join('\n');
    downloadTextFile(
      `laporan-dapur-fm-${dateFrom}-sd-${dateTo}.csv`,
      '\uFEFF' + csvContent,
      'text/csv;charset=utf-8;',
    );
    onNotify('Laporan CSV berhasil diunduh.', 'success');
  };

  const handleRunAnalysis = async () => {
    if (!isOnline) {
      setAnalysisError('Anda sedang offline. Analisis cerdas membutuhkan koneksi internet.');
      return;
    }
    if (!question.trim()) {
      setAnalysisError('Tulis pertanyaan bisnis terlebih dahulu.');
      return;
    }

    setAnalyzing(true);
    setAnalysisError('');
    setAnalysisResult(null);

    const summaryPayload = {
      periode: `${dateFrom} s/d ${dateTo}`,
      pengaturan: {
        toko: settings.storeName,
        mdrQrisPersen: settings.qrisMdrPercent,
      },
      ringkasanKeuangan: {
        jumlahTransaksiSukses: filteredTrxs.length,
        omzetKotor: metrics.gross,
        totalDiskon: metrics.discount,
        omzetBersih: metrics.netSales,
        potonganMdrQris: metrics.totalMdr,
        totalHpp: metrics.hpp,
        estimasiLabaKotor: metrics.grossProfit,
        marginPersen: Number(metrics.marginPct.toFixed(1)),
        rataRataTransaksi: metrics.avgOrder,
        metodePembayaran: metrics.byMethod,
        kasMasukLaci: metrics.totalCashIn,
        kasKeluarLaci: metrics.totalCashOut,
        catatanKasKeluar: metrics.cashOutDetails.map((m) => ({
          nominal: m.amount,
          alasan: m.reason,
        })),
      },
      produkTerlaris: metrics.topProducts,
      katalogMargin: products.map((p) => ({
        nama: p.name,
        stok: p.isBundle ? 'paket' : `${p.stockQty} ${p.unitLabel}`,
        varian: p.variants.map((v) => ({
          nama: v.name,
          harga: v.price,
          hpp: v.hpp,
          margin: v.price - v.hpp,
        })),
      })),
      voidTransaksiPeriode: transactions
        .filter((t) => t.status === 'VOID' && t.createdAt.slice(0, 10) >= dateFrom && t.createdAt.slice(0, 10) <= dateTo)
        .map((t) => ({invoice: t.invoiceNo, total: t.total, alasan: t.voidReason})),
      selisihShiftTutup: shifts
        .filter((s) => s.status === 'CLOSED')
        .slice(0, 5)
        .map((s) => ({kasir: s.cashierName, omzet: s.totalSales, selisih: s.difference})),
    };

    try {
      const headers: Record<string, string> = {'Content-Type': 'application/json'};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers,
        body: JSON.stringify({question: question.trim(), summary: summaryPayload}),
      });
      const data = await res.json();
      if (!res.ok) {
        setAnalysisError(data?.error || 'Gagal menjalankan analisis.');
      } else {
        setAnalysisResult({
          answer: data.answer || '',
          thoughtSummary: data.thoughtSummary || '',
        });
      }
    } catch {
      setAnalysisError('Tidak dapat terhubung ke server analisis. Periksa koneksi Anda.');
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="surface-card rounded-2xl p-6">
        <div className="flex flex-col gap-3 border-b border-stone-100 pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-xl font-semibold text-stone-900">
              Ringkasan Keuangan
            </h2>
            <p className="text-xs text-stone-500">
              Omzet, laba kotor (HPP), rincian metode bayar, dan arus kas keluar
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-teal-800 px-4 text-xs font-semibold text-white transition-colors hover:bg-teal-900"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
        </div>

        {/* Filters */}
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="rep-from" className="block text-[11px] font-semibold text-slate-500">
              Dari Tanggal
            </label>
            <input
              id="rep-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="mt-1 min-h-[40px] rounded-lg border border-slate-200 px-3 font-mono text-xs"
            />
          </div>
          <div>
            <label htmlFor="rep-to" className="block text-[11px] font-semibold text-slate-500">
              Sampai Tanggal
            </label>
            <input
              id="rep-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="mt-1 min-h-[40px] rounded-lg border border-slate-200 px-3 font-mono text-xs"
            />
          </div>
          <div>
            <label htmlFor="rep-method" className="block text-[11px] font-semibold text-slate-500">
              Metode Bayar
            </label>
            <select
              id="rep-method"
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value as 'ALL' | PaymentMethod)}
              className="mt-1 min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-xs"
            >
              <option value="ALL">Semua Metode</option>
              <option value="CASH">Tunai</option>
              <option value="QRIS">QRIS</option>
              <option value="TRANSFER">Transfer</option>
            </select>
          </div>
          <div>
            <label htmlFor="rep-shift" className="block text-[11px] font-semibold text-slate-500">
              Shift
            </label>
            <select
              id="rep-shift"
              value={shiftFilter}
              onChange={(e) => setShiftFilter(e.target.value)}
              className="mt-1 min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-xs"
            >
              <option value="ALL">Semua Shift</option>
              {shifts.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.cashierName} ({s.openedAt.slice(5, 16).replace('T', ' ')})
                </option>
              ))}
            </select>
          </div>
          <label className="mb-2 inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={deductMdr}
              onChange={(e) => setDeductMdr(e.target.checked)}
              className="h-4 w-4 accent-red-700"
            />
            Potong MDR QRIS ({settings.qrisMdrPercent}%)
          </label>
        </div>

        {/* KPI Row with Obsidian Anchor Card */}
        <div className="mt-5 grid grid-cols-2 gap-4 lg:grid-cols-[1.25fr_1fr_1fr_1fr]">
          <div className="surface-obsidian col-span-2 rounded-2xl p-5 lg:col-span-1">
            <div className="text-xs font-medium text-stone-300">
              Omzet {deductMdr && metrics.totalMdr > 0 ? 'Bersih (setelah MDR)' : 'Bersih'}
            </div>
            <div className="mt-1.5 font-mono text-2xl font-bold text-white tabular-nums">
              {rp(metrics.revenueAfterMdr)}
            </div>
            <div className="mt-1 text-[11px] text-stone-400 tabular-nums">
              Kotor {rp(metrics.gross)} · Diskon {rp(metrics.discount)}
            </div>
          </div>
          <div className="rounded-2xl border border-stone-200/70 bg-stone-50/70 p-5">
            <div className="text-xs text-stone-500">Estimasi Laba Kotor</div>
            <div className="mt-1.5 font-mono text-2xl font-bold text-teal-800 tabular-nums">
              {rp(metrics.grossProfit)}
            </div>
            <div className="mt-1 text-[11px] text-stone-500 tabular-nums">
              Margin {metrics.marginPct.toFixed(1)}% · HPP {rp(metrics.hpp)}
            </div>
          </div>
          <div className="rounded-2xl border border-stone-200/70 bg-stone-50/70 p-5">
            <div className="text-xs text-stone-500">Jumlah Transaksi</div>
            <div className="mt-1.5 font-mono text-2xl font-bold text-stone-900 tabular-nums">
              {filteredTrxs.length}
            </div>
            <div className="mt-1 text-[11px] text-stone-500 tabular-nums">
              Rata-rata {rp(metrics.avgOrder)} / trx
            </div>
          </div>
          <div className="rounded-2xl border border-stone-200/70 bg-stone-50/70 p-5">
            <div className="text-xs text-stone-500">Pengeluaran Kas Laci</div>
            <div className="mt-1.5 font-mono text-2xl font-bold text-rose-800 tabular-nums">
              {rp(metrics.totalCashOut)}
            </div>
            <div className="mt-1 text-[11px] text-stone-500 tabular-nums">
              Kas masuk {rp(metrics.totalCashIn)}
            </div>
          </div>
        </div>

        {/* Breakdown & Top Products */}
        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
          <div>
            <h3 className="text-sm font-bold text-stone-900">Rincian Metode Pembayaran</h3>
            <div className="mt-3.5 space-y-3.5">
              {(
                [
                  {key: 'CASH' as const, label: 'Tunai', color: 'bg-teal-700'},
                  {key: 'QRIS' as const, label: 'QRIS', color: 'bg-rose-800'},
                  {key: 'TRANSFER' as const, label: 'Transfer', color: 'bg-stone-800'},
                ] as const
              ).map((m) => {
                const amount = metrics.byMethod[m.key];
                const pct = metrics.netSales > 0 ? Math.round((amount / metrics.netSales) * 100) : 0;
                return (
                  <div key={m.key}>
                    <div className="flex justify-between text-xs tabular-nums">
                      <span className="font-medium text-slate-700">
                        {m.label} ({pct}%)
                      </span>
                      <span className="font-mono font-semibold text-slate-900">{rp(amount)}</span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${m.color}`}
                        style={{width: `${pct}%`}}
                      />
                    </div>
                  </div>
                );
              })}
              {metrics.totalMdr > 0 ? (
                <p className="pt-1 text-xs text-slate-500 tabular-nums">
                  Estimasi biaya MDR QRIS: {rp(metrics.totalMdr)}
                </p>
              ) : null}
            </div>
          </div>

          <div>
            <h3 className="text-sm font-bold text-slate-900">Produk Terlaris</h3>
            {metrics.topProducts.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                Belum ada penjualan pada periode yang dipilih.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {metrics.topProducts.map((p) => (
                  <li key={p.label} className="flex items-center justify-between py-2 text-xs">
                    <span className="font-medium text-slate-800">{p.label}</span>
                    <span className="font-mono text-slate-600 tabular-nums">
                      {p.qty} porsi · <strong className="text-slate-900">{rp(p.rev)}</strong>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* Deep Financial Analysis Section (Server-side Gemini Helium High Thinking) */}
      <section className="surface-card rounded-2xl p-6">
        <div className="flex items-start gap-3.5">
          <div className="surface-obsidian flex h-11 w-11 shrink-0 items-center justify-center rounded-xl">
            <BrainCircuit className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-semibold text-stone-900">
              Analisis Keuangan &amp; Strategi Bisnis
            </h2>
            <p className="mt-0.5 text-xs text-stone-500">
              Penalaran mendalam berdasarkan data omzet, margin HPP, kas laci, dan selisih shift
              Dapur FM.
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {ANALYSIS_PROMPTS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setQuestion(preset)}
              className="min-h-[36px] rounded-full border border-stone-200 bg-stone-50 px-3.5 py-1.5 text-left text-xs font-medium text-stone-700 transition-colors hover:border-stone-900 hover:bg-white"
            >
              {preset}
            </button>
          ))}
        </div>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !analyzing) handleRunAnalysis();
            }}
            placeholder="Tanyakan evaluasi margin, arus kas, atau stok..."
            className="min-h-[46px] flex-1 rounded-xl border border-stone-200 px-4 text-sm focus:border-rose-800 focus:outline-none focus:ring-2 focus:ring-rose-100"
          />
          <button
            type="button"
            disabled={analyzing}
            onClick={handleRunAnalysis}
            className="btn-lacquer inline-flex min-h-[46px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-5 text-sm font-semibold disabled:opacity-50"
          >
            {analyzing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Menganalisis...
              </>
            ) : (
              <>
                <Send className="h-4 w-4" />
                Analisis Sekarang
              </>
            )}
          </button>
        </div>

        {analysisError ? (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
            {analysisError}
          </div>
        ) : null}

        {analysisResult ? (
          <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            {analysisResult.thoughtSummary ? (
              <div className="border-b border-slate-200 pb-3">
                <button
                  type="button"
                  onClick={() => setShowThoughts((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
                >
                  {showThoughts ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                  Ringkasan penalaran mendalam
                </button>
                {showThoughts ? (
                  <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-600">
                    {analysisResult.thoughtSummary}
                  </p>
                ) : null}
              </div>
            ) : null}
            <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
              {analysisResult.answer}
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
};
