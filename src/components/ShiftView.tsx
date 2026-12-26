import React, {useMemo, useState} from 'react';
import {ArrowDownCircle, ArrowUpCircle, Copy, Wallet} from 'lucide-react';
import type {
  CashMovement,
  CashMovementType,
  ShiftRecord,
  StoreSettings,
  TransactionRecord,
} from '../types/pos';
import {
  buildWhatsAppShiftSummary,
  calcShiftSummary,
  copyToClipboard,
  formatDateTime,
  rp,
} from '../utils/format';
import {Modal} from './Modal';

interface ShiftViewProps {
  openShift: ShiftRecord | null;
  shifts: ShiftRecord[];
  transactions: TransactionRecord[];
  cashMovements: CashMovement[];
  settings: StoreSettings;
  onRequestOpenShift: () => void;
  onRecordCashMovement: (type: CashMovementType, amount: number, reason: string) => boolean;
  onCloseShift: (actualCash: number) => {
    shift: ShiftRecord;
    summary: ReturnType<typeof calcShiftSummary>;
  } | null;
  onNotify: (msg: string, tone?: 'default' | 'error' | 'success') => void;
}

export const ShiftView: React.FC<ShiftViewProps> = ({
  openShift,
  shifts,
  transactions,
  cashMovements,
  settings,
  onRequestOpenShift,
  onRecordCashMovement,
  onCloseShift,
  onNotify,
}) => {
  const [cashMoveModal, setCashMoveModal] = useState<CashMovementType | null>(null);
  const [moveAmount, setMoveAmount] = useState('');
  const [moveReason, setMoveReason] = useState('');
  const [showCloseModal, setShowCloseModal] = useState(false);
  const [actualCashInput, setActualCashInput] = useState('');
  const [closedSummaryWA, setClosedSummaryWA] = useState<string | null>(null);

  const activeSummary = useMemo(
    () => (openShift ? calcShiftSummary(openShift, transactions, cashMovements) : null),
    [cashMovements, openShift, transactions],
  );

  const closedShifts = useMemo(() => shifts.filter((s) => s.status === 'CLOSED'), [shifts]);

  const handleSaveCashMove = () => {
    if (!cashMoveModal) return;
    const amt = Number(moveAmount) || 0;
    if (amt <= 0 || !moveReason.trim()) {
      onNotify('Isi nominal dan keterangan arus kas laci.', 'error');
      return;
    }
    const ok = onRecordCashMovement(cashMoveModal, amt, moveReason);
    if (ok) {
      onNotify(
        cashMoveModal === 'IN' ? 'Kas masuk laci berhasil dicatat.' : 'Kas keluar laci berhasil dicatat.',
        'success',
      );
      setCashMoveModal(null);
      setMoveAmount('');
      setMoveReason('');
    }
  };

  const handleOpenCloseModal = () => {
    if (!activeSummary) return;
    setActualCashInput(String(activeSummary.expectedCash));
    setShowCloseModal(true);
  };

  const handleConfirmCloseShift = () => {
    const actual = Math.max(0, Number(actualCashInput) || 0);
    const result = onCloseShift(actual);
    if (!result) return;
    const waText = buildWhatsAppShiftSummary(result.shift, result.summary, actual, settings);
    setShowCloseModal(false);
    setClosedSummaryWA(waText);
    onNotify('Shift kasir berhasil ditutup.', 'success');
  };

  const handleCopySummary = async () => {
    if (!closedSummaryWA) return;
    const ok = await copyToClipboard(closedSummaryWA);
    onNotify(ok ? 'Rekap shift disalin untuk WhatsApp Owner.' : 'Gagal menyalin otomatis.', ok ? 'success' : 'error');
  };

  const actualCashNum = Number(actualCashInput) || 0;
  const closeDiff = activeSummary ? actualCashNum - activeSummary.expectedCash : 0;

  return (
    <div className="space-y-6">
      {openShift && activeSummary ? (
        <section className="surface-card rounded-2xl p-6">
          <div className="flex flex-col gap-4 border-b border-stone-100 pb-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-xl font-semibold text-stone-900">Shift Aktif</h2>
              <p className="mt-0.5 text-xs text-stone-500">
                <span>{openShift.cashierName}</span>
                <span aria-hidden="true"> · </span>
                <span className="tabular-nums">Dibuka {formatDateTime(openShift.openedAt)}</span>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setMoveAmount('');
                  setMoveReason('');
                  setCashMoveModal('IN');
                }}
                className="flex min-h-[42px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-stone-200 bg-white px-3.5 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-50"
              >
                <ArrowDownCircle className="h-4 w-4" />
                Kas Masuk
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoveAmount('');
                  setMoveReason('');
                  setCashMoveModal('OUT');
                }}
                className="flex min-h-[42px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-stone-200 bg-white px-3.5 text-xs font-semibold text-rose-800 transition-colors hover:bg-rose-50"
              >
                <ArrowUpCircle className="h-4 w-4" />
                Kas Keluar
              </button>
              <button
                type="button"
                onClick={handleOpenCloseModal}
                className="btn-lacquer flex min-h-[42px] items-center justify-center whitespace-nowrap rounded-xl px-4 text-xs font-semibold"
              >
                Tutup Kasir
              </button>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-4 lg:grid-cols-[1fr_1fr_1fr_1fr_1.25fr]">
            <div className="rounded-xl border border-stone-200/70 bg-stone-50/70 p-4">
              <div className="text-xs text-stone-500">Saldo Awal Laci</div>
              <div className="mt-1.5 font-mono text-lg font-bold text-stone-900 tabular-nums">
                {rp(openShift.openingCash)}
              </div>
            </div>
            <div className="rounded-xl border border-stone-200/70 bg-stone-50/70 p-4">
              <div className="text-xs text-stone-500">Penjualan Tunai</div>
              <div className="mt-1.5 font-mono text-lg font-bold text-teal-800 tabular-nums">
                {rp(activeSummary.cashSales)}
              </div>
              <div className="mt-0.5 text-[11px] text-stone-400 tabular-nums">
                {activeSummary.trxCount} transaksi sukses
              </div>
            </div>
            <div className="rounded-xl border border-stone-200/70 bg-stone-50/70 p-4">
              <div className="text-xs text-stone-500">Non-Tunai</div>
              <div className="mt-1.5 font-mono text-lg font-bold text-stone-900 tabular-nums">
                {rp(activeSummary.qrisSales + activeSummary.transferSales)}
              </div>
              <div className="mt-0.5 text-[11px] text-stone-400 tabular-nums">
                QRIS {rp(activeSummary.qrisSales)}
              </div>
            </div>
            <div className="rounded-xl border border-stone-200/70 bg-stone-50/70 p-4">
              <div className="text-xs text-stone-500">Kas Masuk / Keluar</div>
              <div
                className={`mt-1.5 font-mono text-lg font-bold tabular-nums ${
                  activeSummary.cashIn - activeSummary.cashOut < 0
                    ? 'text-rose-800'
                    : 'text-stone-900'
                }`}
              >
                {rp(activeSummary.cashIn - activeSummary.cashOut)}
              </div>
              <div className="mt-0.5 text-[11px] text-stone-400 tabular-nums">
                +{rp(activeSummary.cashIn)} / -{rp(activeSummary.cashOut)}
              </div>
            </div>
            <div className="surface-obsidian col-span-2 rounded-xl p-4 lg:col-span-1">
              <div className="text-xs font-medium text-stone-300">Seharusnya di Laci</div>
              <div className="mt-1.5 font-mono text-xl font-bold text-white tabular-nums">
                {rp(activeSummary.expectedCash)}
              </div>
              <div className="mt-0.5 text-[11px] text-stone-400">
                Target uang fisik saat tutup
              </div>
            </div>
          </div>

          {/* Petty Cash Table */}
          <div className="mt-6 border-t border-slate-200 pt-4">
            <h3 className="text-sm font-bold text-slate-900">Arus Kas Laci Shift Ini</h3>
            {activeSummary.moves.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                Belum ada kas masuk atau pengeluaran operasional (seperti beli es batu, plastik,
                atau gas) dari laci pada shift ini.
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500">
                      <th className="py-2 pr-4 font-semibold">Waktu</th>
                      <th className="py-2 pr-4 font-semibold">Jenis</th>
                      <th className="py-2 pr-4 font-semibold">Keterangan</th>
                      <th className="py-2 pr-4 font-semibold">Oleh</th>
                      <th className="py-2 text-right font-semibold">Nominal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeSummary.moves.map((m) => (
                      <tr key={m.id}>
                        <td className="py-2.5 pr-4 font-mono text-xs text-slate-500 tabular-nums">
                          {formatDateTime(m.createdAt)}
                        </td>
                        <td
                          className={`py-2.5 pr-4 text-xs font-semibold ${
                            m.type === 'IN' ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {m.type === 'IN' ? 'Kas Masuk' : 'Kas Keluar'}
                        </td>
                        <td className="py-2.5 pr-4 text-slate-800">{m.reason}</td>
                        <td className="py-2.5 pr-4 text-xs text-slate-500">{m.userName}</td>
                        <td
                          className={`py-2.5 text-right font-mono text-sm font-semibold tabular-nums ${
                            m.type === 'IN' ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {m.type === 'IN' ? '+' : '-'}
                          {rp(m.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      ) : (
        <section className="surface-card flex flex-col items-center justify-center rounded-2xl px-6 py-14 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-stone-900 text-white shadow-md shadow-stone-900/15">
            <Wallet className="h-6 w-6" />
          </div>
          <h2 className="mt-5 font-display text-xl font-semibold text-stone-900">
            Belum Ada Shift Aktif
          </h2>
          <p className="mt-1.5 max-w-md text-sm text-stone-500">
            Buka shift kasir dengan mencatat modal awal laci agar transaksi tunai dan selisih kas
            saat tutup toko tercatat akurat.
          </p>
          <button
            type="button"
            onClick={onRequestOpenShift}
            className="btn-lacquer mt-6 flex min-h-[48px] items-center justify-center rounded-xl px-7 text-sm font-bold"
          >
            Buka Kasir Sekarang
          </button>
        </section>
      )}

      {/* Closed Shifts History */}
      <section className="surface-card rounded-2xl p-6">
        <h2 className="text-base font-bold text-slate-900">Riwayat Shift Selesai</h2>
        {closedShifts.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">Belum ada shift yang ditutup.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2 pr-4 font-semibold">Kasir &amp; Jadwal</th>
                  <th className="py-2 pr-4 text-right font-semibold">Modal Awal</th>
                  <th className="py-2 pr-4 text-right font-semibold">Omzet</th>
                  <th className="py-2 pr-4 text-right font-semibold">Seharusnya</th>
                  <th className="py-2 pr-4 text-right font-semibold">Uang Fisik</th>
                  <th className="py-2 text-right font-semibold">Selisih</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {closedShifts.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-slate-900">{s.cashierName}</div>
                      <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {formatDateTime(s.openedAt)} – {formatDateTime(s.closedAt)}
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-right font-mono tabular-nums">
                      {rp(s.openingCash)}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono font-semibold tabular-nums">
                      {rp(s.totalSales)}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono tabular-nums">
                      {rp(s.expectedCash)}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono tabular-nums">
                      {rp(s.actualCash)}
                    </td>
                    <td
                      className={`py-3 text-right font-mono text-xs font-bold tabular-nums ${
                        s.difference === 0
                          ? 'text-emerald-700'
                          : s.difference > 0
                            ? 'text-amber-700'
                            : 'text-red-700'
                      }`}
                    >
                      {s.difference === 0
                        ? 'Pas (Rp 0)'
                        : s.difference > 0
                          ? `Lebih +${rp(s.difference)}`
                          : `Kurang ${rp(s.difference)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Cash IN / OUT Modal */}
      {cashMoveModal ? (
        <Modal
          title={cashMoveModal === 'IN' ? 'Catat Kas Masuk Laci' : 'Catat Kas Keluar Laci'}
          subtitle="Otomatis masuk hitungan selisih uang saat tutup shift"
          onClose={() => setCashMoveModal(null)}
          maxWidthClass="max-w-sm"
        >
          <div className="space-y-4">
            <div>
              <label htmlFor="cm-amt" className="block text-xs font-semibold text-slate-600">
                Nominal (Rp)
              </label>
              <input
                id="cm-amt"
                type="number"
                min={100}
                value={moveAmount}
                onChange={(e) => setMoveAmount(e.target.value)}
                placeholder="Contoh: 15000"
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-200 px-3 font-mono text-sm tabular-nums focus:border-red-700 focus:outline-none focus:ring-2 focus:ring-red-100"
              />
            </div>
            <div>
              <label htmlFor="cm-reason" className="block text-xs font-semibold text-slate-600">
                Keterangan
              </label>
              <input
                id="cm-reason"
                type="text"
                value={moveReason}
                onChange={(e) => setMoveReason(e.target.value)}
                placeholder={
                  cashMoveModal === 'IN'
                    ? 'Contoh: Tambah uang kembalian receh'
                    : 'Contoh: Beli es batu / plastik / gas'
                }
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-red-700 focus:outline-none focus:ring-2 focus:ring-red-100"
              />
            </div>
            <button
              type="button"
              onClick={handleSaveCashMove}
              className={`flex min-h-[46px] w-full items-center justify-center rounded-xl text-sm font-bold text-white transition-colors ${
                cashMoveModal === 'IN'
                  ? 'bg-emerald-700 hover:bg-emerald-800'
                  : 'bg-red-700 hover:bg-red-800'
              }`}
            >
              Simpan Catatan Kas
            </button>
          </div>
        </Modal>
      ) : null}

      {/* Close Shift Modal */}
      {showCloseModal && openShift && activeSummary ? (
        <Modal
          title="Tutup Kasir & Rekap Shift"
          subtitle={openShift.cashierName}
          onClose={() => setShowCloseModal(false)}
        >
          <div className="space-y-4">
            <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm tabular-nums">
              <div className="flex justify-between">
                <span className="text-slate-600">Saldo Awal Laci</span>
                <span className="font-mono font-medium">{rp(openShift.openingCash)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Penjualan Tunai</span>
                <span className="font-mono font-medium text-emerald-700">
                  +{rp(activeSummary.cashSales)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Kas Masuk Laci</span>
                <span className="font-mono font-medium">+{rp(activeSummary.cashIn)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Kas Keluar Laci</span>
                <span className="font-mono font-medium text-red-700">
                  -{rp(activeSummary.cashOut)}
                </span>
              </div>
              {activeSummary.cashRefunds > 0 ? (
                <div className="flex justify-between text-xs text-slate-500">
                  <span>Info Void Tunai (sudah dikurangi dari penjualan)</span>
                  <span className="font-mono">{rp(activeSummary.cashRefunds)}</span>
                </div>
              ) : null}
              <div className="flex justify-between border-t border-slate-200 pt-2 font-bold text-slate-900">
                <span>Seharusnya di Laci</span>
                <span className="font-mono">{rp(activeSummary.expectedCash)}</span>
              </div>
              <div className="flex justify-between pt-1 text-xs text-slate-500">
                <span>Non-Tunai (QRIS + Transfer)</span>
                <span className="font-mono">
                  {rp(activeSummary.qrisSales + activeSummary.transferSales)}
                </span>
              </div>
            </div>

            <div>
              <label htmlFor="actual-cash" className="block text-xs font-semibold text-slate-600">
                Total Uang Fisik di Laci (Rp)
              </label>
              <input
                id="actual-cash"
                type="number"
                min={0}
                value={actualCashInput}
                onChange={(e) => setActualCashInput(e.target.value)}
                className="mt-1.5 min-h-[46px] w-full rounded-lg border border-slate-200 px-3 font-mono text-base font-semibold tabular-nums focus:border-red-700 focus:outline-none focus:ring-2 focus:ring-red-100"
              />
            </div>

            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3">
              <span className="text-sm font-medium text-slate-600">Selisih Kas</span>
              <span
                className={`font-mono text-base font-bold tabular-nums ${
                  closeDiff === 0
                    ? 'text-emerald-700'
                    : closeDiff > 0
                      ? 'text-amber-700'
                      : 'text-red-700'
                }`}
              >
                {closeDiff === 0
                  ? 'Pas (Rp 0)'
                  : closeDiff > 0
                    ? `Lebih +${rp(closeDiff)}`
                    : `Kurang ${rp(closeDiff)}`}
              </span>
            </div>

            <button
              type="button"
              onClick={handleConfirmCloseShift}
              className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-slate-900 text-sm font-bold text-white hover:bg-slate-800"
            >
              Konfirmasi Tutup Shift
            </button>
          </div>
        </Modal>
      ) : null}

      {/* Post-Close WhatsApp Summary Modal */}
      {closedSummaryWA ? (
        <Modal
          title="Shift Berhasil Ditutup"
          subtitle="Kirim ringkasan ini ke WhatsApp Owner"
          onClose={() => setClosedSummaryWA(null)}
        >
          <pre className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-800">
            {closedSummaryWA}
          </pre>
          <button
            type="button"
            onClick={handleCopySummary}
            className="mt-4 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 text-sm font-bold text-white hover:bg-emerald-800"
          >
            <Copy className="h-4 w-4" />
            Salin Rekap untuk WA Owner
          </button>
        </Modal>
      ) : null}
    </div>
  );
};
