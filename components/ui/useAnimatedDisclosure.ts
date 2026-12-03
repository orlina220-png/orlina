'use client';

import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react';

// Keep a closing panel mounted for its exit animation, but immediately make it inert.
export function useAnimatedDisclosure() {
  const [open, updateOpen] = useState(false);
  const [present, setPresent] = useState(false);
  const current = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setOpen = useCallback((next: SetStateAction<boolean>) => {
    const value = typeof next === 'function' ? next(current.current) : next;
    current.current = value;
    if (timer.current) clearTimeout(timer.current);
    updateOpen(value);
    if (value) setPresent(true);
    else if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) setPresent(false);
    else timer.current = setTimeout(() => setPresent(false), 160);
  }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return { open, present, setOpen };
}
