import React, {useState} from 'react';
import {createPortal} from 'react-dom';
import {Bluetooth, Copy, Loader2, Printer} from 'lucide-react';
import type {StoreSettings, TransactionRecord} from '../types/pos';
import {
  buildWhatsAppKitchenTicket,
  buildWhatsAppReceipt,
  copyToClipboard,
  formatDateTime,
  formatSocialHandle,
  formatTime,
  rp,
} from '../utils/format';
import type {BluetoothPrinterState} from '../utils/bluetoothPrinter';
import {Modal} from './Modal';

interface ReceiptContentProps {
  transaction: TransactionRecord;
  settings: StoreSettings;
}

export const ReceiptContent: React.FC<ReceiptContentProps> = ({transaction, settings}) => {
  return (
    <div className="receipt-paper">
      <div className="text-center">
        {settings.logoUrl ? (
          <img
            src={settings.logoUrl}
            alt={`Logo ${settings.storeName}`}
            referrerPolicy="no-referrer"
            className="mx-auto mb-1.5 h-11 w-11 object-contain grayscale"
          />
        ) : null}
        <div className="text-[13px] font-bold tracking-tight">{settings.storeName}</div>
        {settings.address ? <div className="text-[10px]">{settings.address}</div> : null}
        {settings.phone ? <div className="text-[10px]">Telp: {settings.phone}</div> : null}
      </div>

      <div className="my-2 border-t border-dashed border-black" />

      <div className="space-y-0.5 text-[10px]">
        <div className="flex justify-between gap-2">
          <span>No</span>
          <span className="tabular-nums">{transaction.invoiceNo}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>Waktu</span>
          <span className="tabular-nums">{formatDateTime(transaction.createdAt)}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>Kasir</span>
          <span>{transaction.cashierName}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>Tipe</span>
          <span>{transaction.orderType === 'TAKEAWAY' ? 'Takeaway' : 'Dine-In'}</span>
        </div>
        {transaction.memberName ? (
          <div className="flex justify-between gap-2">
            <span>Member</span>
            <span className="truncate font-semibold">{transaction.memberName}</span>
          </div>
        ) : null}
      </div>

      {transaction.status === 'VOID' ? (
        <div className="mt-2 border border-black py-1 text-center text-[10px] font-bold">
          TRANSAKSI VOID
          {transaction.voidReason ? <div className="font-normal">{transaction.voidReason}</div> : null}
        </div>
      ) : null}

      <div className="my-2 border-t border-dashed border-black" />

      <div className="space-y-1.5">
        {transaction.items.map((item) => (
          <div key={item.cartId}>
            <div className="font-medium">
              {item.name} ({item.variantName})
            </div>
            {item.notes ? <div className="text-[9.5px]">Catatan: {item.notes}</div> : null}
            <div className="flex justify-between gap-2 text-[10px] tabular-nums">
              <span>
                {item.qty} x {rp(item.price)}
              </span>
              <span>{rp(item.qty * item.price)}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="my-2 border-t border-dashed border-black" />

      <div className="space-y-0.5 text-[10.5px] tabular-nums">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span>{rp(transaction.subtotal)}</span>
        </div>
        {transaction.discountAmount > 0 ? (
          <div className="flex justify-between">
            <span>Diskon</span>
            <span>-{rp(transaction.discountAmount)}</span>
          </div>
        ) : null}
        {transaction.pointsDiscountAmount && transaction.pointsDiscountAmount > 0 ? (
          <div className="flex justify-between">
            <span>Tukar {transaction.pointsRedeemed || 0} Poin</span>
            <span>-{rp(transaction.pointsDiscountAmount)}</span>
          </div>
        ) : null}
        <div className="flex justify-between pt-1 text-[12px] font-bold">
          <span>TOTAL</span>
          <span>{rp(transaction.total)}</span>
        </div>
        <div className="flex justify-between">
          <span>Bayar ({transaction.paymentMethod})</span>
          <span>{rp(transaction.cashReceived)}</span>
        </div>
        {transaction.paymentMethod === 'CASH' ? (
          <div className="flex justify-between">
            <span>Kembali</span>
            <span>{rp(transaction.changeAmount)}</span>
          </div>
        ) : null}
        {transaction.pointsEarned && transaction.pointsEarned > 0 ? (
          <div className="flex justify-between pt-0.5 font-semibold">
            <span>Poin Didapat</span>
            <span>+{transaction.pointsEarned} poin</span>
          </div>
        ) : null}
      </div>

      <div className="my-2 border-t border-dashed border-black" />

      <div className="text-center text-[9.5px]">{settings.footerNote}</div>
      {settings.whatsappNumber?.trim() ||
      settings.instagramHandle?.trim() ||
      settings.tiktokHandle?.trim() ? (
        <div className="mt-1.5 space-y-0.5 text-center text-[9.5px]">
          {settings.whatsappNumber?.trim() ? (
            <div>WA: {settings.whatsappNumber.trim()}</div>
          ) : null}
          {settings.instagramHandle?.trim() ? (
            <div>IG: {formatSocialHandle(settings.instagramHandle)}</div>
          ) : null}
          {settings.tiktokHandle?.trim() ? (
            <div>TikTok: {formatSocialHandle(settings.tiktokHandle)}</div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

export const KitchenTicketContent: React.FC<ReceiptContentProps> = ({transaction, settings}) => {
  const totalPortions = transaction.items.reduce((s, i) => s + i.qty, 0);
  return (
    <div className="receipt-paper">
      <div className="text-center">
        <div className="text-[11px] font-bold tracking-widest">TIKET DAPUR</div>
        <div className="text-[13px] font-bold">{settings.storeName}</div>
      </div>

      <div className="my-2 border-t-2 border-dashed border-black" />

      <div className="space-y-0.5 text-[10.5px]">
        <div className="flex justify-between gap-2 font-bold">
          <span>{transaction.invoiceNo}</span>
          <span className="tabular-nums">{formatTime(transaction.createdAt)}</span>
        </div>
        <div className="mt-1 border border-black py-1 text-center text-[12px] font-bold tracking-wide">
          {transaction.orderType === 'TAKEAWAY' ? 'TAKEAWAY / BUNGKUS' : 'DINE-IN / DI TEMPAT'}
        </div>
      </div>

      {transaction.status === 'VOID' ? (
        <div className="mt-2 border-2 border-black py-1 text-center text-[11px] font-bold">
          BATAL / VOID
          {transaction.voidReason ? <div className="font-normal">{transaction.voidReason}</div> : null}
        </div>
      ) : null}

      <div className="my-2 border-t border-dashed border-black" />

      <div className="space-y-2.5">
        {transaction.items.map((item) => (
          <div key={item.cartId} className="border-b border-dotted border-black pb-1.5 last:border-b-0">
            <div className="flex items-start gap-2 text-[12px] font-bold leading-snug">
              <span className="shrink-0 tabular-nums">{item.qty}x</span>
              <span>
                {item.name} ({item.variantName})
              </span>
            </div>
            {item.notes ? (
              <div className="mt-0.5 pl-6 text-[10.5px] font-bold">
                Catatan: {item.notes}
              </div>
            ) : null}
          </div>
        ))}
      </div>

      <div className="my-2 border-t border-dashed border-black" />

      <div className="flex justify-between text-[10.5px] font-bold tabular-nums">
        <span>TOTAL PORSI</span>
        <span>{totalPortions}</span>
      </div>
      <div className="mt-1 text-[9.5px]">Kasir: {transaction.cashierName}</div>
    </div>
  );
};

interface ReceiptModalProps {
  transaction: TransactionRecord;
  settings: StoreSettings;
  btPrinter?: BluetoothPrinterState & {
    printReceipt: (trx: TransactionRecord, settings: StoreSettings) => Promise<{ok: boolean; error?: string}>;
    printKitchenTicket: (trx: TransactionRecord, settings: StoreSettings) => Promise<{ok: boolean; error?: string}>;
  };
  onClose: () => void;
  onNotify: (msg: string, tone?: 'default' | 'error' | 'success') => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  transaction,
  settings,
  btPrinter,
  onClose,
  onNotify,
}) => {
  const [printMode, setPrintMode] = useState<'receipt' | 'kitchen'>('receipt');

  const handleBrowserPrint = () => {
    window.print();
  };

  const handleBluetoothPrint = async () => {
    if (!btPrinter || !btPrinter.connected) {
      handleBrowserPrint();
      return;
    }
    const res =
      printMode === 'kitchen'
        ? await btPrinter.printKitchenTicket(transaction, settings)
        : await btPrinter.printReceipt(transaction, settings);
    onNotify(
      res.ok
        ? printMode === 'kitchen'
          ? 'Tiket dapur terkirim ke printer Bluetooth.'
          : 'Struk terkirim ke printer Bluetooth.'
        : res.error || 'Gagal mencetak via Bluetooth.',
      res.ok ? 'success' : 'error',
    );
  };

  const handleCopyWA = async () => {
    const text =
      printMode === 'kitchen'
        ? buildWhatsAppKitchenTicket(transaction, settings)
        : buildWhatsAppReceipt(transaction, settings);
    const ok = await copyToClipboard(text);
    onNotify(
      ok
        ? printMode === 'kitchen'
          ? 'Tiket dapur siap kirim ke WhatsApp dapur.'
          : 'Struk siap tempel ke WhatsApp berhasil disalin.'
        : 'Gagal menyalin otomatis.',
      ok ? 'success' : 'error',
    );
  };

  const printPortalTarget =
    typeof document !== 'undefined' ? document.getElementById('print-area') : null;

  const useBt = Boolean(btPrinter?.connected);

  return (
    <>
      <Modal
        title={printMode === 'kitchen' ? 'Tiket Dapur' : 'Struk Pembayaran'}
        subtitle={`${transaction.invoiceNo} · ${
          useBt
            ? `Bluetooth: ${btPrinter?.deviceName || 'Terhubung'}`
            : `Format thermal ${settings.paperWidth || '58mm'}`
        }`}
        onClose={onClose}
        maxWidthClass="max-w-sm"
      >
        <div className="mb-3.5 grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1">
          <button
            type="button"
            onClick={() => setPrintMode('receipt')}
            className={`min-h-[38px] rounded-lg text-xs font-semibold transition-all ${
              printMode === 'receipt'
                ? 'bg-white text-stone-900 shadow-sm'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Struk Pelanggan
          </button>
          <button
            type="button"
            onClick={() => setPrintMode('kitchen')}
            className={`min-h-[38px] rounded-lg text-xs font-semibold transition-all ${
              printMode === 'kitchen'
                ? 'bg-white text-stone-900 shadow-sm'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Tiket Dapur
          </button>
        </div>

        <div className="mb-5 rounded-2xl bg-stone-100/90 p-4">
          {printMode === 'kitchen' ? (
            <KitchenTicketContent transaction={transaction} settings={settings} />
          ) : (
            <ReceiptContent transaction={transaction} settings={settings} />
          )}
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={Boolean(btPrinter?.printing)}
            onClick={handleBluetoothPrint}
            className="btn-lacquer flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3 text-sm font-semibold disabled:opacity-50"
          >
            {btPrinter?.printing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : useBt ? (
              <Bluetooth className="h-4 w-4" />
            ) : (
              <Printer className="h-4 w-4" />
            )}
            {useBt
              ? printMode === 'kitchen'
                ? 'Cetak BT Dapur'
                : 'Cetak Bluetooth'
              : printMode === 'kitchen'
                ? 'Cetak Dapur'
                : `Cetak ${settings.paperWidth || '58mm'}`}
          </button>
          <button
            type="button"
            onClick={handleCopyWA}
            className="flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-teal-800 px-3 text-sm font-semibold text-white transition-colors hover:bg-teal-900"
          >
            <Copy className="h-4 w-4" />
            Salin WA
          </button>
        </div>
        {useBt ? (
          <button
            type="button"
            onClick={handleBrowserPrint}
            className="mt-2 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-white text-xs font-medium text-stone-600 transition-colors hover:bg-stone-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Cetak via Dialog Browser
          </button>
        ) : null}
        <button
          type="button"
          onClick={onClose}
          className="mt-2.5 flex min-h-[44px] w-full items-center justify-center rounded-xl border border-stone-200 bg-white text-sm font-semibold text-stone-700 transition-colors hover:bg-stone-50"
        >
          Selesai &amp; Transaksi Baru
        </button>
      </Modal>
      {printPortalTarget
        ? createPortal(
            printMode === 'kitchen' ? (
              <KitchenTicketContent transaction={transaction} settings={settings} />
            ) : (
              <ReceiptContent transaction={transaction} settings={settings} />
            ),
            printPortalTarget,
          )
        : null}
    </>
  );
};
