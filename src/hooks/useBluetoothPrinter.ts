import {useCallback, useEffect, useState} from 'react';
import type {StoreSettings, TransactionRecord} from '../types/pos';
import {
  buildEscPosKitchenTicket,
  buildEscPosReceipt,
  buildEscPosTestPage,
  connectBluetoothPrinter,
  disconnectBluetoothPrinter,
  getBluetoothPrinterState,
  printEscPosViaBluetooth,
  subscribeBluetoothPrinter,
  type BluetoothPrinterState,
} from '../utils/bluetoothPrinter';

export function useBluetoothPrinter() {
  const [state, setState] = useState<BluetoothPrinterState>(() => getBluetoothPrinterState());

  useEffect(() => {
    return subscribeBluetoothPrinter(setState);
  }, []);

  const connect = useCallback(() => connectBluetoothPrinter(), []);
  const disconnect = useCallback(() => disconnectBluetoothPrinter(), []);

  const printReceipt = useCallback((trx: TransactionRecord, settings: StoreSettings) => {
    const bytes = buildEscPosReceipt(trx, settings);
    return printEscPosViaBluetooth(bytes);
  }, []);

  const printKitchenTicket = useCallback((trx: TransactionRecord, settings: StoreSettings) => {
    const bytes = buildEscPosKitchenTicket(trx, settings);
    return printEscPosViaBluetooth(bytes);
  }, []);

  const printTest = useCallback((settings: StoreSettings) => {
    const bytes = buildEscPosTestPage(settings);
    return printEscPosViaBluetooth(bytes);
  }, []);

  return {
    ...state,
    connect,
    disconnect,
    printReceipt,
    printKitchenTicket,
    printTest,
  };
}
