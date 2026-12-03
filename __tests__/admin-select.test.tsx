// @vitest-environment jsdom

import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminSelect, type AdminSelectOption } from '../components/admin/AdminSelect';
import { OrderStatusSelect } from '../components/admin/OrderStatusSelect';

const options: AdminSelectOption[] = [
  { value: 'cairo', label: 'Cairo', description: 'القاهرة', detail: 'EGP 65' },
  { value: 'giza', label: 'Giza', description: 'الجيزة', detail: 'EGP 75', disabled: true },
  { value: 'alex', label: 'Alexandria', description: 'الإسكندرية', detail: 'EGP 85' },
];

let container: HTMLDivElement;
let root: Root;

function trigger() { return document.body.querySelector<HTMLButtonElement>('.boutique-select-trigger')!; }
function key(target: Element, key: string, shiftKey = false) {
  act(() => { target.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true })); });
}
function click(target: HTMLElement) { act(() => target.click()); }
function searchFor(value: string) {
  const input = document.body.querySelector<HTMLInputElement>('input')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
  container = document.createElement('div');
  container.className = 'admin-workspace';
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('admin shipping and status menus', () => {
  it('portals the menu outside clipped or transformed admin containers', () => {
    act(() => root.render(<article style={{ overflow: 'hidden' }}><AdminSelect value="cairo" options={options} onChange={() => {}} label="Shipping area" /></article>));
    click(trigger());
    const menu = document.body.querySelector<HTMLElement>('.boutique-select-menu')!;
    expect(menu.parentElement).toBe(document.body);
    expect(menu.style.position).toBe('fixed');
    expect(menu.style.width).toBe('280px');
    expect(document.activeElement?.getAttribute('role')).toBe('listbox');
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
  });

  it('skips disabled shipping areas with arrow keys and selects with Enter', () => {
    const onChange = vi.fn();
    act(() => root.render(<AdminSelect value="cairo" options={options} onChange={onChange} label="Shipping area" />));
    key(trigger(), 'ArrowDown');
    const list = document.body.querySelector('[role="listbox"]')!;
    key(list, 'ArrowDown');
    expect(document.body.querySelector('[data-active="true"]')?.textContent).toContain('Alexandria');
    key(list, 'Enter');
    expect(onChange).toHaveBeenCalledWith('alex');
    expect(document.body.querySelector('[role="listbox"]')).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it('searches Arabic names and does not submit the surrounding order form', () => {
    const submit = vi.fn(event => event.preventDefault());
    const onChange = vi.fn();
    act(() => root.render(<form onSubmit={submit}><AdminSelect value="cairo" options={options} onChange={onChange} label="Shipping area" searchable /></form>));
    click(trigger());
    searchFor('الإسكندرية');
    const visible = document.body.querySelectorAll('[role="option"]');
    expect(visible).toHaveLength(1);
    expect(visible[0].textContent).toContain('Alexandria');
    key(document.body.querySelector('input')!, 'Enter');
    expect(onChange).toHaveBeenCalledWith('alex');
    expect(submit).not.toHaveBeenCalled();
  });

  it('shows an empty search result and closes with Escape without changing the order', () => {
    const onChange = vi.fn();
    act(() => root.render(<AdminSelect value="cairo" options={options} onChange={onChange} label="Shipping area" searchable />));
    click(trigger());
    searchFor('no such place');
    expect(document.body.querySelector('[role="status"]')?.textContent).toBe('No matching options.');
    key(document.body.querySelector('input')!, 'Enter');
    expect(onChange).not.toHaveBeenCalled();
    key(document.body.querySelector('input')!, 'Escape');
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger());
  });

  it('rejects disabled choices and resets search when reopened', () => {
    const onChange = vi.fn();
    act(() => root.render(<AdminSelect value="cairo" options={options} onChange={onChange} label="Shipping area" searchable />));
    click(trigger());
    click(document.body.querySelector<HTMLElement>('[aria-disabled="true"]')!);
    expect(onChange).not.toHaveBeenCalled();
    searchFor('Cairo');
    key(document.body.querySelector('input')!, 'Escape');
    click(trigger());
    expect(document.body.querySelectorAll('[role="option"]')).toHaveLength(3);
  });

  it('closes on an outside click, Tab, and when disabled while open', () => {
    const render = (disabled = false) => act(() => root.render(<AdminSelect value="cairo" options={options} onChange={() => {}} label="Shipping area" disabled={disabled} />));
    render();
    click(trigger());
    act(() => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })));
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    click(trigger());
    key(document.body.querySelector('[role="listbox"]')!, 'Tab');
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    click(trigger());
    render(true);
    expect(document.body.querySelector('[role="listbox"]')).toBeNull();
    click(trigger());
    expect(document.body.querySelector('[role="listbox"]')).toBeNull();
  });

  it('includes returned and refunded in report filters and supports controlled updates', () => {
    function ReportFilter() {
      const [value, setValue] = useState('');
      return <OrderStatusSelect value={value} onChange={setValue} label="Report status" includeAll compact />;
    }
    act(() => root.render(<ReportFilter />));
    click(trigger());
    const choices = [...document.body.querySelectorAll<HTMLElement>('[role="option"]')];
    expect(choices).toHaveLength(8);
    expect(choices.some(option => option.textContent?.includes('Returned'))).toBe(true);
    click(choices.find(option => option.textContent?.includes('Refunded'))!);
    expect(trigger().textContent).toContain('Refunded');
  });
});
