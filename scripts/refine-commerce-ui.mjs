import { readFile, writeFile } from 'node:fs/promises';

function replaceOnce(source, before, after) {
  if (!source.includes(before)) throw new Error(`Missing UI anchor: ${before.slice(0, 75)}`);
  return source.replace(before, after);
}

let header = await readFile('components/admin/AdminHeader.tsx', 'utf8');
header = replaceOnce(header, '<Link className="admin-all-alerts" href="/admin/notifications" onClick={() => setShowBellDropdown(false)}>View all notifications<ArrowUpRight size={14} /></Link>', '<p className="admin-all-alerts">Your latest boutique updates</p>');
await writeFile('components/admin/AdminHeader.tsx', header);

let orders = await readFile('components/admin/OrdersManagerClient.tsx', 'utf8');
orders = replaceOnce(orders, "import { formatEgp } from '@/lib/money';", "import { formatEgp } from '@/lib/money';\nimport { productImagePosition } from '@/lib/product-image';\nimport { LayoutGrid, List, ArrowUpRight, MapPin } from 'lucide-react';");
orders = replaceOnce(orders, 'const [showExportPanel, setShowExportPanel] = useState(false);', "const [showExportPanel, setShowExportPanel] = useState(false);\n  const [orderView, setOrderView] = useState<'list' | 'grid'>('list');");
orders = replaceOnce(orders, 'className="space-y-6 max-w-7xl mx-auto font-sans pb-24"', 'className="orders-workspace space-y-6 pb-12"');
orders = replaceOnce(orders, 'className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-lg border border-[#E9D9DE] shadow-boutique"', 'className="workspace-page-heading"');
orders = replaceOnce(orders, 'Orders & Invoices Hub', 'Every order. A little care.');
orders = replaceOnce(orders, 'Browse orders, instant status switching, quick customer call & WhatsApp chat, and 1-click Excel reports & invoices.', 'From the first hello to the final delivery. Keep every detail in view.');
const reportMarker = '      {/* Expandable In-Page Excel Report Configuration Box */}';
orders = replaceOnce(orders, reportMarker, `      <div className="workspace-metrics"><div><span>Orders in this view</span><strong>{totalOrdersCount.toString().padStart(2, '0')}</strong><small>Matching your current filters</small></div><div><span>Awaiting confirmation</span><strong>{(statusCounts.PENDING || 0).toString().padStart(2, '0')}</strong><small>Across all orders</small></div><div><span>Delivered</span><strong>{(statusCounts.DELIVERED || 0).toString().padStart(2, '0')}</strong><small>Across all orders</small></div></div>\n${reportMarker}`);
const start = orders.indexOf('      {/* BOUTIQUE ORDER CARDS GRID');
const end = orders.indexOf('      {/* PAGINATION:', start);
if (start < 0 || end < 0) throw new Error('Order card anchors missing');
orders = orders.slice(0, start) + `      <div className="order-results-heading"><span>{orders.length} orders on this page {selectedOrderIds.length > 0 && <strong> · {selectedOrderIds.length} selected</strong>}</span><div className="workspace-view-toggle"><button onClick={() => setOrderView('list')} aria-label="Order list view" aria-pressed={orderView === 'list'}><List size={18} /></button><button onClick={() => setOrderView('grid')} aria-label="Order grid view" aria-pressed={orderView === 'grid'}><LayoutGrid size={16} /></button></div></div>
      {orders.length === 0 ? <div className="workspace-empty"><ShoppingBag size={34} strokeWidth={1} /><h2>A quieter corner of your boutique.</h2><p>No orders match these filters. Try a different name, status, or location.</p><button className="text-link" onClick={() => updateQuery({ search: null, status: null, gov: null, productId: null, page: null })}>Clear all filters</button></div> : <div className={\`order-collection \${orderView === 'grid' ? 'is-grid' : ''}\`}>
        {orders.map((order) => {
          const firstItem = order.items[0];
          const image = firstItem?.productImage || '/brand/campaign-crafted-detail.jpeg';
          const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
          const selected = selectedOrderIds.includes(order.id);
          const updating = updatingOrderId === order.id;
          return <article key={order.id} className={\`order-piece \${selected ? 'is-selected' : ''}\`} aria-busy={updating}>
            <div className="order-piece-top"><label><input type="checkbox" checked={selected} onChange={() => toggleSelectOrder(order.id)} aria-label={\`Select order \${order.orderNumber}\`} /><Link href={\`/admin/orders/\${order.id}\`}>#{order.orderNumber}</Link></label><span className={\`order-status-badge \${getStatusBadgeClass(order.orderStatus)}\`}>{order.orderStatus.toLowerCase()}</span><time dateTime={new Date(order.createdAt).toISOString()}>{formatOrderDate(order.createdAt)}</time></div>
            <div className="order-piece-main"><div className="order-customer"><div className="order-photo"><Image src={image} alt={firstItem?.productNameEn || 'Ordered handbag'} fill sizes="80px" className="object-cover" style={{ objectPosition: productImagePosition(image) }} /></div><div><span className="order-detail-label">Customer</span><h2>{order.customerName}</h2><a href={\`tel:\${order.primaryPhone}\`}>{order.primaryPhone}</a><span className="order-item-count">{itemCount} {itemCount === 1 ? 'piece' : 'pieces'} · {firstItem?.productNameEn || 'Handbag order'}</span></div></div><div className="order-delivery"><span className="order-detail-label">Delivery & payment</span><strong><MapPin size={13} />{order.governorateNameEn || order.city}</strong><p>{order.city}</p><span className="order-payment-method">{order.paymentMethod === 'COD' ? 'Cash on delivery' : order.paymentMethod}</span></div><div className="order-balance"><span className="order-detail-label">To collect</span><strong>{formatEgp(order.remainingDue)}</strong><details><summary>Payment breakdown</summary><p>Order total <span>{formatEgp(order.finalTotal)}</span></p><p>Verified deposit <span>{formatEgp(order.verifiedDeposit)}</span></p></details></div></div>
            <div className="order-piece-footer"><label className="order-status-control"><span>Status</span><select value={order.orderStatus} disabled={updating} onChange={(event) => handleQuickStatusChange(order.id, event.target.value)} aria-label={\`Status for order \${order.orderNumber}\`}>{ORDER_STATUSES.filter((status) => status.key !== 'ALL').map((status) => <option key={status.key} value={status.key}>{status.label.toLowerCase()}</option>)}</select></label><div className="order-contact-actions"><a href={\`tel:\${order.primaryPhone}\`} aria-label={\`Call \${order.customerName}\`}><Phone size={14} /><span>Call</span></a><a href={getWhatsAppLink(order.primaryPhone)} target="_blank" rel="noopener noreferrer" aria-label={\`Chat with \${order.customerName} on WhatsApp\`}><MessageCircle size={14} /><span>WhatsApp</span></a><Link href={\`/admin/orders/\${order.id}/invoice\`} target="_blank" rel="noopener noreferrer"><Printer size={14} /><span>Invoice</span></Link></div><Link href={\`/admin/orders/\${order.id}\`} className="order-open-link">Open order<ArrowUpRight size={15} /></Link></div>
          </article>;
        })}
      </div>}

` + orders.slice(end);
await writeFile('components/admin/OrdersManagerClient.tsx', orders);

let form = await readFile('components/admin/ProductForm.tsx', 'utf8');
form = replaceOnce(form, "import Link from 'next/link';", "import Link from 'next/link';\nimport { formatEgp } from '@/lib/money';\nimport { productImagePosition } from '@/lib/product-image';");
form = replaceOnce(form, "    })) || [\n      { url: '/brand/campaign-see-yourself.jpeg', isMain: true, colorVariantId: null },\n    ]", '    })) || []');
form = replaceOnce(form, 'className="max-w-5xl mx-auto font-sans pb-24"', 'className="product-editor-workspace"');
form = replaceOnce(form, 'className="bg-white p-6 sm:p-10 rounded-lg border border-[#E9D9DE] shadow-boutique space-y-8"', 'className="product-editor-layout"');
form = replaceOnce(form, 'className="border-b border-[#E9D9DE] pb-5"', 'className="product-editor-heading workspace-page-heading"');
form = replaceOnce(form, 'Boutique Catalog Curator', 'A NEW PIECE OF THE STORY');
form = replaceOnce(form, "{isEditing ? `Edit Handbag: ${initialProduct.nameEn}` : 'Create New Luxury Handbag'}", "{isEditing ? 'Refine your piece.' : 'Make room for something beautiful.'}");
form = replaceOnce(form, 'Configure bilingual titles, pricing, multi-image upload with drag-and-drop reordering, and color-specific photography.', 'Give your piece a name, a story, and its own place in the collection.');
form = replaceOnce(form, '<form onSubmit={handleSubmit} className="space-y-8 text-xs">', '<form id="product-editor-form" onSubmit={handleSubmit} className="product-editor-form text-xs">');
form = replaceOnce(form, '{/* SECTION 1: Bilingual Names & Category */}\n          <div className="space-y-4">', '{/* Product story and pricing */}\n          <section id="piece-details" className="editor-section space-y-4">');
form = replaceOnce(form, '1. General Information', '01 / The essentials');
form = replaceOnce(form, '          {/* SECTION 2: COLOR VARIANTS', '          {/* SECTION 2: COLOR VARIANTS');
form = replaceOnce(form, '          </div>\n\n          {/* SECTION 2: COLOR VARIANTS', '          </section>\n\n          {/* SECTION 2: COLOR VARIANTS');
form = replaceOnce(form, '<div className="p-6 rounded-lg bg-[#FCF7F8]/60 border border-[#E9D9DE] space-y-5">', '<div id="piece-colours" className="editor-section space-y-5">');
form = replaceOnce(form, '2. Color Variants & Dedicated Photos', '02 / Colours & stock');
form = replaceOnce(form, '<div className="p-6 rounded-lg bg-white border border-[#E9D9DE] shadow-boutique space-y-6">', '<div id="piece-photography" className="editor-section space-y-6">');
form = replaceOnce(form, '3. Multi-Image Gallery & Drag-and-Drop Reordering', '03 / A little visual storytelling');
const quickStart = form.indexOf('            {/* Quick Pick Brand Campaign Assets */}');
const quickEnd = form.indexOf('            {/* Manual URL Input */}', quickStart);
if (quickStart < 0 || quickEnd < 0) throw new Error('Product photo picker anchors missing');
form = form.slice(0, quickStart) + form.slice(quickEnd);
form = replaceOnce(form, '<div className="pt-6 border-t border-[#E9D9DE] flex justify-end gap-4">', '<div className="editor-submit-bar">');
form = replaceOnce(form, 'disabled={isSaving}', 'disabled={isSaving || isUploading}');
form = replaceOnce(form, "{isSaving ? 'Saving Product...' : isEditing ? 'Update Handbag' : 'Create Handbag'}", "{isSaving ? 'Saving your piece…' : isEditing ? 'Save changes' : 'Create product'}");
form = replaceOnce(form, '        </form>\n\n      </div>', `        </form>
        <aside className="editor-preview"><div className="editor-preview-sticky"><span className="eyebrow">A GLIMPSE OF YOUR PIECE</span><div className="editor-preview-card"><div className="editor-preview-image">{images[0]?.url ? <Image src={images[0].url} alt={nameEn || 'Product preview'} fill sizes="320px" className="object-cover" style={{ objectPosition: productImagePosition(images[0].url) }} /> : <div className="editor-photo-placeholder"><ImageIcon size={38} strokeWidth={1} /><p>Your story starts<br /><em>with a photograph.</em></p></div>}<span className="catalog-status">{isPublished ? 'Ready to publish' : 'Draft'}</span></div><div className="editor-preview-copy"><span className="catalog-category">{categories.find((category) => category.id === categoryId)?.nameEn || 'The collection'}</span><h2>{nameEn || 'Your next favourite'}</h2><p dir="rtl">{nameAr || 'قطعة جديدة في الحكاية'}</p><strong>{Number(basePrice) > 0 ? formatEgp(Number(discountPrice) || Number(basePrice)) : 'Add a price'}</strong><div className="editor-preview-swatches">{colorVariants.map((variant, index) => <span key={variant.id || index} style={{ backgroundColor: variant.colorHex }} title={variant.colorNameEn} />)}</div></div></div><nav aria-label="Product editor sections" className="editor-section-links"><a href="#piece-details"><span>01</span>The essentials<CheckCircle2 size={14} className={nameEn && nameAr && Number(basePrice) > 0 ? 'is-complete' : ''} /></a><a href="#piece-colours"><span>02</span>Colours & stock<span>{colorVariants.length}</span></a><a href="#piece-photography"><span>03</span>Photography<span>{images.length}</span></a></nav><p className="editor-preview-note">{isPublished ? 'This piece will be visible in the boutique when you save.' : 'Saved as a draft. Publish it whenever you’re ready.'}</p><button type="submit" form="product-editor-form" disabled={isSaving || isUploading} className="workspace-primary editor-preview-save">{isSaving ? 'Saving…' : isEditing ? 'Save changes' : 'Create product'}<CheckCircle2 size={15} /></button></div></aside>
      </div>`);
await writeFile('components/admin/ProductForm.tsx', form);
console.log('Order workspace and product editor refreshed.');
