import ExcelJS from 'exceljs';
import { roundEgp } from './money';
import { getOrderPaymentSummary } from './order-payment-summary';

/**
 * ORLINA orders export: one simple English sheet, left to right, one row per order:
 * Customer Name · Mobile · Address · Order Number · Area · Governorate · Product ·
 * Order Price · Delivery · Total · Payment Method · Deposit · Due on Delivery, then a Total row.
 * Plain styling: bold header, thin borders, rows that size themselves to their text.
 */

export function sanitizeExcelValue(value: string): string;
export function sanitizeExcelValue<T>(value: T): T;
export function sanitizeExcelValue(value: unknown): unknown {
  return typeof value === 'string' && /^[=+@-]/.test(value.trim()) ? `'${value}` : value;
}

export interface ExportOrderRecord {
  id: string; orderNumber: string; createdAt: Date; customerName: string; primaryPhone: string;
  secondaryPhone: string | null; governorateNameEn: string; governorateNameAr: string;
  city: string; streetAddress: string; buildingDetails: string | null; deliveryNotes: string | null;
  orderStatus: string; paymentStatus: string; paymentMethod: string; subtotal: number; discountTotal: number;
  shippingFee: number; finalTotal: number; requiredDeposit: number; verifiedDeposit: number;
  remainingDue: number; internalNotes: string | null;
  items: Array<{ id: string; productNameEn: string; productNameAr: string; colorNameEn: string; colorNameAr: string; sku: string; quantity: number; unitPrice: number; subtotal: number }>;
  payment?: {
    amountClaimed: number; amountVerified: number; status: string; reviewerName: string | null; reviewedAt: Date | null;
    reviewerNotes?: string | null; transferFromName?: string | null; transferFromAccount?: string | null;
    proof?: { id: string } | null;
  } | null;
}

export interface OrdersWorkbookOptions {
  /** What the export contains, e.g. "All statuses · All dates" or "12 selected orders". */
  scope?: string;
  /** Kept for callers; the simple sheet has no links. */
  siteUrl?: string;
  generatedAt?: Date;
}

const FONT = 'Arial';
const HEADER_FILL = 'FFF2F2F2';
const BORDER_COLOR = 'FFD0D0D0';
const border = (): Partial<ExcelJS.Borders> => {
  const line: Partial<ExcelJS.Border> = { style: 'thin', color: { argb: BORDER_COLOR } };
  return { top: line, bottom: line, left: line, right: line };
};

const PAYMENT_METHOD: Record<string, string> = { COD: 'Cash on Delivery', INSTAPAY: 'InstaPay', WALLET: 'Mobile Wallet' };
/** Nothing is collected on these. */
const CLOSED_STATUSES = new Set(['CANCELLED', 'RETURNED', 'REFUNDED']);

type Key =
  | 'customer' | 'phone' | 'address' | 'orderNumber' | 'area' | 'governorate' | 'products'
  | 'orderPrice' | 'delivery' | 'total' | 'paymentMethod' | 'deposit' | 'dueOnDelivery';
interface Column { key: Key; header: string; width: number; money?: boolean; text?: boolean }

const COLUMNS: Column[] = [
  { key: 'customer', header: 'Customer Name', width: 22 },
  { key: 'phone', header: 'Mobile', width: 15, text: true },
  { key: 'address', header: 'Address', width: 32 },
  { key: 'orderNumber', header: 'Order Number', width: 16, text: true },
  { key: 'area', header: 'Area', width: 16 },
  { key: 'governorate', header: 'Governorate', width: 14 },
  { key: 'products', header: 'Product', width: 34 },
  { key: 'orderPrice', header: 'Order Price', width: 13, money: true },
  { key: 'delivery', header: 'Delivery', width: 10, money: true },
  { key: 'total', header: 'Total', width: 12, money: true },
  { key: 'paymentMethod', header: 'Payment Method', width: 18 },
  { key: 'deposit', header: 'Deposit', width: 11, money: true },
  { key: 'dueOnDelivery', header: 'Due on Delivery', width: 17, money: true },
];

function columnLetter(index: number) {
  return String.fromCharCode(64 + index);
}

/** Whole pounds show without ".00"; a column switches to two decimals only if it needs them. */
function moneyFormat(values: number[]) {
  return values.some((value) => Math.abs(value - Math.round(value)) > 0.004) ? '#,##0.00' : '#,##0';
}

function orderRow(order: ExportOrderRecord): Record<Key, string | number> {
  // Same rules as the printed invoice: a deposit counts once it is verified or its receipt is in.
  const payment = getOrderPaymentSummary({
    finalTotal: order.finalTotal,
    requiredDeposit: order.requiredDeposit,
    verifiedDeposit: order.verifiedDeposit,
    remainingDue: order.remainingDue,
    paymentStatus: order.paymentStatus,
    hasPaymentProof: Boolean(order.payment?.proof) || (order.payment?.proof === undefined && (order.payment?.amountClaimed ?? 0) > 0),
    amountClaimed: order.payment?.amountClaimed ?? 0,
  });
  return {
    customer: order.customerName,
    phone: [order.primaryPhone, order.secondaryPhone].filter(Boolean).join('\n'),
    address: [order.streetAddress, order.buildingDetails].filter(Boolean).join('\n'),
    orderNumber: order.orderNumber,
    area: order.city,
    governorate: order.governorateNameEn || order.governorateNameAr,
    // One line per product: quantity x name - colour.
    products: order.items
      .map((item) => `${item.quantity} x ${item.productNameEn || item.productNameAr} - ${item.colorNameEn || item.colorNameAr}`)
      .join('\n'),
    // Products after any discount, so order price + delivery = total.
    orderPrice: roundEgp(Math.max(0, order.finalTotal - order.shippingFee)),
    delivery: order.shippingFee,
    total: order.finalTotal,
    paymentMethod: PAYMENT_METHOD[order.paymentMethod] ?? order.paymentMethod,
    // Paid in advance: the delivery fee in governorates that require it, or the full total for transfers.
    deposit: payment.depositCredit,
    dueOnDelivery: CLOSED_STATUSES.has(order.orderStatus) ? 0 : payment.amountDue,
  };
}

export async function generateOrdersExcelWorkbook(orders: ExportOrderRecord[], options: OrdersWorkbookOptions = {}): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'ORLINA';
  workbook.title = 'ORLINA orders';
  workbook.created = options.generatedAt ?? new Date();

  const rows = orders.map(orderRow);
  const formats = Object.fromEntries(COLUMNS.filter((column) => column.money).map((column) => [column.key, moneyFormat(rows.map((row) => Number(row[column.key])))]));

  const sheet = workbook.addWorksheet('Orders');
  sheet.columns = COLUMNS.map(({ key, width }) => ({ key, width }));

  const header = sheet.getRow(1);
  COLUMNS.forEach((column, index) => {
    const cell = header.getCell(index + 1);
    cell.value = column.header;
    cell.font = { name: FONT, size: 11, bold: true };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = border();
  });

  // No row heights are set: Excel, Google Sheets and phone viewers size each row to its text.
  rows.forEach((values, index) => {
    const row = sheet.getRow(index + 2);
    COLUMNS.forEach((column, columnIndex) => {
      const cell = row.getCell(columnIndex + 1);
      cell.value = sanitizeExcelValue(values[column.key]);
      cell.font = { name: FONT, size: 11 };
      cell.border = border();
      if (column.money) {
        cell.numFmt = formats[column.key];
        cell.alignment = { vertical: 'top', horizontal: 'right' };
      } else {
        cell.alignment = { vertical: 'top', horizontal: 'left', wrapText: true };
        if (column.text) cell.numFmt = '@';
      }
    });
  });

  if (rows.length === 0) {
    const cell = sheet.getCell(2, 1);
    cell.value = 'No orders match this report.';
    cell.font = { name: FONT, size: 11, italic: true };
  } else {
    // Total row: number of orders and the sum of every amount column.
    const totalRow = sheet.getRow(rows.length + 2);
    const lastDataRow = rows.length + 1;
    COLUMNS.forEach((column, index) => {
      const cell = totalRow.getCell(index + 1);
      if (index === 0) cell.value = `Total (${rows.length} ${rows.length === 1 ? 'order' : 'orders'})`;
      if (column.money) {
        const letter = columnLetter(index + 1);
        cell.value = { formula: `SUM(${letter}2:${letter}${lastDataRow})`, result: roundEgp(rows.reduce((sum, values) => sum + Number(values[column.key]), 0)) };
        cell.numFmt = formats[column.key];
        cell.alignment = { horizontal: 'right' };
      }
      cell.font = { name: FONT, size: 11, bold: true };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } };
      cell.border = border();
    });
  }

  sheet.views = [{ state: 'frozen', ySplit: 1, xSplit: 0, topLeftCell: 'A2', rightToLeft: false, zoomScale: 100 }];
  sheet.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:1' };

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
