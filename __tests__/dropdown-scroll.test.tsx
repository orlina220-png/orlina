// @vitest-environment jsdom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Select } from '../components/ui/Select';
import { ShippingGovernorateSelect } from '../components/checkout/ShippingGovernorateSelect';

let container: HTMLDivElement;
let root: Root;
const choices = Array.from({ length: 20 }, (_, index) => ({ value: String(index), label: 'Area ' + index }));

function trigger() { return container.querySelector<HTMLButtonElement>('button')!; }
function click(element: HTMLElement) { act(() => element.click()); }
function key(element: Element, key: string) {
  act(() => element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));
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
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('dropdown scrolling and placement regressions', () => {
  it('opens and navigates without asking the browser to scroll the page', () => {
    act(() => root.render(<Select value="0" options={choices} onChange={() => {}} label="Area" />));
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    document.documentElement.scrollTop = 850;
    container.scrollTop = 200;
    click(trigger());
    const list = document.body.querySelector<HTMLElement>('[role="listbox"]')!;
    const last = list.lastElementChild as HTMLElement;
    Object.defineProperty(list, 'clientHeight', { configurable: true, value: 150 });
    Object.defineProperty(last, 'offsetTop', { configurable: true, value: 760 });
    Object.defineProperty(last, 'offsetHeight', { configurable: true, value: 40 });
    key(list, 'End');
    expect(list.scrollTop).toBe(650);
    expect(document.documentElement.scrollTop).toBe(850);
    expect(container.scrollTop).toBe(200);
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    key(list, 'Escape');
    expect(focus.mock.calls.every(args => args[0]?.preventScroll === true)).toBe(true);
  });

  it('anchors above a low trigger and stays inside a narrow RTL viewport', () => {
    vi.stubGlobal('innerWidth', 320);
    vi.stubGlobal('innerHeight', 600);
    act(() => root.render(<Select value="0" options={choices} onChange={() => {}} label="Area" dir="rtl" />));
    vi.spyOn(trigger(), 'getBoundingClientRect').mockReturnValue({ top: 480, bottom: 530, left: 20, right: 200, width: 180, height: 50, x: 20, y: 480, toJSON() {} });
    click(trigger());
    const menu = document.body.querySelector<HTMLElement>('.boutique-select-menu')!;
    expect(menu.parentElement).toBe(document.body);
    expect(menu.style.position).toBe('fixed');
    expect(menu.dataset.placement).toBe('top');
    expect(menu.style.top).toBe('');
    expect(menu.style.bottom).toBe('127px');
    expect(menu.style.left).toBe('12px');
    expect(menu.style.width).toBe('280px');
    expect(menu.getAttribute('dir')).toBe('rtl');
  });

  it('makes closing menus inert and cancels the removal timer when reopened quickly', () => {
    vi.useFakeTimers();
    act(() => root.render(<Select value="0" options={choices} onChange={() => {}} label="Area" />));
    click(trigger());
    key(document.body.querySelector('[role="listbox"]')!, 'Escape');
    const closing = document.body.querySelector<HTMLElement>('.boutique-select-menu')!;
    expect(closing.getAttribute('aria-hidden')).toBe('true');
    expect(closing.hasAttribute('inert')).toBe(true);
    click(trigger());
    act(() => vi.advanceTimersByTime(200));
    expect(document.body.querySelector('[role="listbox"]')).not.toBeNull();
    click(trigger());
    act(() => vi.advanceTimersByTime(200));
    expect(document.body.querySelector('.boutique-select-menu')).toBeNull();
  });

  it('searches Arabic governorates through the body portal and preserves the selected shipping code', () => {
    const onChange = vi.fn();
    act(() => root.render(<ShippingGovernorateSelect value="cairo" onChange={onChange} isRtl governorates={[
      { id: '1', code: 'cairo', nameEn: 'Cairo', nameAr: 'القاهرة', shippingFee: 65, isActive: true },
      { id: '2', code: 'alex', nameEn: 'Alexandria', nameAr: 'الإسكندرية', shippingFee: 85, isActive: true },
      { id: '3', code: 'giza', nameEn: 'Giza', nameAr: 'الجيزة', shippingFee: 75, isActive: false },
    ]} />));
    click(trigger());
    const input = document.body.querySelector<HTMLInputElement>('[role="combobox"]')!;
    expect(input.placeholder).toBe('ابحث عن محافظة...');
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'الإسكندرية');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(document.body.querySelectorAll('[role="option"]')).toHaveLength(1);
    key(input, 'Enter');
    expect(onChange).toHaveBeenCalledWith('alex');
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
  });
});
