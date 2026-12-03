import { describe, it, expect } from 'vitest';
import ExcelJS from 'exceljs';
import { sanitizeExcelValue, generateOrdersExcelWorkbook, ExportOrderRecord } from '../lib/excel';

/** Paid in full by InstaPay. */
const baseOrder: ExportOrderRecord = {
  id: 'ord-1',
  orderNumber: 'ORL-2610-1001',
  createdAt: new Date('2026-01-15T10:20:00Z'),
  customerName: 'Fatma Mahmoud',
  primaryPhone: '01012345678',
  secondaryPhone: null,
  governorateNameEn: 'Cairo',
  governorateNameAr: 'القاهرة',
  city: 'New Cairo',
  streetAddress: '15 Street 9, Villa 12',
  buildingDetails: 'Apt 4',
  deliveryNotes: 'Call before arriving',
  orderStatus: 'CONFIRMED',
  paymentStatus: 'VERIFIED',
  paymentMethod: 'INSTAPAY',
  subtotal: 1850,
  discountTotal: 0,
  shippingFee: 65,
  finalTotal: 1915,
  requiredDeposit: 1915,
  verifiedDeposit: 1915,
  remainingDue: 0,
  internalNotes: 'VIP customer',
  items: [{
    id: 'item-1', productNameEn: 'Signature Monogram Tote', productNameAr: 'حقيبة توت كلاسيكية', colorNameEn: 'Classic Noir', colorNameAr: 'أسود',
    sku: 'ORL-TOTE-BLK-1', quantity: 1, unitPrice: 1850, subtotal: 1850,
  }],
  payment: null,
};

/** Cash on delivery in a governorate that takes the delivery fee as a deposit (receipt uploaded). */
const depositOrder: ExportOrderRecord = {
  ...baseOrder,
  id: 'ord-2', orderNumber: 'ORL-2610-1002', customerName: '=HYPERLINK("http://x")', primaryPhone: '01198765432', secondaryPhone: '01055555555',
  governorateNameEn: 'Alexandria', governorateNameAr: 'الإسكندرية', city: 'Smouha', streetAddress: '4 Fawzy Moaz St', buildingDetails: null,
  orderStatus: 'PENDING', paymentStatus: 'PENDING', paymentMethod: 'COD',
  subtotal: 1400, shippingFee: 85, finalTotal: 1485, requiredDeposit: 85, verifiedDeposit: 0, remainingDue: 1485,
  payment: { amountClaimed: 85, amountVerified: 0, status: 'PENDING', reviewerName: null, reviewedAt: null, proof: { id: 'proof-2' } },
  items: [
    { id: 'item-2', productNameEn: 'Mini Bag', productNameAr: 'حقيبة ميني', colorNameEn: 'Rose', colorNameAr: 'وردي', sku: 'MIN-RSE', quantity: 2, unitPrice: 500, subtotal: 1000 },
    { id: 'item-3', productNameEn: '', productNameAr: 'كلاتش سهرة', colorNameEn: 'Gold', colorNameAr: 'ذهبي', sku: 'CLT-GLD', quantity: 1, unitPrice: 400, subtotal: 400 },
  ],
};

async function load(orders: ExportOrderRecord[]) {
  const buffer = await generateOrdersExcelWorkbook(orders, { generatedAt: new Date('2026-01-17T12:00:00Z'), siteUrl: 'https://shop.example' });
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(buffer as unknown as Parameters<typeof book.xlsx.load>[0]);
  return { buffer, book, sheet: book.worksheets[0] };
}

const valueOf = (cell: ExcelJS.Cell) => {
  const value = cell.value;
  if (value && typeof value === 'object' && 'result' in value) return value.result;
  return value;
};

describe('Excel orders export', () => {
  it('sanitizes malicious formula injection strings starting with =, +, -, @', () => {
    expect(sanitizeExcelValue('=SUM(A1:A10)')).toBe("'=SUM(A1:A10)");
    expect(sanitizeExcelValue('+cmd|/c calc')).toBe("'+cmd|/c calc");
    expect(sanitizeExcelValue('-2+3*4')).toBe("'-2+3*4");
    expect(sanitizeExcelValue('@HYPERLINK("http://attacker.com")')).toBe("'@HYPERLINK(\"http://attacker.com\")");
    expect(sanitizeExcelValue('ORL-2026-1001')).toBe('ORL-2026-1001');
    expect(sanitizeExcelValue(1500)).toBe(1500);
  });

  it('is one simple English sheet, left to right, with the table on the first row', async () => {
    const { buffer, book, sheet } = await load([baseOrder]);
    expect(buffer[0]).toBe(0x50);
    expect(buffer[1]).toBe(0x4b);
    expect(book.worksheets.map((worksheet) => worksheet.name)).toEqual(['Orders']);
    expect(Array.from({ length: 13 }, (_, index) => sheet.getCell(1, index + 1).value)).toEqual([
      'Customer Name', 'Mobile', 'Address', 'Order Number', 'Area', 'Governorate', 'Product',
      'Order Price', 'Delivery', 'Total', 'Payment Method', 'Deposit', 'Due on Delivery',
    ]);
    expect(sheet.columnCount).toBe(13);
    expect(sheet.views[0]).toMatchObject({ state: 'frozen', ySplit: 1, rightToLeft: false });
    expect(sheet.getCell('A1').font).toMatchObject({ name: 'Arial', bold: true });
    // Plain: no filters, links, colours or merged cells.
    expect(sheet.autoFilter).toBeFalsy();
    expect(sheet.model.merges ?? []).toEqual([]);
    expect(sheet.getCell('D2').value).toBe('ORL-2610-1001');
    expect(sheet.getCell('C2').font).toEqual({ name: 'Arial', size: 11 });
    expect(sheet.getCell('C2').fill ?? { pattern: 'none' }).toMatchObject({ pattern: 'none' });
    expect(sheet.getRow(2).height).toBeUndefined();
  });

  it('puts one order per row in English with the delivery, product and payment details', async () => {
    const { sheet } = await load([baseOrder, depositOrder]);
    const row = (rowNumber: number) => Array.from({ length: 13 }, (_, index) => valueOf(sheet.getCell(rowNumber, index + 1)));
    expect(row(2)).toEqual([
      'Fatma Mahmoud', '01012345678', '15 Street 9, Villa 12\nApt 4', 'ORL-2610-1001', 'New Cairo', 'Cairo',
      '1 x Signature Monogram Tote - Classic Noir',
      // Paid in full by InstaPay: the whole total is the deposit, nothing due on delivery.
      1850, 65, 1915, 'InstaPay', 1915, 0,
    ]);
    expect(row(3)).toEqual([
      '\'=HYPERLINK("http://x")', '01198765432\n01055555555', '4 Fawzy Moaz St', 'ORL-2610-1002', 'Smouha', 'Alexandria',
      // Every product on its own line; the Arabic name only when no English one is saved.
      '2 x Mini Bag - Rose\n1 x كلاتش سهرة - Gold',
      // Cash on delivery with the delivery fee as a deposit: the courier collects the rest.
      1400, 85, 1485, 'Cash on Delivery', 85, 1400,
    ]);
    expect(sheet.getCell('B2').numFmt).toBe('@');
    expect(sheet.getCell('H2').numFmt).toBe('#,##0');
    expect(sheet.getCell('C2').alignment).toMatchObject({ horizontal: 'left', wrapText: true });
  });

  it('takes the discount off the order price so price + delivery = total', async () => {
    const { sheet } = await load([{ ...depositOrder, discountTotal: 140, finalTotal: 1345, remainingDue: 1345 }]);
    expect([sheet.getCell('H2').value, sheet.getCell('I2').value, sheet.getCell('J2').value]).toEqual([1260, 85, 1345]);
    expect(sheet.getCell('M2').value).toBe(1260);
  });

  it('shows two decimals only in a column that needs them', async () => {
    const { sheet } = await load([{ ...depositOrder, shippingFee: 81.5, finalTotal: 1481.5, remainingDue: 1481.5 }]);
    expect(sheet.getCell('I2').numFmt).toBe('#,##0.00');
    expect(sheet.getCell('H2').numFmt).toBe('#,##0');
  });

  it('ends with a Total row: number of orders and the sum of every amount', async () => {
    const { sheet } = await load([baseOrder, depositOrder]);
    expect(sheet.getCell('A4').value).toBe('Total (2 orders)');
    expect(sheet.getCell('A4').font.bold).toBe(true);
    const totals = Object.fromEntries(['H', 'I', 'J', 'L', 'M'].map((letter) => [letter, sheet.getCell(`${letter}4`).value]));
    expect(totals).toEqual({
      H: { formula: 'SUM(H2:H3)', result: 3250 },
      I: { formula: 'SUM(I2:I3)', result: 150 },
      J: { formula: 'SUM(J2:J3)', result: 3400 },
      L: { formula: 'SUM(L2:L3)', result: 2000 },
      M: { formula: 'SUM(M2:M3)', result: 1400 },
    });
  });

  it('shows no deposit and nothing due for a cancelled cash order', async () => {
    const { sheet } = await load([{ ...depositOrder, orderStatus: 'CANCELLED', payment: null }]);
    expect(sheet.getCell('L2').value).toBe(0);
    expect(sheet.getCell('M2').value).toBe(0);
    expect(sheet.getCell('J2').value).toBe(1485);
  });

  it('explains an empty export instead of leaving a blank sheet', async () => {
    const { sheet } = await load([]);
    expect(sheet.getCell('A2').value).toBe('No orders match this report.');
  });
});
