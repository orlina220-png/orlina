'use client';

import { useCallback, useEffect, useState } from 'react';
import { AdminSelect } from './AdminSelect';
import type { ProductOption } from './OrdersManagerClient';

export function OrderProductFilter({ value, onChange, selected }: {
  value: string; onChange: (id: string) => void; selected: ProductOption[];
}) {
  const [query, setQuery] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [results, setResults] = useState<{ products: ProductOption[]; hasMore: boolean }>({ products: [], hasMore: false });
  const [message, setMessage] = useState('');
  const search = useCallback((q: string | null) => {
    setQuery(q);
    setPage(1);
    setResults({ products: [], hasMore: false });
    setMessage(q === null ? '' : 'Loading products…');
  }, []);
  useEffect(() => {
    if (query === null) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ mode: 'filter', page: String(page), q: query.trim() });
        const response = await fetch('/api/admin/orders/catalog?' + params, { signal: controller.signal });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (controller.signal.aborted) return;
        setResults(previous => ({ products: page === 1 ? data.products : [...previous.products, ...data.products], hasMore: data.hasMore }));
        setMessage('');
      } catch {
        if (!controller.signal.aborted) setMessage('Could not load products. Reopen to retry.');
      }
    }, query && page === 1 ? 220 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, page]);

  const products = query === null ? selected : results.products;
  const options = products.map(p => ({ value: p.id, label: p.nameEn, description: p.nameAr }));
  return <AdminSelect value={value} onChange={onChange} label="Filter orders by product" searchable compact
    onSearch={search} placeholder={selected[0]?.nameEn ?? 'All products'}
    menuHint={message} options={query?.trim() ? options : [{ value: 'ALL', label: 'All products' }, ...options]}
    onLoadMore={results.hasMore && !message ? () => { setMessage('Loading products…'); setPage(page + 1); } : undefined} />;
}
