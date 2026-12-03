// @vitest-environment jsdom

import { act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FullscreenSearchModal } from '../components/search/FullscreenSearchModal';
import { DICTIONARY } from '../lib/i18n';

const mocks = vi.hoisted(() => ({
  locale: 'en' as 'en' | 'ar',
  fetch: vi.fn(),
}));

vi.mock('@/lib/locale-context', () => ({
  useLocale: () => ({
    locale: mocks.locale,
    isRtl: mocks.locale === 'ar',
    t: DICTIONARY[mocks.locale],
  }),
}));

let container: HTMLDivElement;
let root: Root;

const render = (props?: { isOpen?: boolean; onClose?: () => void }) => {
  const isOpen = props?.isOpen ?? true;
  const onClose = props?.onClose ?? vi.fn();
  return act(() =>
    root.render(
      <StrictMode>
        <FullscreenSearchModal isOpen={isOpen} onClose={onClose} />
      </StrictMode>
    )
  );
};

beforeEach(() => {
  mocks.fetch.mockReset();
  vi.useRealTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', mocks.fetch);
  localStorage.clear();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('FullscreenSearchModal with Search History', () => {
  it('renders pill input and search history section when open', async () => {
    await render({ isOpen: true });

    const input = container.querySelector<HTMLInputElement>('input[placeholder="Search..."]');
    expect(input).not.toBeNull();

    const historyHeading = container.querySelector('h3');
    expect(historyHeading).not.toBeNull();
    expect(historyHeading!.textContent).toBe('Search History');
  });

  it('populates query when clicking on a search history item', async () => {
    localStorage.setItem('orlina_search_history_v1', JSON.stringify(['Classic Tote', 'Mini Crossbody']));
    await render({ isOpen: true });

    const historyItems = container.querySelectorAll('.group');
    expect(historyItems.length).toBeGreaterThan(0);

    const firstItem = historyItems[0];
    expect(firstItem.textContent).toContain('Classic Tote');

    await act(async () => {
      (firstItem as HTMLElement).click();
    });

    const input = container.querySelector<HTMLInputElement>('input');
    expect(input?.value).toBe('Classic Tote');
  });

  it('calls onClose when clicking Cancel button', async () => {
    const onClose = vi.fn();
    await render({ isOpen: true, onClose });

    const cancelBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Cancel'
    );
    expect(cancelBtn).toBeDefined();

    await act(async () => {
      cancelBtn!.click();
    });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('only starts a debounced search for queries with at least two characters', async () => {
    vi.useFakeTimers();
    mocks.fetch.mockImplementation(() => new Promise(() => {}));

    await render({ isOpen: false });
    await render({ isOpen: true });

    expect(container.textContent).not.toContain('Searching...');
    expect(mocks.fetch).not.toHaveBeenCalled();

    const input = container.querySelector<HTMLInputElement>('input')!;
    const changeQuery = (value: string) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };

    await act(async () => changeQuery('b'));
    expect(container.textContent).not.toContain('Searching...');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(mocks.fetch).not.toHaveBeenCalled();

    await act(async () => changeQuery('ba'));
    expect(container.textContent).not.toContain('Searching...');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(399);
    });
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain('Searching...');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('Searching...');
  });
});
