'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import Image from 'next/image';
import Link from '@/components/ui/IntentLink';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowLeftRight, Check, MapPin, Minus, Package, Plus, Printer, Search, Trash2, UserRound, Wallet, X } from 'lucide-react';
import { formatEgp, roundEgp } from '@/lib/money';
import { getProductPrice } from '@/lib/product-pricing';
import { orderTotals, type EditorOrder, type OrderCatalogProduct, type OrderLineDraft, type OrderShippingArea } from '@/lib/order-editor';
import { DELIVERY_TIME_EN } from '@/lib/delivery-time';
import { OrderPaymentReview } from './OrderPaymentReview';
import { AdminSelect } from './AdminSelect';
import { OrderStatusSelect } from './OrderStatusSelect';
import { ColorVariantSelect } from './ColorVariantSelect';
import { useConfirm } from '@/components/ui/LuxuryConfirmModal';
import { productColorSwatchStyle } from '@/lib/product-colors';
import { releasesStock, restockCopy } from '@/lib/order-stock-status';

type Props = { order: EditorOrder; catalog: OrderCatalogProduct[]; governorates: OrderShippingArea[] };
function customerFields(order: EditorOrder) {
  return { customerName: order.customerName, orderStatus: order.orderStatus, primaryPhone: order.primaryPhone, secondaryPhone: order.secondaryPhone || '', governorateCode: order.governorateCode, city: order.city, streetAddress: order.streetAddress, buildingDetails: order.buildingDetails || '', deliveryNotes: order.deliveryNotes || '', internalNotes: order.internalNotes || '', shippingFee: order.shippingFee, discountTotal: order.discountTotal, verifiedDeposit: order.verifiedDeposit };
}
function editableLine(item: OrderLineDraft | EditorOrder['items'][number]) {
  return { id: item.id, productId: item.productId, colorVariantId: item.colorVariantId, quantity: item.quantity, unitPrice: item.unitPrice };
}
function initialLines(order: EditorOrder): OrderLineDraft[] { return order.items.map(item => ({ ...item, key: item.id })); }
function productLine(product: OrderCatalogProduct, variantId: string): Omit<OrderLineDraft, 'key' | 'id'> {
  const variant = product.colorVariants.find(item => item.id === variantId)!;
  const image = product.images.find(image => image.colorVariantId === variant.id) ?? product.images.find(image => image.isMain) ?? product.images[0];
  const { price: unitPrice } = getProductPrice(product.basePrice, product.discountPrice, variant.priceOverride);
  return { productId: product.id, colorVariantId: variant.id, productNameEn: product.nameEn, colorNameEn: variant.colorNameEn, colorNameAr: variant.colorNameAr, colorHex: variant.colorHex, productImage: image?.url ?? null, quantity: 1, unitPrice };
}
function Field({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={`order-field${wide ? ' order-field-wide' : ''}`}><span>{label}</span>{children}</label>;
}
function ProductPhoto({ url, name }: { url: string | null; name: string }) {
  return <div className="order-line-photo">{url ? <Image src={url} alt={name} fill sizes="72px" className="object-cover" /> : <Package size={25} />}</div>;
}

function ProductPicker({ onSelect, onClose, replacing }: { onSelect: (product: OrderCatalogProduct, variantId: string) => void; onClose: () => void; replacing: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [results, setResults] = useState<{ key: string; page: number; products: OrderCatalogProduct[]; hasMore: boolean; error: boolean }>({ key: '', page: 0, products: [], hasMore: false, error: false });
  const [retry, setRetry] = useState(0);
  const key = query.trim();
  const products = results.key === key ? results.products : [];
  const loading = results.key !== key || results.page !== page;
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => element?.close(); }, []);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/admin/orders/catalog?${new URLSearchParams({ q: key, page: String(page) })}`, { signal: controller.signal });
        if (!response.ok) throw new Error('Catalog unavailable');
        const data: { products: OrderCatalogProduct[]; hasMore: boolean } = await response.json();
        if (!controller.signal.aborted) setResults(previous => ({ ...data, key, page, error: false,
          products: page > 1 && previous.key === key ? [...previous.products, ...data.products] : data.products }));
      } catch {
        if (!controller.signal.aborted) setResults(previous => ({ key, page, error: true, products: previous.key === key ? previous.products : [], hasMore: false }));
      }
    }, key ? 250 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [key, page, retry]);
  return <dialog ref={dialog} className="order-product-picker" onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose(); }} aria-labelledby="order-picker-title">
    <div className="order-picker-heading"><div><span className="order-eyebrow">THE COLLECTION</span><h2 id="order-picker-title">{replacing ? 'Replace product' : 'Add to this order'}</h2></div><button type="button" onClick={onClose} aria-label="Close product picker"><X size={22} /></button></div>
    <label className="order-picker-search"><Search size={18} /><input autoFocus value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} placeholder="Search products or SKU…" aria-label="Search products" /></label>
    <div className="order-picker-results">{products.map(product => <div className="order-picker-product" key={product.id}>
      <ProductPhoto url={(product.images.find(image => image.isMain) ?? product.images[0])?.url ?? null} name={product.nameEn} />
      <div><h3>{product.nameEn}</h3><p>{product.nameAr}</p><div className="order-picker-colours">{product.colorVariants.filter(variant => variant.isAvailable).map(variant => <button type="button" key={variant.id} disabled={variant.stock < 1} onClick={() => onSelect(product, variant.id)}><i style={productColorSwatchStyle(variant.colorNameEn || variant.colorNameAr, variant.colorHex)} /><span>{variant.colorNameEn}</span><small>{variant.stock > 0 ? `${variant.stock} left` : 'Sold out'}</small><Plus size={14} /></button>)}</div></div>
    </div>)}{loading && <p role="status" className="order-picker-empty">Loading products…</p>}
      {!loading && results.error && <button className="order-outline-button" type="button" onClick={() => setRetry(value => value + 1)}>Retry product search</button>}
      {!loading && !results.error && products.length === 0 && <p className="order-picker-empty">No products found. Try another name or SKU.</p>}
      {!loading && results.hasMore && <button className="order-outline-button" type="button" onClick={() => setPage(value => value + 1)}>Load more products</button>}
    </div>
  </dialog>;
}

export function OrderReviewClient({ order: initialOrder, catalog: initialCatalog, governorates }: Props) {
  const router = useRouter();
  const { confirm } = useConfirm();
  const [order, setOrder] = useState(initialOrder);
  const [catalog, setCatalog] = useState(initialCatalog);
  const [fields, setFields] = useState(() => customerFields(initialOrder));
  const [lines, setLines] = useState(() => initialLines(initialOrder));
  const [picker, setPicker] = useState<{ replaceKey?: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const payload = { ...fields, items: lines.map(editableLine) };
  const dirty = JSON.stringify(payload) !== JSON.stringify({ ...customerFields(order), items: order.items.map(editableLine) });
  const totals = orderTotals(lines, fields.shippingFee, fields.discountTotal, fields.verifiedDeposit);
  const area = governorates.find(item => item.code === fields.governorateCode);
  function changeField<K extends keyof typeof fields>(key: K, value: typeof fields[K]) { setFields(previous => ({ ...previous, [key]: value })); setMessage(''); }
  function chooseArea(code: string) {
    const selected = governorates.find(item => item.code === code);
    if (selected) setFields(previous => ({ ...previous, governorateCode: selected.code, shippingFee: selected.shippingFee }));
    setMessage('');
  }
  function changeLine(key: string, update: Partial<OrderLineDraft>) { setLines(previous => previous.map(item => item.key === key ? { ...item, ...update } : item)); setMessage(''); }
  function selectProduct(product: OrderCatalogProduct, variantId: string) {
    setCatalog(previous => [...previous.filter(item => item.id !== product.id), product]);
    const next = productLine(product, variantId);
    if (picker?.replaceKey) changeLine(picker.replaceKey, next);
    else setLines(previous => [...previous, { ...next, key: crypto.randomUUID() }]);
    setPicker(null); setMessage('');
  }
  function availableForLine(line: OrderLineDraft) {
    const variant = catalog.find(product => product.id === line.productId)?.colorVariants.find(item => item.id === line.colorVariantId);
    if (!variant) return line.quantity;
    const reserved = releasesStock(order.orderStatus) ? 0 : order.items.filter(item => item.colorVariantId === variant.id).reduce((sum, item) => sum + item.quantity, 0);
    const otherRows = lines.filter(item => item.key !== line.key && item.colorVariantId === variant.id).reduce((sum, item) => sum + item.quantity, 0);
    return Math.max(0, variant.stock + reserved - otherRows);
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setMessage(''); setError('');
    try {
      // Cancelling, returning or refunding the order asks whether its pieces go back into stock.
      const releasingOrder = releasesStock(fields.orderStatus) && !releasesStock(order.orderStatus);
      let restockCancelledItems: boolean | undefined = undefined;
      if (releasingOrder) {
        const copy = restockCopy(fields.orderStatus);
        restockCancelledItems = await confirm({
          title: copy.title,
          message: copy.message,
          confirmText: 'Restock to Inventory',
          cancelText: 'Leave Out of Stock',
          type: 'warning',
        });
      }
      const response = await fetch(`/api/admin/orders/${order.id}/edit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, ...(restockCancelledItems !== undefined ? { restockCancelledItems } : {}), expectedUpdatedAt: new Date(order.updatedAt).toISOString() }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not save this order.');
      setOrder(result.order); setFields(customerFields(result.order)); setLines(initialLines(result.order));
      setMessage(releasingOrder
        ? `Order ${restockCopy(fields.orderStatus).done(Boolean(restockCancelledItems))}.`
        : 'Order changes saved successfully.');
      router.refresh();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save this order.'); }
    finally { setSaving(false); }
  }
  return <div className="order-editor">
    <div className="order-editor-heading"><div><Link className="order-back-link" href="/admin/orders"><ArrowLeft size={14} /> Back to orders</Link><span className="order-eyebrow">ORDER WORKSPACE</span><h1>Order #{order.orderNumber}</h1><p>Placed {new Date(order.createdAt).toLocaleString('en-GB', { timeZone: 'Africa/Cairo' })} <span>·</span> {order.paymentMethod.replaceAll('_', ' ')}</p></div><Link href={`/admin/orders/${order.id}/invoice`} target="_blank" className="order-outline-button"><Printer size={17} /> طباعة الفاتورة</Link></div>
    <form onSubmit={save}>
      <fieldset disabled={saving} className="order-editor-fieldset">
        <section className="order-edit-panel order-lines-panel">
          <header><div><h2><Package size={22} /> Order Products &amp; Line Items</h2><p>Add products, change quantities and colours, or replace line items.</p></div><button type="button" className="workspace-primary" onClick={() => setPicker({})}><Plus size={17} /> Add product to order</button></header>
          <div className="order-lines-scroll"><table className="order-lines-table" role="table" aria-label="Order products"><thead role="rowgroup"><tr role="row"><th scope="col">Product</th><th scope="col">Variant / colour</th><th scope="col">Quantity</th><th scope="col">Unit price</th><th scope="col">Total</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead><tbody role="rowgroup">{lines.map(line => {
            const product = catalog.find(item => item.id === line.productId);
            const variants = product?.colorVariants.filter(item => item.isAvailable || item.id === line.colorVariantId) || [];
            const available = availableForLine(line);
            return <tr key={line.key} role="row">
              <td role="cell"><div className="order-line-product"><ProductPhoto url={line.productImage} name={line.productNameEn} /><div><strong>{line.productNameEn}</strong><button type="button" className="order-replace-link" onClick={() => setPicker({ replaceKey: line.key })}><ArrowLeftRight size={13} /> Replace product</button></div></div></td>
              <td role="cell" data-label="Variant / colour"><div className="order-variant-control">
                <ColorVariantSelect
                  label={`Colour for ${line.productNameEn}`}
                  value={line.colorVariantId}
                  disabled={saving || !product}
                  variants={variants.length ? variants.map(variant => ({
                    ...variant,
                    disabled: !variant.isAvailable,
                    detail: `${availableForLine({ ...line, colorVariantId: variant.id })} available`,
                  })) : [{ id: line.colorVariantId, colorNameEn: line.colorNameEn, colorNameAr: line.colorNameAr, colorHex: line.colorHex }]}
                  onChange={variantId => {
                    if (product) changeLine(line.key, { ...productLine(product, variantId), quantity: line.quantity });
                  }}
                />
                <span className={available < line.quantity && !releasesStock(fields.orderStatus) ? 'order-stock-warning' : 'order-stock-badge'}>{Math.max(0, available - line.quantity)} left after this order</span>
              </div></td>
              <td role="cell" data-label="Quantity"><div className="order-quantity"><button type="button" aria-label={`Decrease quantity of ${line.productNameEn}`} disabled={line.quantity <= 1} onClick={() => changeLine(line.key, { quantity: line.quantity - 1 })}><Minus size={14} /></button><input type="number" min="1" max={releasesStock(fields.orderStatus) ? 10000 : Math.max(1, available)} required aria-label={`Quantity of ${line.productNameEn}`} value={line.quantity || ''} onChange={event => changeLine(line.key, { quantity: Number(event.target.value) })} /><button type="button" aria-label={`Increase quantity of ${line.productNameEn}`} disabled={!releasesStock(fields.orderStatus) && line.quantity >= available} onClick={() => changeLine(line.key, { quantity: line.quantity + 1 })}><Plus size={14} /></button></div></td>
              <td role="cell" data-label="Unit price"><label className="order-price-input"><span>EGP</span><input aria-label={`Unit price of ${line.productNameEn}`} type="number" min="0" max="100000000" step="0.01" required value={line.unitPrice} onChange={event => changeLine(line.key, { unitPrice: Number(event.target.value) })} /></label></td>
              <td role="cell" data-label="Line total"><strong className="order-line-total">{formatEgp(roundEgp(line.unitPrice * line.quantity))}</strong></td>
              <td role="cell" className="order-line-actions"><button type="button" className="order-remove-line" aria-label={`Remove ${line.productNameEn}`} disabled={lines.length === 1} title={lines.length === 1 ? 'An order needs at least one product' : 'Remove product'} onClick={() => { setLines(previous => previous.filter(item => item.key !== line.key)); setMessage(''); }}><Trash2 size={18} /></button></td>
            </tr>;
          })}</tbody></table></div>
        </section>
        <div className="order-details-columns">
          <section className="order-edit-panel order-customer-panel"><header><h2><UserRound size={21} /> Customer &amp; Shipping Details</h2></header><div className="order-field-grid">
            <Field label="Customer name"><input required autoComplete="name" value={fields.customerName} onChange={e => changeField('customerName', e.target.value)} /></Field>
            <div className="order-field order-field-wide-status">
              <span>Order status</span>
              <OrderStatusSelect value={fields.orderStatus} onChange={value => changeField('orderStatus', value)} disabled={saving} />
            </div>
            <Field label="Phone 1"><input required type="tel" autoComplete="tel" value={fields.primaryPhone} onChange={e => changeField('primaryPhone', e.target.value)} /></Field>
            <Field label="Phone 2 (optional)"><input type="tel" value={fields.secondaryPhone} onChange={e => changeField('secondaryPhone', e.target.value)} /></Field>
            <div className="order-field order-field-wide order-governorate-field">
              <span className="order-governorate-label"><span>Governorate / shipping area</span>{area && <small>Shipping: {formatEgp(area.shippingFee)}</small>}</span>
              <AdminSelect
                label="Governorate / shipping area"
                value={fields.governorateCode}
                onChange={chooseArea}
                disabled={saving}
                searchable
                options={[
                  ...(!area ? [{ value: fields.governorateCode, label: order.governorateNameEn, description: order.governorateNameAr + ' · no longer available', disabled: true }] : []),
                  ...governorates.map(item => ({
                    value: item.code,
                    label: item.nameEn,
                    description: item.nameAr + (!item.isActive ? ' · inactive' : ''),
                    icon: <MapPin size={16} />,
                    detail: formatEgp(item.shippingFee),
                    disabled: !item.isActive,
                  })),
                ]}
              />
            </div>
            {area && <div className="order-delivery-estimate"><span>Estimated delivery</span><strong>{DELIVERY_TIME_EN}</strong></div>}
            <Field label="City / area"><input required autoComplete="address-level2" value={fields.city} onChange={e => changeField('city', e.target.value)} /></Field>
            <Field label="Floor / apartment / building (optional)"><input value={fields.buildingDetails} onChange={e => changeField('buildingDetails', e.target.value)} /></Field>
            <Field label="Street address" wide><input required autoComplete="street-address" value={fields.streetAddress} onChange={e => changeField('streetAddress', e.target.value)} /></Field>
            <Field label="Delivery notes (optional)" wide><textarea rows={2} value={fields.deliveryNotes} onChange={e => changeField('deliveryNotes', e.target.value)} placeholder="Instructions for the courier" /></Field>
            <Field label="Internal admin notes" wide><textarea rows={2} value={fields.internalNotes} onChange={e => changeField('internalNotes', e.target.value)} placeholder="Visible to your team only" /></Field>
          </div></section>
          <section className="order-edit-panel order-financial-panel"><header><h2><Wallet size={21} /> Order Financials &amp; Totals</h2></header><div className="order-financial-content"><div className="order-money-fields">
            <Field label="Shipping fee (EGP)"><input type="number" required min="0" max="100000000" step="0.01" value={fields.shippingFee} onChange={e => changeField('shippingFee', Number(e.target.value))} /></Field>
            <Field label="Discount (EGP)"><input type="number" required min="0" max="100000000" step="0.01" value={fields.discountTotal} onChange={e => changeField('discountTotal', Number(e.target.value))} /></Field>
            <Field label="Deposit paid (EGP)"><input type="number" required min="0" max="100000000" step="0.01" value={fields.verifiedDeposit} onChange={e => changeField('verifiedDeposit', Number(e.target.value))} /></Field>
          </div><div className="order-live-totals"><div><span>Items subtotal</span><strong>{formatEgp(totals.subtotal)}</strong></div><div><span>Shipping fee</span><strong>+ {formatEgp(fields.shippingFee)}</strong></div><div><span>Discount</span><strong>− {formatEgp(fields.discountTotal)}</strong></div><div className="order-grand-total"><span>Grand total</span><strong>{formatEgp(totals.finalTotal)}</strong></div><div className="order-deposit-total"><span>Deposit paid</span><strong>− {formatEgp(fields.verifiedDeposit)}</strong></div><div className="order-remaining-total"><span>Remaining to collect</span><strong>{formatEgp(totals.remainingDue)}</strong></div></div>
            {fields.verifiedDeposit > totals.finalTotal && <p className="order-edit-notice">Deposit exceeds the total by {formatEgp(roundEgp(fields.verifiedDeposit - totals.finalTotal))}.</p>}
            {releasesStock(fields.orderStatus) && !releasesStock(order.orderStatus) && <p className="order-edit-notice">When you save, you’ll be asked whether to put this order’s pieces back in stock. Reactivating it later reserves them again.</p>}
            <div className="order-save-area"><p className="order-muted">{dirty ? 'You have unsaved changes.' : 'All order details are up to date.'}</p>{message && <p role="status" className="order-save-success"><Check size={16} />{message}</p>}{error && <p role="alert" className="order-edit-error">{error}</p>}<button className="workspace-primary order-save-button" type="submit" disabled={!dirty || !lines.length}><Check size={19} />{saving ? 'Saving changes…' : 'Save order changes'}</button></div>
          </div></section>
        </div>
      </fieldset>
    </form>
    <OrderPaymentReview order={order} disabled={dirty || saving} />
    {picker && <ProductPicker replacing={!!picker.replaceKey} onSelect={selectProduct} onClose={() => setPicker(null)} />}
  </div>;
}
