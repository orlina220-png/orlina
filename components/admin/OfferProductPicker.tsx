'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { Check, CheckCheck, Package, Search, X } from 'lucide-react';
import { AdminSelect } from './AdminSelect';
import { formatEgp } from '@/lib/money';
import { getProductPrice } from '@/lib/product-pricing';

export type OfferProduct = {
  id: string; nameEn: string; nameAr: string; basePrice: number; discountPrice: number | null;
  isPublished: boolean; category: { nameEn: string } | null; imageUrl?: string | null; createdAt?: string;
};
type Sort = 'name-asc' | 'name-desc' | 'price-asc' | 'price-desc' | 'newest';
const productPrice = (product: OfferProduct) => getProductPrice(product.basePrice, product.discountPrice).price;

export function OfferProductPicker({ products, value, onChange, disabled = false, purpose = 'include' }: {
  products: OfferProduct[]; value: string[]; onChange: (ids: string[]) => void; disabled?: boolean;
  /** 'exclude': ticked products are left out of the offer. */
  purpose?: 'include' | 'exclude';
}) {
  const excluding = purpose === 'exclude';
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<Sort>('name-asc');
  const [onlySelected, setOnlySelected] = useState(false);
  const allCheckbox = useRef<HTMLInputElement>(null);
  const rangeAnchor = useRef<string | null>(null);
  const selected = useMemo(() => new Set(value), [value]);
  const visible = useMemo(() => products.filter(product =>
    (!onlySelected || selected.has(product.id)) &&
    (product.nameEn + ' ' + product.nameAr + ' ' + (product.category?.nameEn ?? '')).toLowerCase().includes(search.trim().toLowerCase())
  ).sort((a, b) => {
    const byName = a.nameEn.localeCompare(b.nameEn, 'en', { numeric: true, sensitivity: 'base' }) || a.id.localeCompare(b.id);
    if (sort === 'name-desc') return -byName;
    if (sort === 'price-asc') return productPrice(a) - productPrice(b) || byName;
    if (sort === 'price-desc') return productPrice(b) - productPrice(a) || byName;
    if (sort === 'newest') return (Date.parse(b.createdAt ?? '') || 0) - (Date.parse(a.createdAt ?? '') || 0) || byName;
    return byName;
  }), [products, search, sort, onlySelected, selected]);
  const visibleSelected = visible.filter(product => selected.has(product.id)).length;
  const allVisible = visible.length > 0 && visibleSelected === visible.length;
  const someVisible = visibleSelected > 0 && !allVisible;
  const chosen = products.filter(product => selected.has(product.id));

  useEffect(() => { if (allCheckbox.current) allCheckbox.current.indeterminate = someVisible; }, [someVisible]);

  function chooseMany(ids: string[], checked: boolean) {
    if (disabled) return;
    const next = new Set(value);
    ids.forEach(id => checked ? next.add(id) : next.delete(id));
    onChange([...next]);
  }
  function chooseProduct(id: string, checked: boolean, shift: boolean) {
    const anchor = visible.findIndex(product => product.id === rangeAnchor.current);
    const index = visible.findIndex(product => product.id === id);
    const ids = shift && anchor >= 0 ? visible.slice(Math.min(anchor, index), Math.max(anchor, index) + 1).map(product => product.id) : [id];
    chooseMany(ids, checked);
    rangeAnchor.current = id;
  }

  return <div className="offer-products offer-product-picker">
    <div className="offer-product-controls">
      <label className="offers-search"><Search size={16} aria-hidden="true" /><input disabled={disabled} aria-label={excluding ? 'Search products to exclude' : 'Search eligible products'} value={search} onChange={event => { setSearch(event.target.value); rangeAnchor.current = null; }} placeholder="Search products or categories…" /></label>
      <AdminSelect value={sort} onChange={value => { setSort(value as Sort); rangeAnchor.current = null; }} label="Sort eligible products" disabled={disabled} compact className="offer-product-sort" options={[
        { value: 'name-asc', label: 'Name: A to Z' },
        { value: 'name-desc', label: 'Name: Z to A' },
        { value: 'price-asc', label: 'Price: Low to high' },
        { value: 'price-desc', label: 'Price: High to low' },
        { value: 'newest', label: 'Newest first' },
      ]} />
    </div>
    <div className="offer-products-toolbar">
      <label className="offer-select-results"><input ref={allCheckbox} type="checkbox" aria-label="Select all matching products" aria-checked={someVisible ? 'mixed' : allVisible} checked={allVisible} disabled={disabled || !visible.length} onChange={event => chooseMany(visible.map(product => product.id), event.target.checked)} /><span>{allVisible ? 'All results selected' : 'Select all results'}<small>{visible.length} products</small></span></label>
      <button type="button" className="offer-selected-filter" aria-pressed={onlySelected} disabled={disabled} onClick={() => { setOnlySelected(previous => !previous); rangeAnchor.current = null; }}><CheckCheck size={14} />Selected <b>{value.length}</b></button>
    </div>
    <div className="offer-products-list" aria-label={excluding ? 'Products to exclude' : 'Eligible products'}>
      {visible.map(product => <label key={product.id} className={'offer-product-option' + (selected.has(product.id) ? ' is-selected' : '')}>
        <input type="checkbox" value={product.id} aria-label={(excluding ? 'Exclude ' : 'Select ') + product.nameEn} checked={selected.has(product.id)} disabled={disabled} onChange={event => chooseProduct(product.id, event.target.checked, (event.nativeEvent as MouseEvent).shiftKey)} />
        <span className="offer-product-photo">{product.imageUrl ? <Image src={product.imageUrl} alt="" fill sizes="48px" className="object-cover" /> : <Package size={20} strokeWidth={1.3} />}</span>
        <span className="offer-product-copy"><strong>{product.nameEn}</strong>{product.nameAr && <small dir="auto">{product.nameAr}</small>}<span>{product.category?.nameEn || 'Collection'}{!product.isPublished && <em>Draft</em>}</span></span>
        <span className="offer-product-price"><b>{formatEgp(productPrice(product))}</b>{productPrice(product) < product.basePrice && <del>{formatEgp(product.basePrice)}</del>}</span>
        {selected.has(product.id) && <Check className="offer-product-check" size={14} aria-hidden="true" />}
      </label>)}
      {!visible.length && <div className="offer-products-empty"><Search size={23} /><strong>{onlySelected ? 'No selected products match' : 'No products found'}</strong><p>Try another search{onlySelected ? ' or turn off Selected' : ''}.</p></div>}
    </div>
    <div className="offer-selection-footer">
      <div><span role="status" aria-live="polite">{value.length} {excluding ? 'excluded' : 'selected'}{value.length > visibleSelected ? ' · ' + (value.length - visibleSelected) + ' outside this view' : ''}</span><button type="button" disabled={disabled || !value.length} onClick={() => { onChange([]); rangeAnchor.current = null; }}>Clear all</button></div>
      {chosen.length > 0 && <div className="offer-selected-chips">{chosen.slice(0, 4).map(product => <button type="button" key={product.id} disabled={disabled} aria-label={excluding ? 'Include ' + product.nameEn + ' in the offer again' : 'Remove ' + product.nameEn + ' from offer'} onClick={() => chooseMany([product.id], false)}><span>{product.nameEn}</span><X size={12} /></button>)}{chosen.length > 4 && <span>+{chosen.length - 4} more</span>}</div>}
      <p>{excluding ? 'Ticked products are left out of this offer. ' : ''}Choose several products, select all search results, or use Shift + click to select a range.</p>
    </div>
  </div>;
}
