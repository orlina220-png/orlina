'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useAnimatedDisclosure } from '@/components/ui/useAnimatedDisclosure';
import { cairoDateKey } from '@/lib/report-dates';
import { addCalendarDays, addCalendarMonths, calendarDate, calendarMonthDays, clampCalendarDate } from '@/lib/calendar';

const monthFormat = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const fieldFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const dayFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function AdminDatePicker({ value, onChange, label, placeholder = 'Choose a date', min, max, disabled = false }: {
  value: string; onChange: (value: string) => void; label: string; placeholder?: string; min?: string; max?: string; disabled?: boolean;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const { open, present, setOpen } = useAnimatedDisclosure();
  const [month, setMonth] = useState('');
  const [focusedDay, setFocusedDay] = useState('');
  const [position, setPosition] = useState<CSSProperties>({ position: 'fixed', visibility: 'hidden' });
  const [placement, setPlacement] = useState<'top' | 'bottom'>('bottom');
  const isOpen = open && !disabled;
  const today = cairoDateKey(new Date());
  const canChoose = (date: string) => (!min || date >= min) && (!max || date <= max);
  const days = month ? calendarMonthDays(month) : [];
  const nextMonth = month ? addCalendarMonths(month + '-01', 1) : '';
  const previousDisabled = !!(min && month && addCalendarDays(month + '-01', -1) < min);
  const nextDisabled = !!(max && nextMonth > max);

  const close = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
  }, [setOpen]);

  function show() {
    if (disabled || trigger.current?.matches(':disabled')) return;
    const initial = clampCalendarDate(value || today, min, max);
    setFocusedDay(initial); setMonth(initial.slice(0, 7)); setOpen(true);
  }
  function choose(date: string) {
    if (!isOpen || (date && !canChoose(date))) return;
    onChange(date); close(true);
  }
  function moveFocus(date: string) {
    const next = clampCalendarDate(date, min, max);
    setFocusedDay(next); setMonth(next.slice(0, 7));
  }
  function changeMonth(offset: number) {
    moveFocus(addCalendarMonths(focusedDay, offset));
  }

  useLayoutEffect(() => {
    if (!isOpen) return;
    function place() {
      const rect = trigger.current?.getBoundingClientRect();
      if (!rect) return;
      const viewport = window.visualViewport;
      const width = viewport?.width ?? window.innerWidth;
      const height = viewport?.height ?? window.innerHeight;
      const top = viewport?.offsetTop ?? 0;
      const left = viewport?.offsetLeft ?? 0;
      const margin = 12;
      const gap = 8;
      const panelWidth = Math.min(320, width - margin * 2);
      const below = top + height - rect.bottom - margin - gap;
      const above = rect.top - top - margin - gap;
      const upwards = below < 390 && above > below;
      setPlacement(upwards ? 'top' : 'bottom');
      setPosition({
        position: 'fixed', zIndex: 170,
        width: panelWidth, maxHeight: Math.max(0, upwards ? above : below),
        left: Math.max(left + margin, Math.min(rect.left, left + width - panelWidth - margin)),
        top: upwards ? undefined : rect.bottom + gap,
        bottom: upwards ? window.innerHeight - rect.top + gap : undefined,
      });
    }
    function onScroll(event: Event) {
      if (event.target instanceof Node && panel.current?.contains(event.target)) return;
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
  }, [isOpen]);

  useLayoutEffect(() => {
    if (isOpen) panel.current?.querySelector<HTMLButtonElement>('[data-day="' + focusedDay + '"]')?.focus({ preventScroll: true });
  }, [isOpen, focusedDay, month]);

  useEffect(() => {
    if (!isOpen) return;
    function outside(event: Event) {
      if (event.target instanceof Node && !trigger.current?.contains(event.target) && !panel.current?.contains(event.target)) close();
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('focusin', outside); };
  }, [isOpen, close]);

  useEffect(() => { if (disabled && open) setOpen(false); }, [disabled, open, setOpen]);

  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); return; }
    if (event.key === 'Tab') {
      const stops = [...(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled):not([tabindex="-1"])') ?? [])];
      const first = stops[0]; const last = stops.at(-1);
      if ((event.shiftKey && event.target === first) || (!event.shiftKey && event.target === last)) close(true);
      return;
    }
    if (!(event.target instanceof HTMLElement) || !event.target.dataset.day) return;
    const date = event.target.dataset.day;
    const weekday = (calendarDate(date).getUTCDay() + 6) % 7;
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday, End: 6 - weekday };
    if (event.key in offsets) { event.preventDefault(); moveFocus(addCalendarDays(date, offsets[event.key])); }
    else if (event.key === 'PageUp' || event.key === 'PageDown') { event.preventDefault(); moveFocus(addCalendarMonths(date, event.key === 'PageUp' ? -1 : 1)); }
  }

  return <div className="offer-field admin-date-field">
    <label htmlFor={id + '-trigger'}>{label}</label>
    <button ref={trigger} id={id + '-trigger'} type="button" className={'admin-date-trigger' + (value ? ' has-value' : '')} aria-label={label + ': ' + (value ? fieldFormat.format(calendarDate(value)) : placeholder)} aria-haspopup="dialog" aria-expanded={isOpen} aria-controls={isOpen ? id + '-calendar' : undefined} disabled={disabled} onClick={() => isOpen ? close() : show()} onKeyDown={event => { if (event.key === 'ArrowDown') { event.preventDefault(); show(); } }}>
      <CalendarDays size={17} aria-hidden="true" /><span>{value ? fieldFormat.format(calendarDate(value)) : placeholder}</span><ChevronDown size={13} aria-hidden="true" />
    </button>
    {present && !disabled && createPortal(<div ref={panel} id={id + '-calendar'} className="admin-date-popover dropdown-surface" data-state={isOpen ? 'open' : 'closed'} data-placement={placement} style={position} role="dialog" aria-label={label + ' calendar'} aria-hidden={!isOpen || undefined} inert={!isOpen} onKeyDown={keyboard}>
      <div className="admin-calendar-caption"><span><CalendarDays size={14} />{label}</span><span>CAIRO TIME</span><button type="button" aria-label="Close calendar" onClick={() => close(true)}><X size={14} /></button></div>
      <div className="admin-calendar-heading"><button type="button" aria-label="Previous month" disabled={previousDisabled} onClick={() => changeMonth(-1)}><ChevronLeft size={17} /></button><h3 aria-live="polite">{month && monthFormat.format(calendarDate(month + '-01'))}</h3><button type="button" aria-label="Next month" disabled={nextDisabled} onClick={() => changeMonth(1)}><ChevronRight size={17} /></button></div>
      <div className="admin-calendar-weekdays" aria-hidden="true">{weekdays.map(day => <span key={day}>{day}</span>)}</div>
      <div className="admin-calendar-days" role="group" aria-label="Choose a date">
        {days.map(day => <button key={day} type="button" data-day={day} tabIndex={day === focusedDay ? 0 : -1} disabled={!canChoose(day)} aria-label={dayFormat.format(calendarDate(day))} aria-pressed={day === value} aria-current={day === today ? 'date' : undefined} className={(day.slice(0, 7) !== month ? 'is-outside ' : '') + (day === value ? 'is-selected ' : '') + (day === today ? 'is-today' : '')} onFocus={() => setFocusedDay(day)} onClick={() => choose(day)}>{Number(day.slice(8))}</button>)}
      </div>
      <div className="admin-calendar-footer"><button type="button" disabled={!canChoose(today)} onClick={() => choose(today)}>Today</button><span>{value ? fieldFormat.format(calendarDate(value)) : 'Optional date'}</span><button type="button" disabled={!value} onClick={() => choose('')}>Clear date</button></div>
    </div>, document.body)}
  </div>;
}
