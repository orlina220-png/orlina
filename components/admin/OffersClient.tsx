'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Gift, Tags, Plus, Search, Pencil, Copy, Pause, Play, CalendarDays, Check, ArrowRight, Package, Sparkles, Percent, ShoppingBag, Calculator, Banknote } from 'lucide-react';
import { offerDescription, offerInputSchema, offerState, priceOffers, type Offer, type OfferInput } from '@/lib/offers';
import { formatEgp } from '@/lib/money';
import { OfferProductPicker, type OfferProduct } from './OfferProductPicker';
import { AdminDatePicker } from './AdminDatePicker';
import { AdminSelect, type AdminSelectOption } from './AdminSelect';

const emptyOffer = (): OfferInput => ({ nameEn: '', nameAr: '', kind: 'BUNDLE', rewardType: 'FREE', rewardValue: 0, status: 'ACTIVE', scope: 'ALL', productIds: [], excludedProductIds: [], quantity: 4, bundlePrice: 1000, buyQuantity: 1, freeQuantity: 1, repeat: true, startDate: '', endDate: '', minQuantity: 1, minSubtotal: 0, maxDiscount: null, maxGroups: null, rewardSelection: 'CHEAPEST', rewardScope: 'SAME', rewardProductIds: [] });
const stateLabels = { ACTIVE: 'Live', DRAFT: 'Draft', PAUSED: 'Paused', SCHEDULED: 'Scheduled', EXPIRED: 'Ended' };
const kindLabels = { BUNDLE: 'Fixed price bundle', BUY_GET: 'Buy & get', PRODUCT_DISCOUNT: 'Product discount', ORDER_DISCOUNT: 'Order discount' };
const isGrouped = (kind: OfferInput['kind']) => kind === 'BUNDLE' || kind === 'BUY_GET';
const repeatLabel = (offer: OfferInput) => isGrouped(offer.kind) ? offer.repeat ? 'Repeats per complete group' : 'Once per order' : offer.kind === 'PRODUCT_DISCOUNT' ? 'Each eligible piece' : 'Once per order';
function normalizeKind(values: OfferInput): OfferInput {
  const validCount = (value: number, minimum: number) => Number.isInteger(value) && value >= minimum && value <= 100;
  const validMoney = (value: number) => Number.isFinite(value) && value >= 0.01 && value <= 1000000;
  const rewardType = values.kind === 'BUNDLE' ? 'FREE' : !isGrouped(values.kind) && values.rewardType === 'FREE' ? 'PERCENT_OFF' : values.rewardType;
  const validBuyGet = validCount(values.buyQuantity, 1) && validCount(values.freeQuantity, 1) && values.buyQuantity + values.freeQuantity <= 100;
  return {
    ...values,
    quantity: validCount(values.quantity, 2) ? values.quantity : 4,
    bundlePrice: validMoney(values.bundlePrice) ? values.bundlePrice : 1000,
    buyQuantity: validBuyGet ? values.buyQuantity : 1,
    freeQuantity: validBuyGet ? values.freeQuantity : 1,
    rewardType,
    rewardValue: rewardType === 'FREE' ? 0 : validMoney(values.rewardValue) && (rewardType !== 'PERCENT_OFF' || values.rewardValue <= 100) ? values.rewardValue : rewardType === 'PERCENT_OFF' ? 10 : 100,
    ...(!isGrouped(values.kind) || !values.repeat ? { maxGroups: null } : {}),
  };
}

export function OffersClient({ initialOffers, products: supplied }: { initialOffers: Offer[]; products?: OfferProduct[] }) {
  const [catalog, setCatalog] = useState(supplied);
  const [exclusionsOpen, setExclusionsOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const products = catalog ?? [];
  const [offers, setOffers] = useState(initialOffers);
  const [draft, setDraft] = useState<OfferInput>(emptyOffer);
  const [editing, setEditing] = useState<Offer | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [sampleQuantity, setSampleQuantity] = useState(4);
  const [samplePrice, setSamplePrice] = useState(500);
  const [sampleRewardQuantity, setSampleRewardQuantity] = useState(1);
  const [sampleRewardPrice, setSampleRewardPrice] = useState(250);
  const visibleOffers = offers.filter(offer => (filter === 'ALL' || offerState(offer) === filter) && (offer.nameEn + ' ' + offer.nameAr).toLowerCase().includes(query.trim().toLowerCase()));
  const grouped = isGrouped(draft.kind);
  const separateRewards = draft.kind === 'BUY_GET' && draft.rewardScope === 'SELECTED';
  const needsProducts = draft.scope === 'SELECTED' || separateRewards || exclusionsOpen || Boolean(draft.excludedProductIds?.length);
  useEffect(() => {
    if (!needsProducts || catalog || failed) return;
    const controller = new AbortController();
    void fetch('/api/admin/offers/products', { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!controller.signal.aborted) setCatalog(data.products);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [needsProducts, catalog, failed]);
  const discountTarget = draft.kind === 'ORDER_DISCOUNT' ? 'the eligible subtotal' : draft.kind === 'BUY_GET' ? 'each reward piece' : 'each eligible piece';
  const discountOptions: AdminSelectOption[] = [
    ...(draft.kind === 'BUY_GET' ? [{ value: 'FREE', label: 'Free', description: 'Give the reward pieces at no charge.', icon: <Gift size={17} /> }] : []),
    { value: 'PERCENT_OFF', label: 'Percentage off', description: `Take a percentage off ${discountTarget}.`, icon: <Percent size={17} /> },
    { value: 'AMOUNT_OFF', label: 'Amount off · EGP', description: `Subtract an amount from ${discountTarget}.`, icon: <Banknote size={17} /> },
    { value: 'FIXED_PRICE', label: draft.kind === 'ORDER_DISCOUNT' ? 'Fixed subtotal · EGP' : 'Fixed price · EGP', description: `Set a special price for ${discountTarget}.`, icon: <Tags size={17} /> },
  ];
  const sampleBuyProductId = draft.scope === 'SELECTED' ? draft.productIds[0] ?? 'sample-buy' : products.find(product => !draft.rewardProductIds?.includes(product.id) && !draft.excludedProductIds?.includes(product.id))?.id ?? 'sample-buy';
  const sampleRewardProductId = draft.rewardProductIds?.[0] ?? 'sample-reward';
  const sampleProductName = (id: string) => products.find(product => product.id === id)?.nameEn ?? 'an eligible product';
  const previewInput = offerInputSchema.safeParse({ ...draft, nameEn: draft.nameEn.trim().length >= 2 ? draft.nameEn : 'Sample offer' });
  const validSample = Number.isInteger(sampleQuantity) && sampleQuantity >= 1 && sampleQuantity <= 1000 && Number.isFinite(samplePrice) && samplePrice > 0 && samplePrice <= 1000000 && (!separateRewards || Number.isInteger(sampleRewardQuantity) && sampleRewardQuantity >= 0 && sampleRewardQuantity + sampleQuantity <= 1000 && Number.isFinite(sampleRewardPrice) && sampleRewardPrice > 0 && sampleRewardPrice <= 1000000);
  const samplePricing = previewInput.success && validSample ? priceOffers([
    { id: 'sample-buy', productId: sampleBuyProductId, unitPrice: samplePrice, quantity: sampleQuantity },
    ...(separateRewards && sampleRewardQuantity > 0 ? [{ id: 'sample-reward', productId: sampleRewardProductId, unitPrice: sampleRewardPrice, quantity: sampleRewardQuantity }] : []),
  ], [{ ...previewInput.data, id: 'preview', updatedAt: '', status: 'ACTIVE', startDate: '', endDate: '' }]) : null;

  function field<K extends keyof OfferInput>(name: K, value: OfferInput[K]) { setDraft(previous => ({ ...previous, [name]: value })); setError(''); setMessage(''); }
  function reset() { setDraft(emptyOffer()); setEditing(null); setError(''); setMessage(''); setSampleQuantity(4); setSamplePrice(500); setSampleRewardQuantity(1); setSampleRewardPrice(250); }
  function chooseKind(kind: OfferInput['kind']) {
    setDraft(previous => normalizeKind({ ...previous, kind }));
    setError(''); setMessage('');
  }
  function chooseRewardType(rewardType: OfferInput['rewardType']) {
    setDraft(previous => normalizeKind({ ...previous, rewardType })); setError(''); setMessage('');
  }
  function preset(values: Partial<OfferInput>, sampleCount: number) {
    setDraft(previous => normalizeKind({ ...previous, minQuantity: 1, minSubtotal: 0, maxDiscount: null, maxGroups: null, rewardScope: 'SAME', rewardSelection: 'CHEAPEST', repeat: true, ...values }));
    setSampleQuantity(sampleCount); setSamplePrice(500); setSampleRewardQuantity(1); setSampleRewardPrice(250); setError(''); setMessage('');
  }
  function openEditor(offer: Offer, duplicate = false) {
    const { id: _id, updatedAt: _updatedAt, ...values } = offer;
    setDraft({ ...values, ...(duplicate ? { status: 'DRAFT' as const, nameEn: values.nameEn.slice(0, 90) + ' copy' } : {}) });
    setEditing(duplicate ? null : offer); setError(''); setMessage('');
    document.getElementById('offer-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function persist(values: OfferInput, current: Offer | null) {
    const parsed = offerInputSchema.safeParse(values);
    if (!parsed.success) { setError(parsed.error.issues[0]?.message || 'Review the offer details.'); return null; }
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch('/api/admin/offers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...(current ? { id: current.id, expectedUpdatedAt: current.updatedAt } : {}), offer: parsed.data }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not save the offer.');
      const saved: Offer = data.offer;
      setOffers(previous => [saved, ...previous.filter(offer => offer.id !== saved.id)]);
      setMessage(saved.status === 'ACTIVE' ? 'Offer saved. Eligible carts will use it automatically during its scheduled dates.' : 'Offer saved.');
      return saved;
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not save the offer.'); return null; }
    finally { setBusy(false); }
  }
  async function handleSave(event: FormEvent) {
    event.preventDefault();
    const saved = await persist(draft, editing);
    if (saved) { setEditing(saved); const { id: _id, updatedAt: _updatedAt, ...values } = saved; setDraft(values); }
  }
  async function toggleStatus(offer: Offer) {
    const { id: _id, updatedAt: _updatedAt, ...values } = offer;
    const saved = await persist({ ...values, status: offer.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE' }, offer);
    if (saved && editing?.id === saved.id) { setEditing(saved); setDraft(previous => ({ ...previous, status: saved.status })); }
  }

  return <div className="offers-page">
    <header className="offers-page-header">
      <div><span className="offers-eyebrow">THE BOUTIQUE / PROMOTIONS</span><h1>Your offer. Your rules.</h1><p>Build bundles, buy & get rewards, or custom discounts. Choose the products, conditions and savings, then try the offer before saving.</p></div>
      <button type="button" className="offers-primary" onClick={reset} disabled={busy}><Plus size={17} />Create an offer</button>
    </header>

    <div className="offers-stats">
      <div><span><Tags size={16} />Your offers</span><strong>{offers.length.toString().padStart(2, '0')}</strong><small>Every promotion in one place</small></div>
      <div><span><Sparkles size={16} />Live now</span><strong>{offers.filter(offer => offerState(offer) === 'ACTIVE').length.toString().padStart(2, '0')}</strong><small>Applied automatically at checkout</small></div>
      <div><span><CalendarDays size={16} />Coming soon</span><strong>{offers.filter(offer => offerState(offer) === 'SCHEDULED').length.toString().padStart(2, '0')}</strong><small>Scheduled using Cairo dates</small></div>
    </div>

    {error && <div className="offers-feedback is-error" role="alert">{error}</div>}
    {message && <div className="offers-feedback" role="status"><Check size={17} />{message}</div>}

    <div className="offers-workspace">
      <section className="offers-library" aria-label="Your promotions">
        <div className="offers-section-heading"><div><span>YOUR PROMOTIONS</span><h2>The offer collection</h2></div><span className="offers-count">{offers.length}</span></div>
        <label className="offers-search"><Search size={16} /><input aria-label="Search offers" value={query} onChange={event => setQuery(event.target.value)} placeholder="Find an offer…" /></label>
        <div className="offers-filters" aria-label="Filter offers">{[['ALL', 'All offers'], ['ACTIVE', 'Live'], ['SCHEDULED', 'Scheduled'], ['DRAFT', 'Drafts'], ['PAUSED', 'Paused'], ['EXPIRED', 'Ended']].map(([value, label]) => <button type="button" key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}</div>
        <div className="offers-cards">
          {visibleOffers.length === 0 && <div className="offers-empty"><Gift size={34} strokeWidth={1.2} /><h3>{offers.length ? 'No matching offers' : 'Create an offer that fits your collection.'}</h3><p>{offers.length ? 'Try another name or status.' : 'Start with a preset or build your own discount, bundle or purchase reward in the offer builder.'}</p></div>}
          {visibleOffers.map(offer => <article className={'offer-card' + (editing?.id === offer.id ? ' is-editing' : '')} key={offer.id}>
            <div className="offer-card-top"><span className="offer-type-icon">{offer.kind === 'BUNDLE' ? <Tags size={22} /> : <Gift size={22} />}</span><span className={'offer-status is-' + offerState(offer).toLowerCase()}>{stateLabels[offerState(offer)]}</span></div>
            <span className="offer-card-type">{kindLabels[offer.kind].toUpperCase()}</span>
            <h3>{offer.nameEn}</h3>{offer.nameAr && <p className="offer-arabic" dir="rtl">{offer.nameAr}</p>}
            <div className="offer-card-value">{offerDescription(offer)}</div>
            <div className="offer-card-meta"><span><Package size={14} />{offer.scope === 'ALL' ? 'All products' + (offer.excludedProductIds?.length ? ' · ' + offer.excludedProductIds.length + ' excluded' : '') : offer.productIds.length + ' selected products'}</span><span>{repeatLabel(offer)}</span>{offer.kind === 'BUY_GET' && offer.rewardScope === 'SELECTED' && <span>{offer.rewardProductIds?.length ?? 0} reward products</span>}{(offer.minQuantity ?? 1) > 1 && <span>Minimum {offer.minQuantity} pieces</span>}{(offer.minSubtotal ?? 0) > 0 && <span>Minimum {formatEgp(offer.minSubtotal!)}</span>}{offer.maxDiscount != null && <span>Save up to {formatEgp(offer.maxDiscount)}</span>}{isGrouped(offer.kind) && offer.repeat && offer.maxGroups != null && <span>Up to {offer.maxGroups} groups</span>}</div>
            <p className="offer-card-dates"><CalendarDays size={13} />{offer.startDate || 'Starts immediately'} <ArrowRight size={12} /> {offer.endDate || 'No end date'}</p>
            <div className="offer-card-actions"><button type="button" disabled={busy} onClick={() => openEditor(offer)}><Pencil size={14} />Edit</button><button type="button" disabled={busy} onClick={() => openEditor(offer, true)}><Copy size={14} />Duplicate</button><button type="button" disabled={busy} onClick={() => toggleStatus(offer)}>{offer.status === 'ACTIVE' ? <Pause size={14} /> : <Play size={14} />}{offer.status === 'ACTIVE' ? 'Pause' : 'Activate'}</button></div>
          </article>)}
        </div>
        <div className="offers-library-note"><Sparkles size={17} /><p>The best eligible offer is selected automatically. Campaign offers do not stack with each other. Shipping is charged separately.</p></div>
      </section>

      <form id="offer-editor" className="offer-editor" onSubmit={handleSave} noValidate aria-describedby={error ? 'offer-save-error' : undefined}>
        <div className="offers-section-heading"><div><span>{editing ? 'REFINE YOUR PROMOTION' : 'BUILD SOMETHING LOVELY'}</span><h2>{editing ? 'Edit offer' : 'Create an offer'}</h2></div><span className="offer-type-icon"><Gift size={20} /></span></div>
        <fieldset disabled={busy}>
          <section className="offer-editor-section"><h3><span>01</span>Choose the offer</h3>
            <div className="offer-type-picker">
              <button type="button" aria-pressed={draft.kind === 'BUNDLE'} onClick={() => chooseKind('BUNDLE')}><Tags size={21} /><strong>Bundle price</strong><small>Several pieces, one price</small></button>
              <button type="button" aria-pressed={draft.kind === 'BUY_GET'} onClick={() => chooseKind('BUY_GET')}><Gift size={21} /><strong>Buy X, get Y</strong><small>Free or discounted reward pieces</small></button>
              <button type="button" aria-pressed={draft.kind === 'PRODUCT_DISCOUNT'} onClick={() => chooseKind('PRODUCT_DISCOUNT')}><Percent size={21} /><strong>Product discount</strong><small>A discount on each eligible piece</small></button>
              <button type="button" aria-pressed={draft.kind === 'ORDER_DISCOUNT'} onClick={() => chooseKind('ORDER_DISCOUNT')}><ShoppingBag size={21} /><strong>Order discount</strong><small>A discount on the eligible subtotal</small></button>
            </div>
            <div className="offer-presets"><span>Quick start:</span><button type="button" onClick={() => preset({ kind: 'BUNDLE', quantity: 4, bundlePrice: 1000 }, 4)}>4 for 1,000</button><button type="button" onClick={() => preset({ kind: 'BUY_GET', rewardType: 'FREE', rewardValue: 0, buyQuantity: 1, freeQuantity: 1 }, 2)}>Buy 1, get 1 free</button><button type="button" onClick={() => preset({ kind: 'BUY_GET', rewardType: 'FREE', rewardValue: 0, buyQuantity: 1, freeQuantity: 2 }, 3)}>Buy 1, get 2 free</button><button type="button" onClick={() => preset({ kind: 'BUY_GET', rewardType: 'PERCENT_OFF', rewardValue: 10, buyQuantity: 3, freeQuantity: 1 }, 4)}>Buy 3, get 10% off 4th</button><button type="button" onClick={() => preset({ kind: 'PRODUCT_DISCOUNT', rewardType: 'PERCENT_OFF', rewardValue: 15 }, 2)}>15% off products</button><button type="button" onClick={() => preset({ kind: 'ORDER_DISCOUNT', rewardType: 'AMOUNT_OFF', rewardValue: 100, minSubtotal: 1000 }, 2)}>Spend 1,000, save 100</button></div>
            <label className="offer-field">Offer name<input required maxLength={100} value={draft.nameEn} onChange={event => field('nameEn', event.target.value)} placeholder="e.g. The four-piece edit" /></label>
            <label className="offer-field">Arabic name <small>Optional</small><input dir="rtl" maxLength={100} value={draft.nameAr} onChange={event => field('nameAr', event.target.value)} placeholder="مثلاً: عرض الأربع قطع" /></label>
            {draft.kind === 'BUNDLE' ? <div className="offer-field-row">
              <label className="offer-field">Pieces per bundle<input type="number" min={2} max={100} step={1} required value={draft.quantity || ''} onChange={event => field('quantity', Number(event.target.value))} /></label>
              <label className="offer-field">Bundle price · EGP<input type="number" min={0.01} max={1000000} step="0.01" required value={draft.bundlePrice || ''} onChange={event => field('bundlePrice', Number(event.target.value))} /></label>
            </div> : draft.kind === 'BUY_GET' ? <div className="offer-field-row">
              <label className="offer-field">Buy · paid pieces<input type="number" min={1} max={99} required value={draft.buyQuantity || ''} onChange={event => field('buyQuantity', Number(event.target.value))} /></label>
              <label className="offer-field">Get · reward pieces<input type="number" min={1} max={99} required value={draft.freeQuantity || ''} onChange={event => field('freeQuantity', Number(event.target.value))} /></label>
            </div> : null}
            {draft.kind !== 'BUNDLE' && <div className="offer-field-row offer-reward-fields">
              <div className="offer-field"><label htmlFor="offer-discount-type">{draft.kind === 'BUY_GET' ? 'Reward type' : 'Discount type'}</label><AdminSelect id="offer-discount-type" label={draft.kind === 'BUY_GET' ? 'Reward type' : 'Discount type'} value={draft.rewardType} onChange={value => chooseRewardType(value as OfferInput['rewardType'])} options={discountOptions} disabled={busy} compact className="offer-discount-select" menuClassName="offer-discount-menu" menuHint="Choose how your customer saves, then enter the value." /></div>
              {draft.rewardType !== 'FREE' && <label className="offer-field">{draft.rewardType === 'PERCENT_OFF' ? 'Discount · %' : draft.rewardType === 'AMOUNT_OFF' ? draft.kind === 'ORDER_DISCOUNT' ? 'Discount · EGP per order' : 'Discount · EGP per piece' : draft.kind === 'ORDER_DISCOUNT' ? 'Eligible subtotal · EGP' : 'Price · EGP per piece'}<input aria-label="Reward value" type="number" min={0.01} max={draft.rewardType === 'PERCENT_OFF' ? 100 : 1000000} step="0.01" required value={draft.rewardValue || ''} onChange={event => field('rewardValue', Number(event.target.value))} /></label>}
            </div>}
            {grouped && <><label className="offer-checkbox"><input type="checkbox" aria-label="Repeat within the same order" checked={draft.repeat} onChange={event => { const repeat = event.target.checked; setDraft(previous => ({ ...previous, repeat, ...(!repeat ? { maxGroups: null } : {}) })); setError(''); setMessage(''); }} /><span><strong>Repeat within the same order</strong><small>{draft.repeat ? 'Every complete group qualifies again.' : 'Only one group qualifies per order.'}</small></span></label>{draft.repeat && <label className="offer-field">Maximum groups per order <small>Optional</small><input aria-label="Maximum groups per order" type="number" min={1} max={1000} step={1} value={draft.maxGroups ?? ''} placeholder="Unlimited" onChange={event => field('maxGroups', event.target.value === '' ? null : Number(event.target.value))} /></label>}</>}
          </section>

          <section className="offer-editor-section"><h3><span>02</span>Choose the products</h3>
            {needsProducts && !catalog && (failed
              ? <button type="button" onClick={() => setFailed(false)}>Could not load products. Retry</button>
              : <p role="status">Loading products…</p>)}
            <div className="offer-scope-picker"><label><input type="radio" name="offer-scope" checked={draft.scope === 'ALL'} onChange={() => field('scope', 'ALL')} /><span>All products<small>Includes future products</small></span></label><label><input type="radio" name="offer-scope" checked={draft.scope === 'SELECTED'} onChange={() => field('scope', 'SELECTED')} /><span>Selected products<small>Create your own edit</small></span></label></div>
            {draft.scope === 'SELECTED' && <OfferProductPicker key={editing?.id ?? 'new'} products={products} value={draft.productIds} onChange={ids => field('productIds', ids)} disabled={busy} />}
            {draft.scope === 'ALL' && <details onToggle={event => setExclusionsOpen(event.currentTarget.open)} className="offer-exclusions" open={(draft.excludedProductIds?.length ?? 0) > 0 || undefined}>
              <summary><span><strong>Exclude products</strong><small>Optional · pick the products you don’t want in this offer</small></span><b>{draft.excludedProductIds?.length ?? 0} excluded</b></summary>
              <p className="offer-help">Excluded products are sold at their normal price and don’t count toward this offer’s conditions. New products you add later are included unless you exclude them here.</p>
              <OfferProductPicker key={'excluded-' + (editing?.id ?? 'new')} purpose="exclude" products={products} value={draft.excludedProductIds ?? []} onChange={ids => field('excludedProductIds', ids)} disabled={busy} />
            </details>}
            {draft.kind === 'BUY_GET' ? <>
              <label className="offer-field">Reward products<select aria-label="Reward products" value={draft.rewardScope ?? 'SAME'} onChange={event => field('rewardScope', event.target.value as OfferInput['rewardScope'])}><option value="SAME">Same eligible products as the purchase</option><option value="SELECTED">Choose separate reward products</option></select></label>
              {separateRewards && <div className="offer-reward-products" role="group" aria-label="Choose reward products"><p className="offer-help">Choose the products that can receive the reward. These pieces must be added to the bag in addition to the qualifying purchase.</p><OfferProductPicker key={'rewards-' + (editing?.id ?? 'new')} products={products} value={draft.rewardProductIds ?? []} onChange={ids => field('rewardProductIds', ids)} disabled={busy} /></div>}
              <label className="offer-field">When several pieces qualify<select aria-label="Reward selection" value={draft.rewardSelection ?? 'CHEAPEST'} onChange={event => field('rewardSelection', event.target.value as OfferInput['rewardSelection'])}><option value="CHEAPEST">Reward the lowest-priced pieces</option><option value="MOST_EXPENSIVE">Reward the highest-priced pieces</option></select></label>
              <p className="offer-help">Customers can mix eligible products and colours. Reward pieces must be in the bag. Each piece counts once, as a purchase or a reward.</p>
            </> : <p className="offer-help">{draft.kind === 'BUNDLE' ? 'Customers can mix eligible products and colours to complete each bundle.' : draft.kind === 'PRODUCT_DISCOUNT' ? 'The discount applies to each eligible piece once the conditions below are met.' : 'The discount applies once to the eligible products subtotal. Products outside your selection and shipping are excluded.'}</p>}
          </section>

          <section className="offer-editor-section"><h3><span>03</span>Set conditions & limits</h3>
            <div className="offer-field-row">
              <label className="offer-field">Minimum eligible pieces<input aria-label="Minimum eligible pieces" type="number" min={1} max={1000} step={1} required value={draft.minQuantity ?? 1} onChange={event => field('minQuantity', Number(event.target.value))} /></label>
              <label className="offer-field">Minimum eligible spend · EGP<input aria-label="Minimum eligible spend" type="number" min={0} max={1000000} step="0.01" required value={draft.minSubtotal ?? 0} onChange={event => field('minSubtotal', Number(event.target.value))} /></label>
            </div>
            <p className="offer-help">Conditions use eligible product prices before this campaign and product quantity offers. {separateRewards ? 'Only qualifying purchase products count toward these conditions.' : 'Products outside your selection do not count.'} Enter 1 piece and 0 EGP for no extra minimum.</p>
            <label className="offer-field">Maximum discount per order · EGP <small>Optional</small><input aria-label="Maximum discount per order" type="number" min={0.01} max={1000000} step="0.01" value={draft.maxDiscount ?? ''} placeholder="No discount cap" onChange={event => field('maxDiscount', event.target.value === '' ? null : Number(event.target.value))} /></label>
          </section>

          <section className="offer-editor-section"><h3><span>04</span>Set the dates & status</h3>
            <div className="offer-field-row">
              <AdminDatePicker label="Start date" value={draft.startDate} onChange={value => field('startDate', value)} max={draft.endDate || undefined} placeholder="Starts immediately" disabled={busy} />
              <AdminDatePicker label="End date" value={draft.endDate} onChange={value => field('endDate', value)} min={draft.startDate || undefined} placeholder="No end date" disabled={busy} />
            </div>
            <p className="offer-help">Cairo time. The end date includes the full day. Leave dates empty for an open-ended offer.</p>
            <div className="offer-status-picker">{(['DRAFT', 'ACTIVE', 'PAUSED'] as const).map(status => <label key={status}><input type="radio" name="offer-status" checked={draft.status === status} onChange={() => field('status', status)} />{status === 'ACTIVE' ? 'Active / scheduled' : stateLabels[status]}</label>)}</div>
          </section>

          <div className="offer-preview"><span>YOUR CUSTOMER SEES</span><h3>{offerDescription(draft)}</h3><p className="offer-preview-arabic" dir="rtl">{offerDescription(draft, true)}</p><p>{draft.scope === 'ALL' ? 'Across the collection' + (draft.excludedProductIds?.length ? ', except ' + draft.excludedProductIds.length + (draft.excludedProductIds.length === 1 ? ' excluded product' : ' excluded products') : '') : draft.productIds.length + ' selected products'} · {repeatLabel(draft)}</p><small>The lower price wins. Existing quantity offers and this campaign are compared on the same eligible products.</small></div>
          <section className="offer-simulator" aria-label="Try your offer">
            <h3><Calculator size={17} />Try your offer</h3><p>Test a sample bag before saving. This calculation ignores dates and status so you can test drafts too.</p>
            <div className="offer-field-row"><label className="offer-field">{separateRewards ? 'Purchase pieces' : 'Eligible pieces'}<input aria-label="Sample eligible quantity" type="number" min={1} max={1000} step={1} value={sampleQuantity || ''} onChange={event => setSampleQuantity(Number(event.target.value))} /></label><label className="offer-field">Price per piece · EGP<input aria-label="Sample eligible price" type="number" min={0.01} max={1000000} step="0.01" value={samplePrice || ''} onChange={event => setSamplePrice(Number(event.target.value))} /></label></div>
            {separateRewards && <div className="offer-field-row"><label className="offer-field">Reward pieces<input aria-label="Sample reward quantity" type="number" min={0} max={1000} step={1} value={sampleRewardQuantity} onChange={event => setSampleRewardQuantity(Number(event.target.value))} /></label><label className="offer-field">Reward price per piece · EGP<input aria-label="Sample reward price" type="number" min={0.01} max={1000000} step="0.01" value={sampleRewardPrice || ''} onChange={event => setSampleRewardPrice(Number(event.target.value))} /></label></div>}
            <div className="offer-simulator-result" aria-live="polite">{samplePricing ? <><dl><div><dt>Before offer</dt><dd>{formatEgp(samplePricing.baseSubtotal)}</dd></div><div className="is-saving"><dt>Customer saves</dt><dd data-testid="sample-savings">{formatEgp(samplePricing.discountTotal)}</dd></div><div className="is-total"><dt>After offer</dt><dd>{formatEgp(samplePricing.total)}</dd></div></dl><p>{samplePricing.discountTotal > 0 ? 'This sample bag qualifies for your offer.' : 'No savings for this sample. Check the quantity, spend conditions and reward price.'}</p></> : <p>{!validSample ? 'Enter valid sample quantities and prices, up to 1,000 pieces in total.' : previewInput.success ? 'Enter your offer details to test a sample.' : previewInput.error.issues[0]?.message}</p>}</div>
            <small>Uses sample prices without other offers. {separateRewards ? `Sample purchase: ${sampleProductName(sampleBuyProductId)}. Sample reward: ${sampleProductName(sampleRewardProductId)}. Reward products also count toward purchase conditions when included in the purchase selection.` : 'All sample pieces are eligible products.'} Shipping is excluded.</small>
          </section>
          {error && <p id="offer-save-error" className="offer-save-error">{error}</p>}
          <div className="offer-editor-footer"><button type="button" className="offers-secondary" onClick={reset}>Clear</button><button className="offers-primary" type="submit">{busy ? 'Saving…' : editing ? 'Save changes' : 'Create offer'}<ArrowRight size={16} /></button></div>
        </fieldset>
      </form>
    </div>
  </div>;
}
