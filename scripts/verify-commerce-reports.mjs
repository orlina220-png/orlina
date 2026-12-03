import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';
import sharp from 'sharp';
import { PrismaClient } from '@prisma/client';

try { process.loadEnvFile('.env'); } catch { /* Environment can be supplied by the caller. */ }
const base = process.env.VERIFY_BASE_URL || 'http://localhost:3000';
const output = path.resolve('outputs/report-category-refresh');
const db = new PrismaClient();
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const color = (argb, fallback) => argb ? `#${argb.slice(-6)}` : fallback;

// Static previews use the saved workbook's dimensions, values and cell styles.
// They are not a substitute for a native Excel print preview.
async function preview(sheet) {
  const columns = sheet.columns.filter(column => !column.hidden);
  const widths = columns.map(column => Math.round((column.width || 15) * 7 + 5));
  const rows = Array.from({ length: Math.min(sheet.rowCount, 6) }, (_, index) => sheet.getRow(index + 1));
  const heights = rows.map(row => Math.round((row.height || 36) * 4 / 3));
  const width = widths.reduce((sum, value) => sum + value, 0);
  const height = heights.reduce((sum, value) => sum + value, 0);
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="white"/>`;
  let y = 0;
  for (const [rowIndex, row] of rows.entries()) {
    let x = 0;
    for (const [index, column] of columns.entries()) {
      const cell = row.getCell(column.number);
      if (row.number <= 2 && index > 0) continue;
      const cellWidth = row.number <= 2 ? width : widths[index];
      const cellHeight = heights[rowIndex];
      const fontSize = (cell.font?.size || 13) * 4 / 3;
      svg += `<rect x="${x}" y="${y}" width="${cellWidth}" height="${cellHeight}" fill="${color(cell.fill?.fgColor?.argb, '#ffffff')}"/>`;
      let value = cell.value?.result ?? cell.value ?? '';
      if (value instanceof Date) value = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(value);
      else if (typeof value === 'number' && cell.numFmt?.includes('0.00')) value = value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const capacity = Math.max(4, Math.floor((cellWidth - 22) / (fontSize * .55)));
      const lines = [];
      for (const paragraph of String(value).split('\n')) {
        let line = '';
        for (const word of paragraph.split(' ')) {
          if (line && (line.length + word.length + 1) > capacity) { lines.push(line); line = ''; }
          line += (line ? ' ' : '') + word;
        }
        lines.push(line);
      }
      const lineHeight = fontSize * 1.15;
      const top = y + Math.max(7, (cellHeight - lines.length * lineHeight) / 2) + fontSize;
      const alignment = cell.alignment?.horizontal;
      const anchor = alignment === 'right' ? 'end' : alignment === 'center' ? 'middle' : 'start';
      const textX = alignment === 'right' ? x + cellWidth - 10 : alignment === 'center' ? x + cellWidth / 2 : x + 10;
      svg += `<text font-family="Arial" font-size="${fontSize}" font-weight="${cell.font?.bold ? 700 : 400}" fill="${color(cell.font?.color?.argb, '#263442')}" text-anchor="${anchor}">${lines.map((line, lineIndex) => `<tspan x="${textX}" y="${top + lineIndex * lineHeight}">${escape(line)}</tspan>`).join('')}</text>`;
      if (row.number >= 4) svg += `<path d="M${x} ${y + cellHeight - 1}h${cellWidth}" stroke="#e2e7ec"/>`;
      x += widths[index];
    }
    y += heights[rowIndex];
  }
  await sharp(Buffer.from(svg + '</svg>')).png().toFile(path.join(output, `${sheet.name.replaceAll(' ', '-').toLowerCase()}.png`));
}

try {
  const login = await fetch(`${base}/api/admin/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: process.env.ADMIN_BOOTSTRAP_USERNAME || process.env.ADMIN_BOOTSTRAP_EMAIL, password: process.env.ADMIN_BOOTSTRAP_PASSWORD }) });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie')?.split(';')[0];
  assert(cookie);
  const headers = { Cookie: cookie };
  const response = await fetch(`${base}/api/orders/export`, { headers });
  assert.equal(response.status, 200);
  const buffer = Buffer.from(await response.arrayBuffer());
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  assert.deepEqual(workbook.worksheets.map(sheet => sheet.name), ['Orders', 'Order Items', 'Order Totals', 'Payments']);
  const source = await db.order.findMany({ include: { items: true, payment: true } });
  const main = workbook.getWorksheet('Orders');
  assert.equal(main.actualRowCount - 3, source.length || 1);
  for (const order of source) {
    const row = [...Array(main.rowCount - 4)].map((_, index) => main.getRow(index + 5)).find(row => row.getCell(1).value === order.orderNumber);
    assert(row, 'Every saved order is exported');
    assert.equal(row.getCell(4).value, order.primaryPhone);
    assert.equal(row.getCell(9).value, order.finalTotal);
    assert.equal(row.getCell(10).value, order.verifiedDeposit);
    assert.equal(row.getCell(11).value, order.remainingDue);
    assert(row.height >= 36);
    const financial = workbook.getWorksheet('Order Totals').getRow(row.number);
    // Export order and source lookup are keyed by order number, not source query order.
    assert.equal(financial.getCell(1).value, order.orderNumber);
    assert.equal(financial.getCell(8).value, order.payment?.amountClaimed ?? null);
    assert.equal(financial.getCell(9).value, order.verifiedDeposit);
  }
  const categories = await fetch(`${base}/admin/categories`, { headers });
  assert.equal(categories.status, 200);
  assert((await categories.text()).includes('Add a category'));
  await fs.mkdir(output, { recursive: true });
  await fs.writeFile(path.join(output, 'orders-report.xlsx'), buffer);
  for (const sheet of workbook.worksheets) await preview(sheet);
  console.log(`PASS ${source.length} exported orders reconcile with saved phone numbers, totals, verified deposits and balances`);
  console.log('PASS recorded claimed deposits, readable workbook styles and authenticated categories page');
  console.log('Saved orders-report.xlsx and static previews in outputs/report-category-refresh');
} finally { await db.$disconnect(); }
