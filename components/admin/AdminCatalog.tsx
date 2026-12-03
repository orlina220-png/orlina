'use client';

import { useState, useMemo, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from '@/components/ui/IntentLink';
import Image from 'next/image';
import { AdminButton } from './AdminButton';
import {
  Check,
  CircleAlert,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Tag,
  X,
  LayoutGrid,
  List,
  Eye,
  EyeOff,
  Trash2,
  AlertTriangle,
  Layers,
  ExternalLink,
  FolderOpen,
  Sparkles,
  Info,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { AdminSelect } from './AdminSelect';
import { formatEgp } from '@/lib/money';
import { productImagePosition } from '@/lib/product-image';
import { useConfirm } from '@/components/ui/LuxuryConfirmModal';
import { productColorSwatchStyle } from '@/lib/product-colors';

export interface CatalogVariant {
  id: string;
  sku: string;
  colorHex: string;
  colorNameEn: string;
  colorNameAr?: string;
  stock: number;
  restockedAt: Date | string | null;
  priceOverride?: number | null;
}

export interface CatalogProduct {
  id: string;
  slug: string;
  nameEn: string;
  nameAr: string;
  basePrice: number;
  discountPrice: number | null;
  isPublished: boolean;
  isArchived: boolean;
  isNewArrival: boolean;
  isBestSeller: boolean;
  category: { id?: string; nameEn: string; nameAr?: string; slug?: string } | null;
  images: { url: string; isMain: boolean }[];
  orderItems: { quantity: number }[];
  _count?: { orderItems: number };
  colorVariants: CatalogVariant[];
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export interface CatalogCategoryOption {
  id: string;
  nameEn: string;
  nameAr: string;
}

type CatalogStatus = 'all' | 'active' | 'offer' | 'draft' | 'archived';
type StockFilter = 'all' | 'in_stock' | 'low_stock' | 'out_of_stock' | 'pending_restock';
type SortOption = 'newest' | 'oldest' | 'price_asc' | 'price_desc' | 'stock_asc' | 'stock_desc' | 'name_asc';
type ViewMode = 'table' | 'grid';
type RestockState = { loading: boolean; complete: boolean; error: string };

const MAX_BULK_SELECTION = 100;
const OFFER_PRESETS = [10, 15, 20, 25, 30, 50];

export function AdminCatalog({
  products: initialProducts,
  maxProducts,
  categories = [],
}: {
  products: CatalogProduct[];
  activeCount: number;
  maxProducts: number | null;
  categories?: CatalogCategoryOption[];
}) {
  const router = useRouter();
  const { confirm } = useConfirm();

  // Primary filtering and view states
  const [products, setProducts] = useState<CatalogProduct[]>(initialProducts);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<CatalogStatus>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [viewMode, setViewMode] = useState<ViewMode>('table');

  // Bulk and interactive states
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState('');
  const [toastMsg, setToastMsg] = useState<{ text: string; type: 'success' | 'error' | 'info' } | null>(null);

  // Expanded variant breakdown row
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Dialogs
  const [offerDialogOpen, setOfferDialogOpen] = useState(false);
  const [offerPercent, setOfferPercent] = useState('15');
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [productToDelete, setProductToDelete] = useState<CatalogProduct | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Restock states per product
  const [restockStates, setRestockStates] = useState<Record<string, RestockState>>({});

  // Show temporary toast message
  function showToast(text: string, type: 'success' | 'error' | 'info' = 'success') {
    setToastMsg({ text, type });
    setTimeout(() => {
      setToastMsg((current) => (current?.text === text ? null : current));
    }, 4000);
  }

  // Pre-calculated stats for the top KPI dashboard
  const stats = useMemo(() => {
    let active = 0;
    let draft = 0;
    let offer = 0;
    let archived = 0;
    let lowOrZeroStock = 0;
    let totalStockUnits = 0;

    for (const p of products) {
      const isLive = p.isPublished && !p.isArchived;
      if (p.isArchived) archived++;
      else if (isLive) active++;
      else draft++;

      if (p.discountPrice !== null && p.discountPrice < p.basePrice) {
        offer++;
      }

      const pStock = p.colorVariants.reduce((sum, v) => sum + v.stock, 0);
      totalStockUnits += pStock;
      if (pStock <= 5) {
        lowOrZeroStock++;
      }
    }

    return {
      total: products.length,
      active,
      draft,
      offer,
      archived,
      lowOrZeroStock,
      totalStockUnits,
    };
  }, [products]);

  // Filtering & Sorting pipeline
  const filteredAndSortedProducts = useMemo(() => {
    const search = query.trim().toLowerCase();

    const filtered = products.filter((product) => {
      // 1. Text Search
      if (search) {
        const matchesNameEn = product.nameEn.toLowerCase().includes(search);
        const matchesNameAr = product.nameAr.toLowerCase().includes(search);
        const matchesSlug = product.slug.toLowerCase().includes(search);
        const matchesCategory =
          product.category?.nameEn?.toLowerCase().includes(search) ||
          product.category?.nameAr?.toLowerCase().includes(search);
        const matchesSku = product.colorVariants.some((v) => v.sku.toLowerCase().includes(search));
        const matchesVariantColor = product.colorVariants.some(
          (v) =>
            v.colorNameEn.toLowerCase().includes(search) ||
            (v.colorNameAr && v.colorNameAr.toLowerCase().includes(search))
        );

        if (!matchesNameEn && !matchesNameAr && !matchesSlug && !matchesCategory && !matchesSku && !matchesVariantColor) {
          return false;
        }
      }

      // 2. Status Tab
      const isLive = product.isPublished && !product.isArchived;
      if (status === 'active' && !isLive) return false;
      if (status === 'draft' && (product.isPublished || product.isArchived)) return false;
      if (status === 'offer' && !(product.discountPrice !== null && product.discountPrice < product.basePrice))
        return false;
      if (status === 'archived' && !product.isArchived) return false;

      // 3. Category Filter
      if (selectedCategory !== 'all') {
        const catMatch = product.category?.id === selectedCategory || product.category?.nameEn === selectedCategory;
        if (!catMatch) return false;
      }

      // 4. Stock Filter
      const totalStock = product.colorVariants.reduce((sum, v) => sum + v.stock, 0);
      const pendingRestock = product.orderItems.reduce((sum, item) => sum + item.quantity, 0);

      if (stockFilter === 'in_stock' && totalStock <= 5) return false;
      if (stockFilter === 'low_stock' && (totalStock === 0 || totalStock > 5)) return false;
      if (stockFilter === 'out_of_stock' && totalStock > 0) return false;
      if (stockFilter === 'pending_restock' && pendingRestock === 0) return false;

      return true;
    });

    // Sorting
    return filtered.sort((a, b) => {
      const aPrice = a.discountPrice ?? a.basePrice;
      const bPrice = b.discountPrice ?? b.basePrice;
      const aStock = a.colorVariants.reduce((s, v) => s + v.stock, 0);
      const bStock = b.colorVariants.reduce((s, v) => s + v.stock, 0);

      switch (sortBy) {
        case 'newest': {
          const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return bTime - aTime;
        }
        case 'oldest': {
          const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return aTime - bTime;
        }
        case 'price_asc':
          return aPrice - bPrice;
        case 'price_desc':
          return bPrice - aPrice;
        case 'stock_asc':
          return aStock - bStock;
        case 'stock_desc':
          return bStock - aStock;
        case 'name_asc':
          return a.nameEn.localeCompare(b.nameEn);
        default:
          return 0;
      }
    });
  }, [products, query, status, selectedCategory, stockFilter, sortBy]);

  const pagedProducts = filteredAndSortedProducts;

  const allFilteredSelected =
    filteredAndSortedProducts.length > 0 &&
    filteredAndSortedProducts.every((product) => selectedIds.includes(product.id));

  // Selection handlers
  function toggleSelection(id: string) {
    if (!selectedIds.includes(id) && selectedIds.length >= MAX_BULK_SELECTION) {
      setBulkError(`Select up to ${MAX_BULK_SELECTION} products at a time.`);
      return;
    }
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
    setBulkError('');
  }

  function toggleAllFiltered() {
    if (allFilteredSelected) {
      setSelectedIds((prev) => prev.filter((id) => !filteredAndSortedProducts.some((p) => p.id === id)));
    } else {
      const next = Array.from(new Set([...selectedIds, ...filteredAndSortedProducts.map((p) => p.id)]));
      if (next.length > MAX_BULK_SELECTION) {
        setBulkError(`Select up to ${MAX_BULK_SELECTION} products at a time.`);
        return;
      }
      setSelectedIds(next);
    }
    setBulkError('');
  }

  // Bulk / Single update operations
  async function updateProductsBulk(
    action: 'set-active' | 'apply-offer' | 'clear-offer',
    values: { isPublished?: boolean; percentage?: number } = {},
    targetIds = selectedIds,
    clearSelection = true
  ) {
    if (!targetIds.length || bulkBusy) return;
    setBulkBusy(true);
    setBulkError('');

    try {
      const response = await fetch('/api/admin/products/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: targetIds, action, ...values }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not update products.');

      // Update local state optimistically
      setProducts((prev) =>
        prev.map((product) => {
          if (!targetIds.includes(product.id)) return product;
          if (action === 'set-active') {
            return { ...product, isPublished: Boolean(values.isPublished) };
          }
          if (action === 'clear-offer') {
            return { ...product, discountPrice: null };
          }
          if (action === 'apply-offer' && typeof values.percentage === 'number') {
            const discountPrice = Math.round(product.basePrice * (1 - values.percentage / 100));
            return { ...product, discountPrice };
          }
          return product;
        })
      );

      if (clearSelection) setSelectedIds([]);
      setOfferDialogOpen(false);

      const actionText =
        action === 'set-active'
          ? values.isPublished
            ? `Activated ${targetIds.length} ${targetIds.length === 1 ? 'product' : 'products'}`
            : `Drafted ${targetIds.length} ${targetIds.length === 1 ? 'product' : 'products'}`
          : action === 'apply-offer'
          ? `Applied ${values.percentage}% discount to ${targetIds.length} products`
          : `Removed discount from ${targetIds.length} products`;

      showToast(actionText, 'success');
      router.refresh();
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Could not update products.';
      setBulkError(msg);
      showToast(msg, 'error');
    } finally {
      setBulkBusy(false);
    }
  }

  // Toggle single product active/draft
  async function toggleSingleStatus(product: CatalogProduct) {
    const nextPublished = !product.isPublished;
    await updateProductsBulk('set-active', { isPublished: nextPublished }, [product.id], false);
  }

  // Submit discount modal
  function submitOffer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const percentage = Number(offerPercent);
    if (!Number.isInteger(percentage) || percentage < 1 || percentage > 99) {
      setBulkError('Enter a valid discount percentage from 1% to 99%.');
      return;
    }
    void updateProductsBulk('apply-offer', { percentage });
  }

  // Restock cancelled items
  async function restockProduct(product: CatalogProduct) {
    const quantity = product.orderItems.reduce((sum, item) => sum + item.quantity, 0);
    if (!quantity || restockStates[product.id]?.loading) return;

    const confirmed = await confirm({
      title: 'Restock Items?',
      message: `Return ${quantity} ${quantity === 1 ? 'piece' : 'pieces'} of "${product.nameEn}" from cancelled or returned orders back to active boutique inventory?`,
      confirmText: 'Restock to Inventory',
      cancelText: 'Cancel',
      type: 'warning',
    });
    if (!confirmed) {
      return;
    }

    setRestockStates((prev) => ({
      ...prev,
      [product.id]: { loading: true, complete: false, error: '' },
    }));

    try {
      const response = await fetch(`/api/admin/products/${product.id}/restock`, { method: 'POST' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not restock cancelled items.');

      setRestockStates((prev) => ({
        ...prev,
        [product.id]: { loading: false, complete: true, error: '' },
      }));

      showToast(`Restocked ${quantity} items for ${product.nameEn}`, 'success');
      router.refresh();
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Could not restock cancelled items.';
      setRestockStates((prev) => ({
        ...prev,
        [product.id]: { loading: false, complete: false, error: msg },
      }));
      showToast(msg, 'error');
    }
  }

  // Delete / Archive single product
  async function confirmDeleteProduct() {
    if (!productToDelete || deleteBusy) return;
    setDeleteBusy(true);

    try {
      const response = await fetch(`/api/admin/products/${productToDelete.id}`, { method: 'DELETE' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not delete product.');

      if (result.message?.includes('archived')) {
        setProducts((prev) =>
          prev.map((p) => (p.id === productToDelete.id ? { ...p, isArchived: true, isPublished: false } : p))
        );
        showToast(`Safely archived "${productToDelete.nameEn}" (order history preserved).`, 'info');
      } else {
        setProducts((prev) => prev.filter((p) => p.id !== productToDelete.id));
        showToast(`Product "${productToDelete.nameEn}" deleted.`, 'success');
      }

      setDeleteDialogOpen(false);
      setProductToDelete(null);
      setSelectedIds((prev) => prev.filter((id) => id !== productToDelete.id));
      router.refresh();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to delete product', 'error');
    } finally {
      setDeleteBusy(false);
    }
  }

  // Reset all filters to default
  function resetFilters() {
    setQuery('');
    setStatus('all');
    setSelectedCategory('all');
    setStockFilter('all');
    setSortBy('newest');
  }

  const isFiltered =
    query.trim() !== '' ||
    status !== 'all' ||
    selectedCategory !== 'all' ||
    stockFilter !== 'all' ||
    sortBy !== 'newest';

  // Status tabs with sleek modern counters
  const statusTabs: { key: CatalogStatus; label: string; count: number }[] = [
    { key: 'all', label: 'All Pieces', count: stats.total },
    { key: 'active', label: 'Live in Store', count: stats.active },
    { key: 'offer', label: 'On Offer', count: stats.offer },
    { key: 'draft', label: 'Drafts', count: stats.draft },
    { key: 'archived', label: 'Archived', count: stats.archived },
  ];

  return (
    <div className="catalog-workspace max-w-[1600px] mx-auto px-2 sm:px-4 pb-28">
      {/* Toast Notification Banner */}
      {toastMsg && (
        <div
          role="status"
          className={`fixed top-6 right-6 z-50 flex items-center gap-3 px-5 py-3.5 rounded-xl shadow-xl transition-all duration-300 animate-slide-in ${
            toastMsg.type === 'error'
              ? 'bg-[#532735] text-rose-100 border border-rose-400/30'
              : toastMsg.type === 'info'
              ? 'bg-[#2A1D24] text-[#E4C5CF] border border-[#A56A78]/40'
              : 'bg-[#183626] text-emerald-100 border border-emerald-400/30'
          }`}
        >
          {toastMsg.type === 'error' ? (
            <CircleAlert size={17} className="text-rose-400 flex-shrink-0" />
          ) : toastMsg.type === 'info' ? (
            <Info size={17} className="text-[#E4C5CF] flex-shrink-0" />
          ) : (
            <Check size={17} className="text-emerald-400 flex-shrink-0" />
          )}
          <span className="text-xs font-medium">{toastMsg.text}</span>
          <button
            onClick={() => setToastMsg(null)}
            className="ml-2 text-white/50 hover:text-white transition-colors"
            aria-label="Dismiss"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* TOP HEADER - LUXURY & PRISTINE */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 mb-7 pt-2">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#532735]/10 text-[#532735]">
              ORLINA BOUTIQUE
            </span>
            <span className="text-gray-300">•</span>
            <span className="text-[11px] font-semibold text-[#A56A78] uppercase tracking-wider">
              Collection Catalog
            </span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#48212E] font-serif">
            Products Management
          </h1>
          <p className="text-xs text-[#80606B] mt-1.5 max-w-xl leading-relaxed">
            Organize pieces, control active store visibility, monitor color variant inventory, and apply promotions.
          </p>
        </div>

        {/* Clean Action Navigation */}
        <div className="flex flex-wrap items-center gap-3">
          <AdminButton
            href="/admin/categories"
            size="sm"
            icon={<FolderOpen size={15} className="text-[#A56A78]" />}
          >
            Categories
          </AdminButton>

          <AdminButton
            href="/admin/products/new"
            variant="primary"
            size="sm"
            icon={<Plus size={16} />}
          >
            Add New Product
          </AdminButton>
        </div>
      </div>

      {/* REFINED STATS ROW - MINIMALIST & CLEAN */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
        {/* Total Pieces */}
        <button
          type="button"
          onClick={() => {
            setStatus('all');
            setStockFilter('all');
          }}
          className={`flex flex-col text-left p-4 rounded-xl border transition-all text-xs ${
            status === 'all' && stockFilter === 'all'
              ? 'bg-white border-[#532735] shadow-xs ring-1 ring-[#532735]'
              : 'bg-white border-[#E9D9DE]/80 hover:border-[#A56A78] hover:shadow-xs'
          }`}
        >
          <div className="flex items-center justify-between text-[#80606B] mb-2">
            <span className="font-semibold text-[11px] uppercase tracking-wide">Total Pieces</span>
            <Package size={15} className="text-[#A56A78]" />
          </div>
          <strong className="text-2xl font-bold text-[#532735]">
            {stats.total.toString().padStart(2, '0')}
          </strong>
          <span className="text-[10px] text-gray-500 mt-1">Full Collection</span>
        </button>

        {/* Live in Store */}
        <button
          type="button"
          onClick={() => {
            setStatus('active');
            setStockFilter('all');
          }}
          className={`flex flex-col text-left p-4 rounded-xl border transition-all text-xs ${
            status === 'active'
              ? 'bg-white border-emerald-600 shadow-xs ring-1 ring-emerald-600'
              : 'bg-white border-[#E9D9DE]/80 hover:border-emerald-500 hover:shadow-xs'
          }`}
        >
          <div className="flex items-center justify-between text-[#80606B] mb-2">
            <span className="font-semibold text-[11px] uppercase tracking-wide text-emerald-800">
              Live in Store
            </span>
            <Eye size={15} className="text-emerald-600" />
          </div>
          <strong className="text-2xl font-bold text-emerald-800">
            {stats.active.toString().padStart(2, '0')}
          </strong>
          <span className="text-[10px] text-emerald-700 mt-1">Available to Buy</span>
        </button>

        {/* Drafts */}
        <button
          type="button"
          onClick={() => {
            setStatus('draft');
            setStockFilter('all');
          }}
          className={`flex flex-col text-left p-4 rounded-xl border transition-all text-xs ${
            status === 'draft'
              ? 'bg-white border-amber-600 shadow-xs ring-1 ring-amber-600'
              : 'bg-white border-[#E9D9DE]/80 hover:border-amber-500 hover:shadow-xs'
          }`}
        >
          <div className="flex items-center justify-between text-[#80606B] mb-2">
            <span className="font-semibold text-[11px] uppercase tracking-wide text-amber-800">
              Drafts
            </span>
            <EyeOff size={15} className="text-amber-600" />
          </div>
          <strong className="text-2xl font-bold text-amber-800">
            {stats.draft.toString().padStart(2, '0')}
          </strong>
          <span className="text-[10px] text-amber-700 mt-1">Hidden from Store</span>
        </button>

        {/* On Offer */}
        <button
          type="button"
          onClick={() => {
            setStatus('offer');
            setStockFilter('all');
          }}
          className={`flex flex-col text-left p-4 rounded-xl border transition-all text-xs ${
            status === 'offer'
              ? 'bg-white border-rose-500 shadow-xs ring-1 ring-rose-500'
              : 'bg-white border-[#E9D9DE]/80 hover:border-rose-400 hover:shadow-xs'
          }`}
        >
          <div className="flex items-center justify-between text-[#80606B] mb-2">
            <span className="font-semibold text-[11px] uppercase tracking-wide text-rose-800">
              Promotions
            </span>
            <Tag size={15} className="text-rose-500" />
          </div>
          <strong className="text-2xl font-bold text-rose-800">
            {stats.offer.toString().padStart(2, '0')}
          </strong>
          <span className="text-[10px] text-rose-700 mt-1">Discount Active</span>
        </button>

        {/* Stock Alert */}
        <button
          type="button"
          onClick={() => {
            setStockFilter('low_stock');
          }}
          className={`flex flex-col text-left p-4 rounded-xl border transition-all text-xs ${
            stockFilter === 'low_stock'
              ? 'bg-white border-orange-500 shadow-xs ring-1 ring-orange-500'
              : 'bg-white border-[#E9D9DE]/80 hover:border-orange-400 hover:shadow-xs'
          }`}
        >
          <div className="flex items-center justify-between text-[#80606B] mb-2">
            <span className="font-semibold text-[11px] uppercase tracking-wide text-orange-800">
              Stock Alerts
            </span>
            <AlertTriangle size={15} className="text-orange-500" />
          </div>
          <strong className="text-2xl font-bold text-orange-800">
            {stats.lowOrZeroStock.toString().padStart(2, '0')}
          </strong>
          <span className="text-[10px] text-orange-700 mt-1">Low or Depleted (≤5)</span>
        </button>

        {/* Total Stock Units */}
        <div className="flex flex-col text-left p-4 rounded-xl border border-[#E9D9DE]/80 bg-[#FCF7F8] text-xs">
          <div className="flex items-center justify-between text-[#80606B] mb-2">
            <span className="font-semibold text-[11px] uppercase tracking-wide text-[#532735]">
              Units in Stock
            </span>
            <Layers size={15} className="text-[#532735]" />
          </div>
          <strong className="text-2xl font-bold text-[#532735]">
            {stats.totalStockUnits.toLocaleString()}
          </strong>
          <span className="text-[10px] text-[#80606B] mt-1">Total Handbags</span>
        </div>
      </div>

      {/* Catalog Cap Warning (if configured) */}
      {maxProducts !== null && stats.active >= maxProducts && (
        <div className="p-3.5 mb-6 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-3">
          <AlertTriangle size={16} className="text-amber-600 flex-shrink-0" />
          <span>
            Publishing limit reached ({maxProducts} products). To launch another piece, set an existing one to Draft or Archive it.
          </span>
        </div>
      )}

      {/* MAIN UNIFIED CATALOG CONTAINER */}
      <section className="bg-white rounded-2xl border border-[#E9D9DE] shadow-xs overflow-hidden">
        {/* ROW 1: SEARCH & STATUS TABS */}
        <div className="p-4 sm:p-5 border-b border-[#E9D9DE] flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white">
          {/* Pristine Search Bar */}
          <div className="relative w-full lg:w-96">
            <Search
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
              }}
              placeholder="Search title, Arabic name, slug, SKU, or color..."
              className="w-full pl-10 pr-9 py-2.5 text-xs bg-[#FCF7F8] border border-[#E9D9DE] rounded-xl text-[#532735] placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-[#A56A78] focus:ring-2 focus:ring-[#A56A78]/15 transition-all"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-[#532735] transition-colors"
                aria-label="Clear search query"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Clean Segmented Status Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0 scrollbar-none" role="tablist">
            {statusTabs.map((tab) => {
              const active = status === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setStatus(tab.key);
                  }}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                    active
                      ? 'bg-[#532735] text-white shadow-xs'
                      : 'bg-[#FCF7F8] text-[#69404D] hover:bg-[#F4E8EC] hover:text-[#532735]'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                      active ? 'bg-white/20 text-white' : 'bg-[#E9D9DE] text-[#532735]'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ROW 2: SECONDARY FILTERS, SORT & VIEW TOGGLE */}
        <div className="px-4 sm:px-5 py-3 border-b border-[#E9D9DE] bg-[#FCF7F8]/50 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Category Dropdown */}
            <div className="flex items-center gap-1.5">
              <span className="text-[#80606B] font-medium hidden sm:inline">Category:</span>
              <AdminSelect value={selectedCategory} onChange={setSelectedCategory} label="Filter by category" compact searchable options={[
                { value: 'all', label: 'All categories', detail: String(stats.total) },
                ...categories.map(cat => ({ value: cat.id, label: cat.nameEn, description: cat.nameAr, detail: String(products.filter(p => p.category?.id === cat.id || p.category?.nameEn === cat.nameEn).length) })),
              ]} />
            </div>

            {/* Stock Filter Dropdown */}
            <div className="flex items-center gap-1.5">
              <span className="text-[#80606B] font-medium hidden sm:inline">Stock:</span>
              <AdminSelect value={stockFilter} onChange={value => setStockFilter(value as StockFilter)} label="Filter by stock" compact options={[
                { value: 'all', label: 'All stock levels' },
                { value: 'in_stock', label: 'In stock', description: 'More than 5 units', icon: <Package size={15} /> },
                { value: 'low_stock', label: 'Low stock', description: '1–5 units', icon: <AlertTriangle size={15} /> },
                { value: 'out_of_stock', label: 'Out of stock', description: '0 units', icon: <CircleAlert size={15} /> },
                { value: 'pending_restock', label: 'Awaiting restock', description: 'Cancelled or returned pieces pending restock', icon: <RotateCcw size={15} /> },
              ]} />
            </div>

            {/* Reset Filters button */}
            {isFiltered && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-dashed border-[#A56A78] text-[#A56A78] hover:bg-[#F4E8EC] transition-colors font-semibold text-[11px]"
              >
                <RotateCcw size={12} />
                <span>Reset Filters</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 ml-auto">
            {/* Sort Dropdown */}
            <div className="flex items-center gap-1.5">
              <span className="text-[#80606B] font-medium hidden sm:inline">Sort:</span>
              <AdminSelect value={sortBy} onChange={value => setSortBy(value as SortOption)} label="Sort products" compact options={[
                { value: 'newest', label: 'Newest first' },
                { value: 'oldest', label: 'Oldest first' },
                { value: 'price_asc', label: 'Price: Low to high' },
                { value: 'price_desc', label: 'Price: High to low' },
                { value: 'stock_asc', label: 'Stock: Low to high' },
                { value: 'stock_desc', label: 'Stock: High to low' },
                { value: 'name_asc', label: 'Name: A to Z' },
              ]} />
            </div>

            {/* View Mode Toggle */}
            <div className="flex items-center bg-white border border-[#E9D9DE] rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`p-1.5 rounded-md transition-all ${
                  viewMode === 'table'
                    ? 'bg-[#532735] text-white shadow-xs'
                    : 'text-[#80606B] hover:text-[#532735]'
                }`}
                aria-label="Table view"
                title="Structured Table View"
              >
                <List size={15} />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded-md transition-all ${
                  viewMode === 'grid'
                    ? 'bg-[#532735] text-white shadow-xs'
                    : 'text-[#80606B] hover:text-[#532735]'
                }`}
                aria-label="Grid view"
                title="Boutique Cards View"
              >
                <LayoutGrid size={15} />
              </button>
            </div>
          </div>
        </div>

        {/* Selection / Bulk Error Bar */}
        {bulkError && !offerDialogOpen && (
          <div className="px-5 py-2.5 bg-rose-50 border-b border-rose-200 text-rose-800 text-xs flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CircleAlert size={14} className="text-rose-600 flex-shrink-0" />
              <span>{bulkError}</span>
            </div>
            <button
              onClick={() => setBulkError('')}
              className="text-rose-700 hover:text-rose-900"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* VIEW 1: PRISTINE LUXURY TABLE */}
        {viewMode === 'table' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E9D9DE] bg-[#FCF7F8] text-[#80606B] font-bold uppercase tracking-wider text-[10px]">
                  <th scope="col" className="py-3 px-4 w-12 text-center">
                    <input
                      type="checkbox"
                      aria-label="Select all visible products"
                      checked={allFilteredSelected}
                      onChange={toggleAllFiltered}
                      disabled={!filteredAndSortedProducts.length || bulkBusy}
                      className="w-4 h-4 rounded border-gray-300 text-[#532735] focus:ring-[#532735] cursor-pointer"
                    />
                  </th>
                  <th scope="col" className="py-3 px-4 min-w-[260px]">
                    Product Details
                  </th>
                  <th scope="col" className="py-3 px-4">
                    Category
                  </th>
                  <th scope="col" className="py-3 px-4">
                    Variants & Colors
                  </th>
                  <th scope="col" className="py-3 px-4">
                    Price (EGP)
                  </th>
                  <th scope="col" className="py-3 px-4">
                    Stock Status
                  </th>
                  <th scope="col" className="py-3 px-4 text-center">
                    Store Visibility
                  </th>
                  <th scope="col" className="py-3 px-4 text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2E8EC]">
                {pagedProducts.map((product) => {
                  const isSelected = selectedIds.includes(product.id);
                  const isLive = product.isPublished && !product.isArchived;
                  const image = product.images.find((item) => item.isMain)?.url || product.images[0]?.url;
                  const totalStock = product.colorVariants.reduce((sum, v) => sum + v.stock, 0);
                  const restockState = restockStates[product.id];
                  const pendingRestock = restockState?.complete
                    ? 0
                    : product.orderItems.reduce((sum, item) => sum + item.quantity, 0);
                  const isExpanded = expandedId === product.id;

                  // Discount percentage calculation
                  const hasDiscount = product.discountPrice !== null && product.discountPrice < product.basePrice;
                  const discountPct = hasDiscount
                    ? Math.round(((product.basePrice - product.discountPrice!) / product.basePrice) * 100)
                    : 0;

                  return (
                    <tr
                      key={product.id}
                      className={`group transition-colors ${
                        isSelected
                          ? 'bg-[#FBF3F6]'
                          : product.isArchived
                          ? 'bg-gray-50/70 opacity-75'
                          : 'hover:bg-[#FCF7F8]/80'
                      }`}
                    >
                      {/* Checkbox */}
                      <td className="py-4 px-4 text-center align-middle">
                        <input
                          type="checkbox"
                          aria-label={`Select ${product.nameEn}`}
                          checked={isSelected}
                          onChange={() => toggleSelection(product.id)}
                          disabled={bulkBusy}
                          className="w-4 h-4 rounded border-gray-300 text-[#532735] focus:ring-[#532735] cursor-pointer"
                        />
                      </td>

                      {/* Product identity */}
                      <td className="py-4 px-4 align-middle">
                        <div className="flex items-center gap-3.5">
                          <Link
                            href={`/admin/products/${product.id}/edit`}
                            className="relative flex-shrink-0 w-12 h-14 rounded-xl overflow-hidden border border-[#E9D9DE] bg-[#F2E8EC] group-hover:border-[#A56A78] transition-colors shadow-xs"
                          >
                            {image ? (
                              <Image
                                src={image}
                                alt={product.nameEn}
                                fill
                                sizes="56px"
                                className="object-cover group-hover:scale-105 transition-transform duration-300"
                                style={{ objectPosition: productImagePosition(image) }}
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-gray-400">
                                <Package size={20} />
                              </div>
                            )}
                          </Link>

                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 mb-1">
                              {product.isNewArrival && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                  <Sparkles size={10} />
                                  <span>NEW</span>
                                </span>
                              )}
                              {product.isBestSeller && (
                                <span className="px-2 py-0.5 rounded text-[10.5px] font-bold bg-[#532735]/10 text-[#532735] border border-[#532735]/20">
                                  BEST SELLER
                                </span>
                              )}
                              {hasDiscount && (
                                <span className="px-2 py-0.5 rounded text-[10.5px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                  -{discountPct}% OFF
                                </span>
                              )}
                            </div>

                            <Link
                              href={`/admin/products/${product.id}/edit`}
                              className="font-bold text-[#532735] hover:text-[#A56A78] transition-colors truncate block text-[13px]"
                            >
                              {product.nameEn}
                            </Link>

                            <span className="font-arabic text-[#80606B] text-[11px] block truncate mt-0.5" dir="rtl">
                              {product.nameAr}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Category */}
                      <td className="py-4 px-4 align-middle whitespace-nowrap">
                        <span className="inline-block px-2.5 py-1 rounded-lg bg-[#F4E8EC] text-[#532735] font-semibold text-[11px]">
                          {product.category?.nameEn || 'Uncategorized'}
                        </span>
                      </td>

                      {/* Variants & Swatches */}
                      <td className="py-4 px-4 align-middle">
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : product.id)}
                          className="flex items-center gap-2 hover:opacity-80 transition-opacity text-left"
                          title="Click to view variant details"
                        >
                          <div className="flex items-center -space-x-1.5">
                            {product.colorVariants.slice(0, 4).map((v) => (
                              <span
                                key={v.id}
                                title={`${v.colorNameEn} (${v.stock} in stock) - SKU: ${v.sku}`}
                                className="w-5 h-5 rounded-full border-2 border-white shadow-xs flex-shrink-0 cursor-pointer"
                                style={productColorSwatchStyle(v.colorNameEn || v.colorNameAr || '', v.colorHex)}
                              />
                            ))}
                          </div>
                          {product.colorVariants.length > 4 && (
                            <span className="text-[10px] text-[#80606B] font-bold">
                              +{product.colorVariants.length - 4}
                            </span>
                          )}
                          <span className="text-[11px] font-semibold text-gray-500 flex items-center gap-0.5">
                            <span>
                              {product.colorVariants.length}{' '}
                              {product.colorVariants.length === 1 ? 'color' : 'colors'}
                            </span>
                            {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                          </span>
                        </button>

                        {/* Inline Expandable Variant Matrix */}
                        {isExpanded && (
                          <div className="mt-3 p-3 bg-white rounded-xl border border-[#E9D9DE] shadow-xs text-xs space-y-1.5 max-w-sm">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#A56A78] block mb-1">
                              Variant Stock Breakdown:
                            </span>
                            {product.colorVariants.map((v) => (
                              <div
                                key={v.id}
                                className="flex items-center justify-between py-1 border-b border-gray-100 last:border-0"
                              >
                                <div className="flex items-center gap-2">
                                  <span
                                    className="w-3.5 h-3.5 rounded-full border border-gray-300 flex-shrink-0"
                                    style={productColorSwatchStyle(v.colorNameEn || v.colorNameAr || '', v.colorHex)}
                                  />
                                  <span className="font-semibold text-[#532735]">{v.colorNameEn}</span>
                                  <span className="text-[10px] text-gray-400 font-mono">({v.sku})</span>
                                </div>
                                <span
                                  className={`font-bold ${
                                    v.stock > 5
                                      ? 'text-emerald-700'
                                      : v.stock > 0
                                      ? 'text-amber-700'
                                      : 'text-rose-700'
                                  }`}
                                >
                                  {v.stock} pcs
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>

                      {/* Pricing */}
                      <td className="py-4 px-4 align-middle whitespace-nowrap">
                        <div className="flex flex-col">
                          <strong className="font-bold text-[#532735] text-[13px]">
                            {formatEgp(product.discountPrice ?? product.basePrice)}
                          </strong>
                          {hasDiscount && (
                            <del className="text-[11px] text-gray-400 font-medium">
                              {formatEgp(product.basePrice)}
                            </del>
                          )}
                        </div>
                      </td>

                      {/* Stock Status */}
                      <td className="py-4 px-4 align-middle whitespace-nowrap">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`w-2 h-2 rounded-full ${
                                totalStock > 5
                                  ? 'bg-emerald-500'
                                  : totalStock > 0
                                  ? 'bg-amber-500'
                                  : 'bg-rose-500'
                              }`}
                            />
                            <strong
                              className={`font-bold ${
                                totalStock > 5
                                  ? 'text-emerald-800'
                                  : totalStock > 0
                                  ? 'text-amber-800'
                                  : 'text-rose-800'
                              }`}
                            >
                              {totalStock} {totalStock === 1 ? 'unit' : 'units'}
                            </strong>
                          </div>

                          {pendingRestock > 0 && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700">
                              <RotateCcw size={10} />
                              <span>{pendingRestock} to restock</span>
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Status / Live Switch */}
                      <td className="py-4 px-4 align-middle text-center whitespace-nowrap">
                        <div className="flex flex-col items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              product.isArchived
                                ? 'bg-gray-100 text-gray-600'
                                : isLive
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-gray-100 text-gray-600'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                product.isArchived
                                  ? 'bg-gray-400'
                                  : isLive
                                  ? 'bg-emerald-500'
                                  : 'bg-gray-400'
                              }`}
                            />
                            {product.isArchived ? 'Archived' : isLive ? 'Live' : 'Draft'}
                          </span>

                          {!product.isArchived && (
                            <button
                              type="button"
                              role="switch"
                              aria-checked={isLive}
                              disabled={bulkBusy}
                              onClick={() => void toggleSingleStatus(product)}
                              className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                                isLive ? 'bg-emerald-600' : 'bg-gray-300'
                              }`}
                              title={isLive ? 'Click to unpublish (draft)' : 'Click to publish (live)'}
                            >
                              <span
                                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                                  isLive ? 'translate-x-4' : 'translate-x-0'
                                }`}
                              />
                            </button>
                          )}
                        </div>
                      </td>

                      {/* Actions */}
                      <td className="py-4 px-4 align-middle text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <Link
                            href={`/admin/products/${product.id}/edit`}
                            className="p-2 text-gray-600 hover:text-[#532735] hover:bg-[#F4E8EC] rounded-xl transition-colors"
                            title="Edit Product"
                          >
                            <Pencil size={15} />
                          </Link>

                          {isLive && (
                            <Link
                              href={`/product/${product.slug}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-2 text-gray-600 hover:text-[#532735] hover:bg-[#F4E8EC] rounded-xl transition-colors"
                              title="View in Boutique"
                            >
                              <ExternalLink size={15} />
                            </Link>
                          )}

                          {pendingRestock > 0 && (
                            <button
                              type="button"
                              onClick={() => void restockProduct(product)}
                              disabled={restockState?.loading}
                              className="p-2 text-amber-600 hover:text-amber-800 hover:bg-amber-50 rounded-xl transition-colors"
                              title="Restock Cancelled Units"
                            >
                              <RotateCcw size={15} className={restockState?.loading ? 'animate-spin' : ''} />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setProductToDelete(product);
                              setDeleteDialogOpen(true);
                            }}
                            className="p-2 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors"
                            title="Delete or Archive Product"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* VIEW 2: EDITORIAL CARDS GRID VIEW */}
        {viewMode === 'grid' && (
          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
            {pagedProducts.map((product) => {
              const isSelected = selectedIds.includes(product.id);
              const isLive = product.isPublished && !product.isArchived;
              const image = product.images.find((item) => item.isMain)?.url || product.images[0]?.url;
              const totalStock = product.colorVariants.reduce((sum, v) => sum + v.stock, 0);
              const hasDiscount = product.discountPrice !== null && product.discountPrice < product.basePrice;
              const discountPct = hasDiscount
                ? Math.round(((product.basePrice - product.discountPrice!) / product.basePrice) * 100)
                : 0;

              return (
                <div
                  key={product.id}
                  className={`group relative rounded-2xl border bg-white overflow-hidden transition-all flex flex-col ${
                    isSelected
                      ? 'border-[#532735] shadow-md ring-2 ring-[#532735]/20'
                      : 'border-[#E9D9DE] hover:border-[#A56A78] hover:shadow-lg'
                  }`}
                >
                  {/* Photo Frame */}
                  <div className="relative aspect-[4/3] bg-[#F2E8EC] overflow-hidden">
                    {image ? (
                      <Image
                        src={image}
                        alt={product.nameEn}
                        fill
                        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                        className="object-cover group-hover:scale-105 transition-transform duration-500"
                        style={{ objectPosition: productImagePosition(image) }}
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-gray-400">
                        <Package size={28} />
                      </div>
                    )}

                    {/* Top Floating Badge Bar */}
                    <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between pointer-events-none">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold shadow-xs ${
                            isLive
                              ? 'bg-emerald-600 text-white'
                              : product.isArchived
                              ? 'bg-gray-700 text-white'
                              : 'bg-amber-600 text-white'
                          }`}
                        >
                          {product.isArchived ? 'Archived' : isLive ? 'Live' : 'Draft'}
                        </span>

                        {hasDiscount && (
                          <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-rose-600 text-white shadow-xs">
                            -{discountPct}%
                          </span>
                        )}
                      </div>

                      {/* Select Checkbox on Card */}
                      <div className="pointer-events-auto">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelection(product.id)}
                          aria-label={`Select ${product.nameEn}`}
                          className="w-4 h-4 rounded border-gray-300 text-[#532735] focus:ring-[#532735] shadow-xs cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Card Content Body */}
                  <div className="p-4 flex-1 flex flex-col">
                    <div className="flex items-center justify-between text-[10px] text-[#A56A78] uppercase font-bold mb-1">
                      <span>{product.category?.nameEn || 'Uncategorized'}</span>
                      <span
                        className={`font-bold ${
                          totalStock > 5
                            ? 'text-emerald-700'
                            : totalStock > 0
                            ? 'text-amber-700'
                            : 'text-rose-700'
                        }`}
                      >
                        {totalStock} in stock
                      </span>
                    </div>

                    <h2 className="font-bold text-sm text-[#532735] group-hover:text-[#A56A78] transition-colors truncate">
                      {product.nameEn}
                    </h2>

                    <p className="font-arabic text-xs text-[#80606B] truncate mt-0.5" dir="rtl">
                      {product.nameAr}
                    </p>

                    {/* Color Swatches */}
                    <div className="flex items-center gap-1 mt-3">
                      {product.colorVariants.slice(0, 5).map((v) => (
                        <span
                          key={v.id}
                          title={`${v.colorNameEn} (${v.stock})`}
                          className="w-3.5 h-3.5 rounded-full border border-gray-300 shadow-xs cursor-help"
                          style={productColorSwatchStyle(v.colorNameEn || v.colorNameAr || '', v.colorHex)}
                        />
                      ))}
                      {product.colorVariants.length > 5 && (
                        <span className="text-[10px] text-gray-500 font-bold">
                          +{product.colorVariants.length - 5}
                        </span>
                      )}
                    </div>

                    {/* Price and Action Footer */}
                    <div className="mt-auto pt-3 border-t border-[#F2E8EC] flex items-center justify-between">
                      <div>
                        <strong className="text-xs font-bold text-[#532735]">
                          {formatEgp(product.discountPrice ?? product.basePrice)}
                        </strong>
                        {hasDiscount && (
                          <del className="block text-[10px] text-gray-400 font-medium">
                            {formatEgp(product.basePrice)}
                          </del>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <Link
                          href={`/admin/products/${product.id}/edit`}
                          className="p-1.5 text-gray-600 hover:text-[#532735] hover:bg-[#F4E8EC] rounded-lg transition-colors"
                          title="Edit"
                        >
                          <Pencil size={14} />
                        </Link>
                        {isLive && (
                          <Link
                            href={`/product/${product.slug}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 text-gray-600 hover:text-[#532735] hover:bg-[#F4E8EC] rounded-lg transition-colors"
                            title="View store page"
                          >
                            <ExternalLink size={14} />
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setProductToDelete(product);
                            setDeleteDialogOpen(true);
                          }}
                          className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                          title="Delete / Archive"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Empty State */}
        {filteredAndSortedProducts.length === 0 && (
          <div className="py-16 px-6 text-center text-xs">
            <div className="w-12 h-12 rounded-full bg-[#F4E8EC] text-[#532735] flex items-center justify-center mx-auto mb-3">
              <Package size={24} />
            </div>
            <h2 className="font-serif text-2xl font-bold text-[#532735] mb-1">
              No products found
            </h2>
            <p className="text-[#80606B] max-w-sm mx-auto mb-4">
              {query || isFiltered
                ? 'Try adjusting your search query, category selection, or stock level filters.'
                : 'Your collection is ready. Begin by adding your boutique’s first handbag piece.'}
            </p>
            {isFiltered ? (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#532735] text-white font-semibold hover:bg-[#48212E] transition-colors"
              >
                <RotateCcw size={14} />
                <span>Clear All Filters</span>
              </button>
            ) : (
              <Link
                href="/admin/products/new"
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#532735] text-white font-semibold hover:bg-[#48212E] transition-colors"
              >
                <Plus size={15} />
                <span>Add First Product</span>
              </Link>
            )}
          </div>
        )}

        {/* Catalog result count */}
        {filteredAndSortedProducts.length > 0 && (
          <div className="p-4 border-t border-[#E9D9DE] bg-[#FCF7F8]/40 text-xs text-[#80606B]">
            Showing all <strong className="text-[#532735]">{filteredAndSortedProducts.length}</strong> pieces
          </div>
        )}
      </section>

      {/* FLOATING BULK ACTIONS BAR (Slides up when items are selected) */}
      {selectedIds.length > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-[#532735] text-white px-5 py-3.5 rounded-2xl shadow-2xl border border-white/10 flex flex-wrap items-center gap-3 animate-fade-in max-w-[95vw]">
          <div className="flex items-center gap-2 border-r border-white/20 pr-3">
            <span className="w-6 h-6 rounded-full bg-white/20 flex items-center justify-center text-xs font-bold">
              {selectedIds.length}
            </span>
            <span className="text-xs font-semibold whitespace-nowrap">
              {selectedIds.length === 1 ? 'Product selected' : 'Products selected'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void updateProductsBulk('set-active', { isPublished: true })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
            >
              <Eye size={13} />
              <span>Publish</span>
            </button>

            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void updateProductsBulk('set-active', { isPublished: false })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition-colors disabled:opacity-50"
            >
              <EyeOff size={13} />
              <span>Draft</span>
            </button>

            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => {
                setBulkError('');
                setOfferDialogOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#A56A78] hover:bg-[#8A5264] text-white text-xs font-semibold transition-colors disabled:opacity-50"
            >
              <Tag size={13} />
              <span>Apply Discount %</span>
            </button>

            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void updateProductsBulk('clear-offer')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition-colors disabled:opacity-50"
            >
              <span>Clear Offer</span>
            </button>
          </div>

          <button
            type="button"
            disabled={bulkBusy}
            onClick={() => setSelectedIds([])}
            className="ml-auto text-white/60 hover:text-white text-xs font-semibold transition-colors"
          >
            Clear selection
          </button>
        </div>
      )}

      {/* MODAL 1: PERCENTAGE OFFER DIALOG */}
      {offerDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <form
            onSubmit={submitOffer}
            role="dialog"
            aria-modal="true"
            className="relative w-full max-w-md bg-white rounded-2xl p-6 sm:p-7 shadow-2xl border border-[#E9D9DE]"
          >
            <button
              type="button"
              onClick={() => setOfferDialogOpen(false)}
              className="absolute top-4 right-4 text-gray-400 hover:text-[#532735] p-1 rounded-full hover:bg-gray-100 transition-colors"
              aria-label="Close dialog"
            >
              <X size={18} />
            </button>

            <span className="text-[10px] font-bold tracking-widest text-[#A56A78] uppercase block mb-1">
              PROMOTIONS & DISCOUNTS
            </span>
            <h2 className="font-serif text-2xl font-bold text-[#532735] mb-2">
              Apply Seasonal Discount
            </h2>
            <p className="text-xs text-[#80606B] leading-relaxed mb-5">
              Set a percentage discount for {selectedIds.length}{' '}
              {selectedIds.length === 1 ? 'selected piece' : 'selected pieces'}. Prices will automatically update across boutique and product pages.
            </p>

            {/* Quick Presets */}
            <div className="mb-4">
              <label className="block text-[11px] font-bold text-[#532735] uppercase tracking-wider mb-2">
                Quick Presets:
              </label>
              <div className="grid grid-cols-6 gap-1.5">
                {OFFER_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setOfferPercent(preset.toString())}
                    className={`py-1.5 rounded-xl text-xs font-bold transition-all ${
                      offerPercent === preset.toString()
                        ? 'bg-[#532735] text-white shadow-xs'
                        : 'bg-[#FCF7F8] border border-[#E9D9DE] text-[#532735] hover:bg-[#F4E8EC]'
                    }`}
                  >
                    {preset}%
                  </button>
                ))}
              </div>
            </div>

            {/* Custom Input */}
            <div className="mb-5">
              <label htmlFor="custom-discount-input" className="block text-xs font-bold text-[#532735] mb-1.5">
                Discount percentage (% off)
              </label>
              <div className="relative">
                <input
                  id="custom-discount-input"
                  type="number"
                  min="1"
                  max="99"
                  step="1"
                  required
                  value={offerPercent}
                  onChange={(e) => setOfferPercent(e.target.value)}
                  className="w-full pl-3 pr-14 py-2.5 bg-white border border-[#E9D9DE] rounded-xl text-lg font-bold text-[#532735] focus:outline-none focus:border-[#A56A78]"
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">
                  % OFF
                </span>
              </div>
            </div>

            {/* Sample calculation helper */}
            {Number(offerPercent) > 0 && Number(offerPercent) < 100 && (
              <div className="p-3 mb-5 rounded-xl bg-[#FCF7F8] border border-[#E9D9DE] text-xs text-[#80606B]">
                <span className="font-bold text-[#532735]">Example Calculation:</span>
                <div className="flex items-center justify-between mt-1 text-[11px]">
                  <span>2,000 EGP bag</span>
                  <span className="text-emerald-700 font-bold">
                    → {formatEgp(2000 * (1 - Number(offerPercent) / 100))} (save{' '}
                    {formatEgp(2000 * (Number(offerPercent) / 100))})
                  </span>
                </div>
              </div>
            )}

            {bulkError && (
              <p className="text-xs text-rose-600 mb-4 flex items-center gap-1.5">
                <CircleAlert size={14} />
                <span>{bulkError}</span>
              </p>
            )}

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setOfferDialogOpen(false)}
                disabled={bulkBusy}
                className="px-4 py-2.5 rounded-xl border border-[#E9D9DE] text-[#532735] text-xs font-semibold hover:bg-gray-50 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={bulkBusy}
                className="px-5 py-2.5 rounded-xl bg-[#532735] text-white text-xs font-semibold hover:bg-[#48212E] transition-all disabled:opacity-50 flex items-center gap-1.5"
              >
                <Tag size={14} />
                <span>{bulkBusy ? 'Applying…' : `Apply ${offerPercent}% Discount`}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 2: DELETE / ARCHIVE CONFIRMATION DIALOG */}
      {deleteDialogOpen && productToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div
            role="alertdialog"
            aria-modal="true"
            className="relative w-full max-w-md bg-white rounded-2xl p-6 sm:p-7 shadow-2xl border border-rose-100"
          >
            <div className="w-11 h-11 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mb-4">
              <Trash2 size={22} />
            </div>

            <h2 className="font-serif text-2xl font-bold text-[#532735] mb-2">
              Remove Product?
            </h2>

            <p className="text-xs text-[#80606B] leading-relaxed mb-4">
              Are you sure you want to remove{' '}
              <strong className="text-[#532735]">&ldquo;{productToDelete.nameEn}&rdquo;</strong>?
            </p>

            {productToDelete._count && productToDelete._count.orderItems > 0 ? (
              <div className="p-3.5 mb-5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                <span className="font-bold block mb-0.5">Order Protection Active:</span>
                This piece has historical customer orders. It will be <strong>safely archived</strong> and hidden from the boutique to preserve order invoices and financial records.
              </div>
            ) : (
              <div className="p-3.5 mb-5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs">
                This piece has zero past orders and will be permanently deleted from the collection.
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setDeleteDialogOpen(false);
                  setProductToDelete(null);
                }}
                disabled={deleteBusy}
                className="px-4 py-2.5 rounded-xl border border-[#E9D9DE] text-[#532735] text-xs font-semibold hover:bg-gray-50 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteProduct}
                disabled={deleteBusy}
                className="px-5 py-2.5 rounded-xl bg-rose-700 text-white text-xs font-semibold hover:bg-rose-800 transition-colors disabled:opacity-50 flex items-center gap-1.5"
              >
                <Trash2 size={14} />
                <span>{deleteBusy ? 'Processing…' : 'Confirm Removal'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
