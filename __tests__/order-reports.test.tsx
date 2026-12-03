// @vitest-environment jsdom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OrderReports } from '../components/admin/OrderReports';

let container: HTMLDivElement;
let root: Root;
let fetchMock: ReturnType<typeof vi.fn>;
let createUrl: ReturnType<typeof vi.fn<typeof URL.createObjectURL>>;
const button = (label: string) => [...container.querySelectorAll<HTMLButtonElement>('button')].find(element => element.textContent?.includes(label))!;
const click = (element: HTMLElement) => act(() => element.click());

function setDate(index: number, value: string) {
  const input = container.querySelectorAll<HTMLInputElement>('input[type="date"]')[index];
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  createUrl = vi.fn<typeof URL.createObjectURL>(() => 'blob:report-download');
  vi.stubGlobal('URL', class extends URL { static createObjectURL = createUrl; static revokeObjectURL = vi.fn(); });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  container = document.createElement('div');
  container.className = 'admin-workspace';
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<OrderReports currentStatus="SHIPPED" />));
});

afterEach(() => {
  act(() => root.unmount());
  act(() => vi.runAllTimers());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('order report export', () => {
  it('summarises the chosen dates and status, and resets them together', () => {
    click(button('Report options'));
    expect(container.querySelector('.orders-report-summary')?.textContent).toContain('Shipped');
    setDate(0, '2026-10-01');
    setDate(1, '2026-10-28');
    const summary = container.querySelector('.orders-report-summary')?.textContent;
    expect(summary).toContain('1 Oct 2026');
    expect(summary).toContain('28 Oct 2026');
    click(button('Reset filters'));
    expect(container.querySelector('.orders-report-summary')?.textContent).toContain('All statusesAll dates');
    expect([...container.querySelectorAll<HTMLInputElement>('input[type="date"]')].every(input => !input.value)).toBe(true);
  });

  it('downloads all orders independently of custom filters and uses the server filename', async () => {
    const blob = new Blob(['workbook']);
    fetchMock.mockResolvedValue({ ok: true, blob: async () => blob, headers: new Headers({ 'Content-Disposition': 'attachment; filename="ORLINO-export.xlsx"' }) });
    let downloadedFile = '';
    vi.mocked(HTMLAnchorElement.prototype.click).mockImplementation(function(this: HTMLAnchorElement) { downloadedFile = this.download; });
    await act(async () => button('Export all orders').click());
    expect(fetchMock).toHaveBeenCalledWith('/api/orders/export?');
    expect(createUrl).toHaveBeenCalledWith(blob);
    expect(downloadedFile).toBe('ORLINO-export.xlsx');
    expect(button('Export all orders').disabled).toBe(false);
  });

  it('submits custom filters and recovers after a failed export', async () => {
    click(button('Report options'));
    setDate(0, '2026-10-01');
    setDate(1, '2026-10-28');
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ error: 'Please try the report again.' }) });
    await act(async () => button('Download report').click());
    expect(fetchMock).toHaveBeenCalledWith('/api/orders/export?status=SHIPPED&from=2026-10-01&to=2026-10-28');
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Please try the report again.');
    expect(button('Download report').disabled).toBe(false);
    expect(createUrl).not.toHaveBeenCalled();
  });
});
