import type {
  CartItem,
  CashMovement,
  DiscountType,
  Product,
  ShiftRecord,
  ShiftSummary,
  StoreSettings,
  TransactionRecord,
} from '../types/pos';

export function rp(value: number): string {
  const num = Math.round(Number(value) || 0);
  const sign = num < 0 ? '-' : '';
  return `${sign}Rp ${Math.abs(num).toLocaleString('id-ID')}`;
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function todayStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return (
    d.toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }) +
    ' ' +
    d.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    })
  );
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleTimeString('id-ID', {hour: '2-digit', minute: '2-digit'});
}

export function getCartReservedQty(cart: CartItem[], products: Product[], productId: string): number {
  let used = 0;
  for (const item of cart) {
    const prod = products.find((p) => p.id === item.productId);
    if (!prod) continue;
    if (!prod.isBundle && prod.id === productId) {
      used += item.qty * (item.stockMultiplier || 1);
    } else if (prod.isBundle && prod.bundleComponents) {
      const comp = prod.bundleComponents.find((b) => b.productId === productId);
      if (comp) used += item.qty * comp.qty;
    }
  }
  return used;
}

export function getEffectiveStock(product: Product, products: Product[], cart: CartItem[]): number {
  if (!product.isBundle) {
    return Math.max(0, product.stockQty - getCartReservedQty(cart, products, product.id));
  }
  if (!product.bundleComponents || product.bundleComponents.length === 0) {
    return 0;
  }
  let maxBundles = Infinity;
  for (const comp of product.bundleComponents) {
    const baseProd = products.find((p) => p.id === comp.productId);
    if (!baseProd || !baseProd.isAvailable || comp.qty <= 0) return 0;
    const avail = Math.max(0, baseProd.stockQty - getCartReservedQty(cart, products, baseProd.id));
    maxBundles = Math.min(maxBundles, Math.floor(avail / comp.qty));
  }
  return maxBundles === Infinity ? 0 : maxBundles;
}

export function getCartTotals(cart: CartItem[], discountType: DiscountType, discountValue: number) {
  const subtotal = cart.reduce((sum, item) => sum + item.price * item.qty, 0);
  let discountAmount = 0;
  if (discountType === 'NOMINAL') {
    discountAmount = Math.min(subtotal, Math.max(0, Math.round(discountValue) || 0));
  } else if (discountType === 'PERCENT') {
    const pct = Math.min(100, Math.max(0, Number(discountValue) || 0));
    discountAmount = Math.round((subtotal * pct) / 100);
  }
  const total = Math.max(0, subtotal - discountAmount);
  const totalQty = cart.reduce((sum, item) => sum + item.qty, 0);
  return {subtotal, discountAmount, total, totalQty};
}

export function calcShiftSummary(
  shift: ShiftRecord,
  transactions: TransactionRecord[],
  cashMovements: CashMovement[],
): ShiftSummary {
  const shiftTrxs = transactions.filter((t) => t.shiftId === shift.id);
  const paidTrxs = shiftTrxs.filter((t) => t.status === 'PAID');
  const voidTrxs = shiftTrxs.filter((t) => t.status === 'VOID');

  const cashSales = paidTrxs
    .filter((t) => t.paymentMethod === 'CASH')
    .reduce((sum, t) => sum + t.total, 0);
  const qrisSales = paidTrxs
    .filter((t) => t.paymentMethod === 'QRIS')
    .reduce((sum, t) => sum + t.total, 0);
  const transferSales = paidTrxs
    .filter((t) => t.paymentMethod === 'TRANSFER')
    .reduce((sum, t) => sum + t.total, 0);

  // Track voided cash transactions explicitly for transparent reconciliation.
  const cashRefunds = voidTrxs
    .filter((t) => t.paymentMethod === 'CASH')
    .reduce((sum, t) => sum + t.total, 0);

  const moves = cashMovements.filter((m) => m.shiftId === shift.id);
  const cashIn = moves.filter((m) => m.type === 'IN').reduce((sum, m) => sum + m.amount, 0);
  const cashOut = moves.filter((m) => m.type === 'OUT').reduce((sum, m) => sum + m.amount, 0);

  // Voided transactions are excluded from paid cashSales, so expectedCash = opening + cashSales + cashIn - cashOut.
  const expectedCash = shift.openingCash + cashSales + cashIn - cashOut;

  return {
    trxCount: paidTrxs.length,
    voidCount: voidTrxs.length,
    totalSales: cashSales + qrisSales + transferSales,
    cashSales,
    qrisSales,
    transferSales,
    cashRefunds,
    cashIn,
    cashOut,
    expectedCash,
    moves,
  };
}

export function buildWhatsAppReceipt(trx: TransactionRecord, settings: StoreSettings): string {
  const lines = [
    `*${settings.storeName}*`,
    settings.address ? settings.address : '',
    `No: ${trx.invoiceNo} · ${formatDateTime(trx.createdAt)}`,
    `Tipe: ${trx.orderType === 'TAKEAWAY' ? 'Takeaway' : 'Dine-In'} · Kasir: ${trx.cashierName}`,
    trx.memberName ? `Member: ${trx.memberName}` : '',
    trx.status === 'VOID' ? `*STATUS: VOID (${trx.voidReason})*` : '',
    '------------------------',
    ...trx.items.map(
      (i) =>
        `${i.name} (${i.variantName}) x${i.qty} = ${rp(i.qty * i.price)}${i.notes ? ` [${i.notes}]` : ''}`,
    ),
    '------------------------',
    `Subtotal: ${rp(trx.subtotal)}`,
    ...(trx.discountAmount > 0 ? [`Diskon: -${rp(trx.discountAmount)}`] : []),
    ...(trx.pointsDiscountAmount && trx.pointsDiscountAmount > 0
      ? [`Tukar ${trx.pointsRedeemed || 0} Poin: -${rp(trx.pointsDiscountAmount)}`]
      : []),
    `*Total: ${rp(trx.total)}*`,
    `Bayar (${trx.paymentMethod}): ${rp(trx.cashReceived)}`,
    ...(trx.paymentMethod === 'CASH' ? [`Kembalian: ${rp(trx.changeAmount)}`] : []),
    ...(trx.pointsEarned && trx.pointsEarned > 0
      ? [`Poin didapat: +${trx.pointsEarned} poin`]
      : []),
    '',
    settings.footerNote,
    ...(settings.whatsappNumber?.trim() ||
    settings.instagramHandle?.trim() ||
    settings.tiktokHandle?.trim()
      ? [
          '',
          ...(settings.whatsappNumber?.trim() ? [`WA: ${settings.whatsappNumber.trim()}`] : []),
          ...(settings.instagramHandle?.trim()
            ? [`IG: ${formatSocialHandle(settings.instagramHandle)}`]
            : []),
          ...(settings.tiktokHandle?.trim()
            ? [`TikTok: ${formatSocialHandle(settings.tiktokHandle)}`]
            : []),
        ]
      : []),
  ].filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''));
  return lines.join('\n');
}

export function extractSocialHandle(raw: string | undefined | null): string {
  const input = (raw || '').trim();
  if (!input) return '';
  let cleaned = input
    .replace(/^https?:\/\/(www\.)?(instagram\.com|tiktok\.com)\//i, '')
    .split(/[?#]/)[0]
    .replace(/^@+/, '')
    .replace(/\/+$/, '')
    .trim();
  cleaned = cleaned.replace(/[^a-zA-Z0-9._-]/g, '');
  return cleaned;
}

export function formatSocialHandle(raw: string | undefined | null): string {
  const handle = extractSocialHandle(raw);
  return handle ? `@${handle}` : '';
}

export function buildWhatsAppLink(raw: string | undefined | null): string | null {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return null;
  const intl = digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
  return `https://wa.me/${intl}`;
}

export function buildInstagramLink(raw: string | undefined | null): string | null {
  const handle = extractSocialHandle(raw);
  if (!handle) return null;
  return `https://instagram.com/${handle}`;
}

export function buildTikTokLink(raw: string | undefined | null): string | null {
  const handle = extractSocialHandle(raw);
  if (!handle) return null;
  return `https://www.tiktok.com/@${handle}`;
}

export function buildWhatsAppKitchenTicket(trx: TransactionRecord, settings: StoreSettings): string {
  const lines = [
    `*TIKET DAPUR — ${settings.storeName}*`,
    `No: ${trx.invoiceNo} · ${formatTime(trx.createdAt)}`,
    `Tipe: *${trx.orderType === 'TAKEAWAY' ? 'TAKEAWAY (Bungkus)' : 'DINE-IN (Makan di Tempat)'}*`,
    trx.status === 'VOID' ? `*BATAL / VOID (${trx.voidReason})*` : '',
    '------------------------',
    ...trx.items.map(
      (i) =>
        `*${i.qty}x* ${i.name} (${i.variantName})${i.notes ? `\n   Catatan: ${i.notes}` : ''}`,
    ),
    '------------------------',
    `Total porsi: ${trx.items.reduce((s, i) => s + i.qty, 0)}`,
  ].filter(Boolean);
  return lines.join('\n');
}

export function buildWhatsAppShiftSummary(
  shift: ShiftRecord,
  sum: ShiftSummary,
  actualCash: number,
  settings: StoreSettings,
): string {
  const diff = actualCash - sum.expectedCash;
  return [
    `*REKAP TUTUP KASIR — ${settings.storeName}*`,
    `Kasir: ${shift.cashierName}`,
    `Buka: ${formatDateTime(shift.openedAt)}`,
    `Tutup: ${formatDateTime(shift.closedAt || new Date().toISOString())}`,
    `Transaksi Sukses: ${sum.trxCount}${sum.voidCount > 0 ? ` (Void: ${sum.voidCount})` : ''}`,
    '------------------------',
    `Total Omzet: ${rp(sum.totalSales)}`,
    `- Tunai: ${rp(sum.cashSales)}`,
    `- QRIS: ${rp(sum.qrisSales)}`,
    `- Transfer: ${rp(sum.transferSales)}`,
    '------------------------',
    `Saldo Awal Laci: ${rp(shift.openingCash)}`,
    `Kas Masuk Laci: +${rp(sum.cashIn)}`,
    `Kas Keluar Laci: -${rp(sum.cashOut)}`,
    `Seharusnya di Laci: ${rp(sum.expectedCash)}`,
    `Uang Fisik Laci: ${rp(actualCash)}`,
    `*Selisih Kas: ${diff === 0 ? 'Pas (Rp 0)' : diff > 0 ? '+' + rp(diff) : rp(diff)}*`,
  ].join('\n');
}

export async function compressImageFile(file: File, maxSize = 320, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak valid.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let w = img.width;
        let h = img.height;
        if (w > h && w > maxSize) {
          h = Math.round((h * maxSize) / w);
          w = maxSize;
        } else if (h >= w && h > maxSize) {
          w = Math.round((w * maxSize) / h);
          h = maxSize;
        }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Gagal memproses gambar.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export async function compressLogoFile(file: File, maxSize = 256): Promise<string> {
  if (file.type === 'image/svg+xml') {
    if (file.size > 250 * 1024) {
      throw new Error('Ukuran file SVG maksimal 250 KB.');
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca file SVG.'));
      reader.onload = () => resolve(String(reader.result));
      reader.readAsDataURL(file);
    });
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file logo.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format logo tidak valid.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let w = img.width;
        let h = img.height;
        if (w > h && w > maxSize) {
          h = Math.round((h * maxSize) / w);
          w = maxSize;
        } else if (h >= w && h > maxSize) {
          w = Math.round((w * maxSize) / h);
          h = maxSize;
        }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Gagal memproses logo.'));
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        // Preserve alpha transparency for PNG/WebP logos
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], {type: mimeType});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function csvCell(value: string | number | boolean | null | undefined): string {
  const s = String(value ?? '');
  return `"${s.replace(/"/g, '""')}"`;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}
