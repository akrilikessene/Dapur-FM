import type {StoreSettings, TransactionRecord} from '../types/pos';
import {formatDateTime, formatTime, rp} from './format';

// Minimal Web Bluetooth typings for environments without @types/web-bluetooth
interface BTCharacteristicProperties {
  write: boolean;
  writeWithoutResponse: boolean;
}

interface BTCharacteristic {
  uuid: string;
  properties: BTCharacteristicProperties;
  writeValue(value: BufferSource): Promise<void>;
  writeValueWithoutResponse?(value: BufferSource): Promise<void>;
}

interface BTService {
  uuid: string;
  getCharacteristics(): Promise<BTCharacteristic[]>;
}

interface BTGATTServer {
  connected: boolean;
  connect(): Promise<BTGATTServer>;
  disconnect(): void;
  getPrimaryServices(): Promise<BTService[]>;
}

interface BTDevice {
  id: string;
  name?: string;
  gatt?: BTGATTServer;
  addEventListener(type: 'gattserverdisconnected', listener: () => void): void;
  removeEventListener(type: 'gattserverdisconnected', listener: () => void): void;
}

interface BTNavigator {
  bluetooth?: {
    requestDevice(options: {
      acceptAllDevices?: boolean;
      filters?: Array<{services?: string[]; namePrefix?: string}>;
      optionalServices?: string[];
    }): Promise<BTDevice>;
  };
}

// Common GATT service UUIDs used by 58mm / 80mm ESC/POS Bluetooth thermal printers
const PRINTER_SERVICE_UUIDS = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '0000fee7-0000-1000-8000-00805f9b34fb',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '0000ae30-0000-1000-8000-00805f9b34fb',
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
];

export interface BluetoothPrinterState {
  supported: boolean;
  connected: boolean;
  connecting: boolean;
  printing: boolean;
  deviceName: string | null;
  error: string | null;
}

export function isWebBluetoothSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  return Boolean((navigator as unknown as BTNavigator).bluetooth);
}

let activeDevice: BTDevice | null = null;
let activeChar: BTCharacteristic | null = null;
let activeState: BluetoothPrinterState = {
  supported: isWebBluetoothSupported(),
  connected: false,
  connecting: false,
  printing: false,
  deviceName: null,
  error: null,
};

const listeners = new Set<(state: BluetoothPrinterState) => void>();

function emitState(patch: Partial<BluetoothPrinterState>) {
  activeState = {...activeState, ...patch};
  listeners.forEach((fn) => fn(activeState));
}

function handleDisconnected() {
  activeDevice = null;
  activeChar = null;
  emitState({connected: false, connecting: false, printing: false, deviceName: null});
}

export function getBluetoothPrinterState(): BluetoothPrinterState {
  return activeState;
}

export function subscribeBluetoothPrinter(
  listener: (state: BluetoothPrinterState) => void,
): () => void {
  listeners.add(listener);
  listener(activeState);
  return () => {
    listeners.delete(listener);
  };
}

export async function connectBluetoothPrinter(): Promise<{
  ok: boolean;
  deviceName?: string;
  error?: string;
}> {
  const nav = navigator as unknown as BTNavigator;
  if (!nav.bluetooth) {
    const msg =
      'Browser ini belum mendukung Web Bluetooth. Gunakan Google Chrome di Android atau laptop/PC.';
    emitState({supported: false, error: msg});
    return {ok: false, error: msg};
  }

  emitState({connecting: true, error: null});
  try {
    const device = await nav.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: PRINTER_SERVICE_UUIDS,
    });

    if (!device.gatt) {
      throw new Error('Perangkat Bluetooth ini tidak mendukung layanan cetak GATT.');
    }

    if (activeDevice && activeDevice.gatt?.connected) {
      activeDevice.removeEventListener('gattserverdisconnected', handleDisconnected);
      activeDevice.gatt.disconnect();
    }

    const server = await device.gatt.connect();
    const services = await server.getPrimaryServices();

    let foundChar: BTCharacteristic | null = null;
    for (const service of services) {
      try {
        const chars = await service.getCharacteristics();
        const writable = chars.find(
          (c) => c.properties.writeWithoutResponse || c.properties.write,
        );
        if (writable) {
          foundChar = writable;
          break;
        }
      } catch {
        // Skip unreadable services and continue scanning.
      }
    }

    if (!foundChar) {
      server.disconnect();
      throw new Error(
        'Printer tersambung, tetapi jalur cetak ESC/POS tidak ditemukan. Pastikan perangkat adalah printer thermal BLE.',
      );
    }

    activeDevice = device;
    activeChar = foundChar;
    device.addEventListener('gattserverdisconnected', handleDisconnected);
    const name = device.name || 'Printer Thermal Bluetooth';
    emitState({
      connected: true,
      connecting: false,
      deviceName: name,
      error: null,
    });
    return {ok: true, deviceName: name};
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Gagal menghubungkan printer Bluetooth.';
    const cancelled =
      rawMsg.toLowerCase().includes('cancel') || rawMsg.toLowerCase().includes('user cancelled');
    const finalMsg = cancelled ? '' : rawMsg;
    emitState({
      connecting: false,
      connected: false,
      error: finalMsg || null,
    });
    return {ok: false, error: finalMsg || 'Pemilihan printer dibatalkan.'};
  }
}

export function disconnectBluetoothPrinter(): void {
  if (activeDevice) {
    activeDevice.removeEventListener('gattserverdisconnected', handleDisconnected);
    if (activeDevice.gatt?.connected) {
      activeDevice.gatt.disconnect();
    }
  }
  activeDevice = null;
  activeChar = null;
  emitState({connected: false, connecting: false, printing: false, deviceName: null, error: null});
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendRawEscPos(data: Uint8Array): Promise<void> {
  if (!activeChar || !activeDevice?.gatt?.connected) {
    throw new Error('Printer Bluetooth belum terhubung.');
  }
  const chunkSize = 100;
  for (let i = 0; i < data.length; i += chunkSize) {
    const chunk = data.slice(i, i + chunkSize);
    if (activeChar.properties.writeWithoutResponse && activeChar.writeValueWithoutResponse) {
      await activeChar.writeValueWithoutResponse(chunk);
    } else {
      await activeChar.writeValue(chunk);
    }
    await delay(25);
  }
}

// Convert Indonesian / UTF-8 strings to safe printable ASCII for universal ESC/POS compatibility
function safeAscii(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[·•]/g, '-')
    .replace(/[–—]/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function getCharsPerLine(paperWidth: '58mm' | '80mm'): number {
  return paperWidth === '80mm' ? 48 : 32;
}

class EscPosBuilder {
  private bytes: number[] = [];

  push(...values: number[]) {
    this.bytes.push(...values);
    return this;
  }

  init() {
    return this.push(0x1b, 0x40);
  }

  align(mode: 'left' | 'center' | 'right') {
    const val = mode === 'center' ? 1 : mode === 'right' ? 2 : 0;
    return this.push(0x1b, 0x61, val);
  }

  bold(on: boolean) {
    return this.push(0x1b, 0x45, on ? 1 : 0);
  }

  size(mode: 'normal' | 'tall' | 'double') {
    const val = mode === 'double' ? 0x11 : mode === 'tall' ? 0x01 : 0x00;
    return this.push(0x1d, 0x21, val);
  }

  text(str: string) {
    const clean = safeAscii(str);
    for (let i = 0; i < clean.length; i++) {
      this.bytes.push(clean.charCodeAt(i));
    }
    return this;
  }

  line(str = '') {
    return this.text(str).push(0x0a);
  }

  wrapLine(str: string, width: number) {
    const clean = safeAscii(str).trim();
    if (!clean) return this.line('');
    const words = clean.split(/\s+/);
    let current = '';
    for (const w of words) {
      if (!current) {
        current = w;
      } else if (current.length + 1 + w.length <= width) {
        current += ' ' + w;
      } else {
        this.line(current);
        current = w;
      }
    }
    if (current) this.line(current);
    return this;
  }

  row(left: string, right: string, width: number) {
    const l = safeAscii(left);
    const r = safeAscii(right);
    const maxLeft = Math.max(1, width - r.length - 1);
    const trimmedLeft = l.length > maxLeft ? l.slice(0, maxLeft) : l;
    const spaces = Math.max(1, width - trimmedLeft.length - r.length);
    return this.line(trimmedLeft + ' '.repeat(spaces) + r);
  }

  divider(width: number, char = '-') {
    return this.line(char.repeat(width));
  }

  feed(lines = 3) {
    return this.push(0x1b, 0x64, lines);
  }

  cut() {
    // Partial cut (GS V 65 16); ignored safely on tear-bar printers without cutter
    return this.push(0x1d, 0x56, 0x41, 0x10);
  }

  build(): Uint8Array {
    return new Uint8Array(this.bytes);
  }
}

export function buildEscPosReceipt(
  trx: TransactionRecord,
  settings: StoreSettings,
): Uint8Array {
  const w = getCharsPerLine(settings.paperWidth || '58mm');
  const b = new EscPosBuilder();

  b.init();
  b.align('center').bold(true).size('tall').line(settings.storeName || 'Dapur FM');
  b.size('normal').bold(false);
  if (settings.address) b.wrapLine(settings.address, w);
  if (settings.phone) b.line(`Telp: ${settings.phone}`);

  b.align('left').divider(w);
  b.row('No', trx.invoiceNo, w);
  b.row('Waktu', formatDateTime(trx.createdAt), w);
  b.row('Kasir', trx.cashierName, w);
  b.row('Tipe', trx.orderType === 'TAKEAWAY' ? 'Takeaway' : 'Dine-In', w);
  if (trx.memberName) {
    b.row('Member', trx.memberName, w);
  }

  if (trx.status === 'VOID') {
    b.divider(w, '=');
    b.align('center').bold(true).line('TRANSAKSI VOID');
    if (trx.voidReason) b.bold(false).wrapLine(trx.voidReason, w);
    b.align('left').bold(false).divider(w, '=');
  } else {
    b.divider(w);
  }

  for (const item of trx.items) {
    b.bold(true).wrapLine(`${item.name} (${item.variantName})`, w).bold(false);
    if (item.notes) {
      b.wrapLine(`  Catatan: ${item.notes}`, w);
    }
    b.row(`  ${item.qty} x ${rp(item.price)}`, rp(item.qty * item.price), w);
  }

  b.divider(w);
  b.row('Subtotal', rp(trx.subtotal), w);
  if (trx.discountAmount > 0) {
    b.row('Diskon', `-${rp(trx.discountAmount)}`, w);
  }
  if (trx.pointsDiscountAmount && trx.pointsDiscountAmount > 0) {
    b.row(`Tukar ${trx.pointsRedeemed || 0} Poin`, `-${rp(trx.pointsDiscountAmount)}`, w);
  }
  b.bold(true).row('TOTAL', rp(trx.total), w).bold(false);
  b.row(`Bayar (${trx.paymentMethod})`, rp(trx.cashReceived), w);
  if (trx.paymentMethod === 'CASH') {
    b.row('Kembali', rp(trx.changeAmount), w);
  }
  if (trx.pointsEarned && trx.pointsEarned > 0) {
    b.row('Poin Didapat', `+${trx.pointsEarned} poin`, w);
  }

  b.divider(w);
  if (settings.footerNote) {
    b.align('center').wrapLine(settings.footerNote, w);
  }
  const hasSocial =
    settings.whatsappNumber?.trim() ||
    settings.instagramHandle?.trim() ||
    settings.tiktokHandle?.trim();
  if (hasSocial) {
    b.align('center');
    if (settings.whatsappNumber?.trim()) b.line(`WA: ${settings.whatsappNumber.trim()}`);
    if (settings.instagramHandle?.trim()) {
      const ig = settings.instagramHandle.trim().replace(/^@+/, '');
      b.line(`IG: @${ig}`);
    }
    if (settings.tiktokHandle?.trim()) {
      const tt = settings.tiktokHandle.trim().replace(/^@+/, '');
      b.line(`TikTok: @${tt}`);
    }
  }
  b.feed(4).cut();

  return b.build();
}

export function buildEscPosKitchenTicket(
  trx: TransactionRecord,
  settings: StoreSettings,
): Uint8Array {
  const w = getCharsPerLine(settings.paperWidth || '58mm');
  const totalPortions = trx.items.reduce((s, i) => s + i.qty, 0);
  const b = new EscPosBuilder();

  b.init();
  b.align('center').bold(true).line('TIKET DAPUR');
  b.size('tall').line(settings.storeName || 'Dapur FM').size('normal');
  b.divider(w, '=');
  b.align('left').bold(true).row(trx.invoiceNo, formatTime(trx.createdAt), w);
  b.align('center')
    .size('tall')
    .line(trx.orderType === 'TAKEAWAY' ? 'TAKEAWAY' : 'DINE-IN')
    .size('normal')
    .bold(false);

  if (trx.status === 'VOID') {
    b.divider(w, '*');
    b.bold(true).line('BATAL / VOID').bold(false);
    if (trx.voidReason) b.wrapLine(trx.voidReason, w);
  }

  b.align('left').divider(w);
  for (const item of trx.items) {
    b.bold(true)
      .size('tall')
      .wrapLine(`${item.qty}x ${item.name} (${item.variantName})`, w)
      .size('normal')
      .bold(false);
    if (item.notes) {
      b.bold(true).wrapLine(`  >> ${item.notes}`, w).bold(false);
    }
    b.line('');
  }

  b.divider(w);
  b.bold(true).row('TOTAL PORSI', String(totalPortions), w).bold(false);
  b.line(`Kasir: ${trx.cashierName}`);
  b.feed(4).cut();

  return b.build();
}

export function buildEscPosTestPage(settings: StoreSettings): Uint8Array {
  const w = getCharsPerLine(settings.paperWidth || '58mm');
  const b = new EscPosBuilder();
  b.init();
  b.align('center').bold(true).size('tall').line(settings.storeName || 'Dapur FM');
  b.size('normal').bold(false).line('TES KONEKSI PRINTER THERMAL');
  b.divider(w);
  b.align('left');
  b.row('Lebar Kertas', settings.paperWidth || '58mm', w);
  b.row('Kolom Teks', `${w} karakter`, w);
  b.row('Waktu Tes', formatDateTime(new Date().toISOString()), w);
  b.divider(w);
  b.align('center').bold(true).line('Koneksi Bluetooth Berhasil!').bold(false);
  b.line('Printer siap mencetak struk.');
  b.feed(4).cut();
  return b.build();
}

export async function printEscPosViaBluetooth(
  bytes: Uint8Array,
): Promise<{ok: boolean; error?: string}> {
  if (!activeChar || !activeDevice?.gatt?.connected) {
    return {ok: false, error: 'Printer Bluetooth belum terhubung.'};
  }
  emitState({printing: true, error: null});
  try {
    await sendRawEscPos(bytes);
    emitState({printing: false});
    return {ok: true};
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal mengirim data ke printer Bluetooth.';
    emitState({printing: false, error: msg});
    return {ok: false, error: msg};
  }
}
