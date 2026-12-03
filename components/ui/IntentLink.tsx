'use client';

// The one place allowed to import next/link (see eslint.config.mjs).
// eslint-disable-next-line no-restricted-imports
import Link from 'next/link';
import { useState, type ComponentProps } from 'react';

type LinkProps = ComponentProps<typeof Link>;

/**
 * A <Link> that prefetches only once the visitor shows intent (pointer over it, finger on it, or
 * keyboard focus) instead of as soon as it scrolls into view. Viewport prefetching made every page
 * view send dozens of requests (each product card, each /shop?category link, every admin order
 * card), and on Vercel each one is billed. Use this instead of next/link everywhere (ESLint
 * enforces it). Passing `prefetch` explicitly keeps Next's own behaviour for that link.
 */
export default function IntentLink({ prefetch, onMouseEnter, onTouchStart, onFocus, ...props }: LinkProps) {
  const [intent, setIntent] = useState(false);
  if (prefetch !== undefined) return <Link {...props} prefetch={prefetch} onMouseEnter={onMouseEnter} onTouchStart={onTouchStart} onFocus={onFocus} />;
  return (
    <Link
      {...props}
      prefetch={intent ? null : false}
      onMouseEnter={(event) => { setIntent(true); onMouseEnter?.(event); }}
      onTouchStart={(event) => { setIntent(true); onTouchStart?.(event); }}
      onFocus={(event) => { setIntent(true); onFocus?.(event); }}
    />
  );
}

export { IntentLink };
