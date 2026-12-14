'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';
import { useAnimatedDisclosure } from './useAnimatedDisclosure';

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
  icon?: ReactNode;
  detail?: ReactNode;
  disabled?: boolean;
  tone?: string;
}

export interface SelectProps {
  id?: string;
  dir?: 'ltr' | 'rtl';
  searchPlaceholder?: string;
  emptyMessage?: string;
  menuHint?: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
  searchable?: boolean;
  onSearch?: (query: string | null) => void;
  onLoadMore?: () => void;
  disabled?: boolean;
  compact?: boolean;
  className?: string;
  menuClassName?: string;
}

export function Select({ value, options, onSearch, onLoadMore, onChange, label, placeholder = 'Choose an option', searchable = false, disabled = false, compact = false, className = '', menuClassName = '', id: triggerId, dir, searchPlaceholder = 'Search / ابحث…', emptyMessage = 'No matching options.', menuHint }: SelectProps) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const { open, present, setOpen } = useAnimatedDisclosure();
  const [host, setHost] = useState<Element | null>(null);
  const [query, setQuery] = useState('');
  const [activeValue, setActiveValue] = useState(value);
  const [position, setPosition] = useState<CSSProperties>({ position: 'fixed', zIndex: 160, visibility: 'hidden' });
  const [placement, setPlacement] = useState<'top' | 'bottom'>('bottom');
  const [direction, setDirection] = useState<'ltr' | 'rtl'>(dir ?? 'ltr');
  const isOpen = open && !disabled;
  const selected = options.find(option => option.value === value);
  const filtered = onSearch ? options : options.filter(option => `${option.label} ${option.description || ''} ${option.value}`.toLowerCase().includes(query.trim().toLowerCase()));
  const enabled = filtered.filter(option => !option.disabled);
  const active = enabled.find(option => option.value === activeValue) ?? enabled[0];
  const activeIndex = filtered.findIndex(option => option.value === active?.value);

  useEffect(() => {
    onSearch?.(isOpen ? query : null);
  }, [isOpen, query, onSearch]);

  const close = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
  }, [setOpen]);

  function show() {
    if (disabled || trigger.current?.matches(':disabled')) return;
    setQuery('');
    setActiveValue(value);
    setDirection(dir ?? (trigger.current && getComputedStyle(trigger.current).direction === 'rtl' ? 'rtl' : 'ltr'));
    setHost(document.body);
    setOpen(true);
  }

  function choose(option: SelectOption) {
    if (!isOpen || option.disabled) return;
    close(true);
    if (option.value !== value) onChange(option.value);
  }

  useLayoutEffect(() => {
    if (!isOpen) return;
    function place() {
      const rect = trigger.current?.getBoundingClientRect();
      if (!rect) return;
      const viewport = window.visualViewport;
      const viewportTop = viewport?.offsetTop ?? 0;
      const viewportLeft = viewport?.offsetLeft ?? 0;
      const viewportWidth = viewport?.width ?? window.innerWidth;
      const viewportHeight = viewport?.height ?? window.innerHeight;
      const margin = 12;
      const gap = 7;
      const width = Math.min(Math.max(rect.width, compact ? 240 : 280), viewportWidth - margin * 2);
      const below = viewportTop + viewportHeight - rect.bottom - margin - gap;
      const above = rect.top - viewportTop - margin - gap;
      const upwards = below < 240 && above > below;
      setPlacement(upwards ? 'top' : 'bottom');
      setPosition({
        position: 'fixed',
        zIndex: 160,
        // Bottom anchoring avoids measuring an animating menu and prevents layout loops.
        top: upwards ? undefined : rect.bottom + gap,
        bottom: upwards ? window.innerHeight - rect.top + gap : undefined,
        left: Math.max(viewportLeft + margin, Math.min(
          direction === 'rtl' ? rect.right - width : rect.left,
          viewportLeft + viewportWidth - width - margin,
        )),
        width,
        maxHeight: Math.max(0, Math.min(340, upwards ? above : below)),
      });
    }
    function onScroll(event: Event) {
      // Scrolling choices must never reposition the page or its anchor.
      if (event.target instanceof Node && menu.current?.contains(event.target)) return;
      place();
    }
    place();
    const observer = new ResizeObserver(place);
    if (trigger.current) observer.observe(trigger.current);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', onScroll, true);
    window.visualViewport?.addEventListener('resize', place);
    window.visualViewport?.addEventListener('scroll', place);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', onScroll, true);
      window.visualViewport?.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('scroll', place);
    };
  }, [isOpen, host, compact, direction]);

  useEffect(() => {
    if (!isOpen) return;
    const useSearch = searchable && !window.matchMedia?.('(pointer: coarse)').matches;
    (useSearch ? search.current : list.current)?.focus({ preventScroll: true });
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !trigger.current?.contains(event.target) && !menu.current?.contains(event.target)) close();
    }
    function focusOutside(event: FocusEvent) {
      if (event.target instanceof Node && !trigger.current?.contains(event.target) && !menu.current?.contains(event.target)) close();
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', focusOutside);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', focusOutside);
    };
  }, [isOpen, searchable, close]);

  useEffect(() => {
    if (disabled && open) setOpen(false);
  }, [disabled, open, setOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const viewport = list.current;
    const option = viewport?.querySelector<HTMLElement>('[data-active="true"]');
    if (!viewport || !option) return;
    // Only scroll the list. scrollIntoView also scrolls ancestor containers/the page.
    const top = option.offsetTop;
    const bottom = top + option.offsetHeight;
    if (top < viewport.scrollTop) viewport.scrollTop = top;
    else if (bottom > viewport.scrollTop + viewport.clientHeight) {
      viewport.scrollTop = bottom - viewport.clientHeight;
    }
  }, [isOpen, active?.value, query]);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); }
    else if (event.key === 'Tab') {
      // Return to the trigger's place in the page before normal tab navigation.
      close(true);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const current = enabled.findIndex(option => option.value === active?.value);
      const next = (current + (event.key === 'ArrowDown' ? 1 : -1) + enabled.length) % enabled.length;
      if (enabled[next]) setActiveValue(enabled[next].value);
    } else if ((event.key === 'Home' || event.key === 'End') && event.target !== search.current) {
      event.preventDefault();
      const option = event.key === 'Home' ? enabled[0] : enabled.at(-1);
      if (option) setActiveValue(option.value);
    } else if (event.key === 'Enter' || (event.key === ' ' && event.target !== search.current)) {
      event.preventDefault();
      if (active) choose(active);
    } else if (!searchable && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const start = enabled.findIndex(option => option.value === active?.value) + 1;
      const option = [...enabled.slice(start), ...enabled.slice(0, start)].find(option => option.label.toLowerCase().startsWith(event.key.toLowerCase()));
      if (option) setActiveValue(option.value);
    }
  }

  return <div dir={dir} className={`boutique-select${compact ? ' is-compact' : ''} ${className}`}>
    <button id={triggerId} ref={trigger} type="button" className={`boutique-select-trigger${selected?.tone ? ` status-${selected.tone}` : ''}`} aria-label={label} aria-haspopup="listbox" aria-expanded={isOpen} aria-controls={isOpen ? `${id}-list` : undefined} disabled={disabled} onClick={() => isOpen ? close() : show()} onKeyDown={event => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); show(); }
    }}>
      {selected?.icon && <span className="boutique-select-icon" aria-hidden="true">{selected.icon}</span>}
      <span className="boutique-select-copy"><strong>{selected?.label ?? placeholder}</strong>{!compact && selected?.description && <small dir="auto">{selected.description}</small>}</span>
      {!compact && selected?.detail && <span className="boutique-select-detail">{selected.detail}</span>}
      <ChevronDown size={compact ? 13 : 16} className="boutique-select-chevron" aria-hidden="true" />
    </button>
    {present && !disabled && host && createPortal(<div ref={menu} dir={direction} className={`boutique-select-menu dropdown-surface ${menuClassName}`} data-state={isOpen ? 'open' : 'closed'} data-placement={placement} aria-hidden={!isOpen || undefined} inert={!isOpen} style={position} onKeyDown={onKeyDown}>
      <div className="boutique-select-heading">{label}</div>
      {searchable && <label className="boutique-select-search"><Search size={16} aria-hidden="true" /><input ref={search} role="combobox" aria-label={direction === 'rtl' ? `ابحثي في ${label}` : `Search ${label.toLowerCase()}`} aria-expanded={isOpen} aria-controls={`${id}-list`} aria-activedescendant={active ? `${id}-option-${activeIndex}` : undefined} aria-autocomplete="list" value={query} onChange={event => setQuery(event.target.value)} placeholder={searchPlaceholder} autoComplete="off" spellCheck={false} /></label>}
      <div ref={list} id={`${id}-list`} className="boutique-select-options" role={isOpen ? 'listbox' : undefined} aria-label={label} tabIndex={searchable ? -1 : 0} aria-activedescendant={!searchable && active ? `${id}-option-${activeIndex}` : undefined}>
        {filtered.map((option, index) => <div id={`${id}-option-${index}`} key={option.value} role={isOpen ? 'option' : undefined} aria-selected={option.value === value} aria-disabled={option.disabled || undefined} data-active={option.value === active?.value} className={`boutique-select-option${option.tone ? ` status-${option.tone}` : ''}`}  onMouseDown={event => event.preventDefault()} onClick={() => choose(option)}>
          {option.icon && <span className="boutique-select-icon" aria-hidden="true">{option.icon}</span>}
          <span className="boutique-select-copy"><strong>{option.label}</strong>{option.description && <small dir="auto">{option.description}</small>}</span>
          {option.detail && <span className="boutique-select-detail">{option.detail}</span>}
          <span className="boutique-select-check">{option.value === value && <Check size={15} aria-hidden="true" />}</span>
        </div>)}
        {filtered.length === 0 && <p className="boutique-select-empty" role="status">{emptyMessage}</p>}
      </div>
      {onLoadMore && <button type="button" className="boutique-select-hint" onClick={onLoadMore}>Load more products</button>}
      {menuHint && <p className="boutique-select-hint">{menuHint}</p>}
    </div>, host)}
  </div>;
}
