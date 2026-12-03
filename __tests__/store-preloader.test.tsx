// @vitest-environment jsdom

import { act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StoreExperienceEffects } from '../components/layout/StoreExperienceEffects';

vi.mock('next/navigation', () => ({ usePathname: () => '/' }));
vi.mock('@/lib/locale-context', () => ({ useLocale: () => ({ isRtl: false }) }));
vi.mock('@/components/ui/BrandLogo', () => ({ BrandLogo: () => <span data-testid="brand-logo">Orlina</span> }));

let container: HTMLDivElement;
let root: Root;
const loader = () => container.querySelector('.store-preloader');
const render = () => act(() => root.render(<StrictMode><StoreExperienceEffects /></StrictMode>));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
  window.sessionStorage.clear();
  document.body.style.overflow = 'auto';
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.style.overflow = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('store preloader disabled / removed', () => {
  it('does not render the preloader overlay', () => {
    render();
    expect(loader()).toBeNull();
  });

  it('keeps body scrolling unlocked without overflow: hidden', () => {
    document.body.style.overflow = 'auto';
    render();
    expect(document.body.style.overflow).toBe('auto');
  });

  it('renders immediately without holding page rendering for timers', () => {
    render();
    expect(loader()).toBeNull();
    act(() => vi.advanceTimersByTime(2000));
    expect(loader()).toBeNull();
  });

  it('renders the store scroll progress bar', () => {
    render();
    expect(container.querySelector('.store-scroll-progress')).not.toBeNull();
  });
});
