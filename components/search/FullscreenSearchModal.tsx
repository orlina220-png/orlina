'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from '@/components/ui/IntentLink';
import Image from 'next/image';
import { useLocale } from '@/lib/locale-context';
import { formatEgp } from '@/lib/money';
import { Search, X, ArrowUpLeft, ArrowUpRight, ArrowRight, Loader2 } from 'lucide-react';
import { trackSearch } from '@/lib/analytics/meta-events';

export interface SearchProductVariant {
  id?: string;
  sku?: string;
  colorHex?: string;
  colorNameEn: string;
  colorNameAr?: string;
  isAvailable?: boolean;
  stock?: number;
}

export interface SearchProduct {
  id: string;
  slug: string;
  nameEn: string;
  nameAr: string;
  descriptionEn?: string | null;
  descriptionAr?: string | null;
  price: number;
  salePrice?: number | null;
  images?: { url: string; isPrimary?: boolean }[];
  colorVariants?: SearchProductVariant[];
}

interface SearchResponse {
  products: SearchProduct[];
  nextCursor: string | null;
}

function isSearchResponse(value: unknown): value is SearchResponse {
  if (typeof value !== 'object' || value === null) return false;
  const response = value as Record<string, unknown>;
  return (
    Array.isArray(response.products) &&
    (response.nextCursor === null || typeof response.nextCursor === 'string')
  );
}

interface FullscreenSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const DEFAULT_HISTORY_EN = [
  'how to get famous on Dribbble',
  'get clients easily',
  'google',
  'how to cook pasta',
];

const DEFAULT_HISTORY_STORE_EN = [
  'Classic Tote',
  'Shoulder Bag',
  'Black Leather Bag',
  'Crossbody Mini',
];

const DEFAULT_HISTORY_STORE_AR = [
  'حقيبة توت كلاسيك',
  'شنطة كتف جلد أسود',
  'حقيبة كروس ميني',
  'كولكشن أورلينا',
];

const SEARCH_DEBOUNCE_MS = 400;
const MIN_SEARCH_LENGTH = 2;

export function FullscreenSearchModal({ isOpen, onClose }: FullscreenSearchModalProps) {
  const { t, isRtl } = useLocale();
  const [query, setQuery] = useState('');
  const [products, setProducts] = useState<SearchProduct[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadStatus, setLoadStatus] = useState<'idle' | 'loading' | 'loaded' | 'error'>('idle');
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);

  const [history, setHistory] = useState<string[]>([]);

  const inputRef = useRef<HTMLInputElement>(null);
  const activeSearchController = useRef<AbortController | null>(null);
  const loadMoreLock = useRef(false);
  // Meta Search fires once per distinct settled query (the debounce already skips keystrokes).
  const lastTrackedSearch = useRef('');

  // Load search history from localStorage
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const stored = localStorage.getItem('orlina_search_history_v1');
        if (stored) {
          const parsed: unknown = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.every((item) => typeof item === 'string')) {
            setHistory(parsed);
            return;
          }
        }
      } catch {}
      setHistory(isRtl ? DEFAULT_HISTORY_STORE_AR : DEFAULT_HISTORY_STORE_EN);
    });
    return () => { active = false; };
  }, [isRtl]);

  const saveToHistory = (term: string) => {
    const cleaned = term.trim();
    if (!cleaned || cleaned.length < 2) return;
    setHistory((prev) => {
      const filtered = prev.filter((item) => item.toLowerCase() !== cleaned.toLowerCase());
      const next = [cleaned, ...filtered].slice(0, 8);
      try {
        localStorage.setItem('orlina_search_history_v1', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const removeHistoryItem = (termToRemove: string) => {
    setHistory((prev) => {
      const next = prev.filter((term) => term !== termToRemove);
      try {
        localStorage.setItem('orlina_search_history_v1', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const clearHistory = () => {
    setHistory([]);
    try {
      localStorage.removeItem('orlina_search_history_v1');
    } catch {}
  };

  if (prevIsOpen !== isOpen) {
    setPrevIsOpen(isOpen);
    setLoadStatus('idle');
    setNextCursor(null);
    setIsLoadingMore(false);
    setLoadMoreError(false);
    if (!isOpen) {
      setQuery('');
    } else {
      setProducts([]);
    }
  }

  useEffect(() => {
    if (!isOpen) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 100);
    document.body.style.overflow = 'hidden';
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [isOpen]);

  useEffect(() => {
    const trimmedQuery = query.trim();
    if (!isOpen || trimmedQuery.length < MIN_SEARCH_LENGTH) return;
    const controller = new AbortController();
    activeSearchController.current = controller;
    const timeoutId = window.setTimeout(() => {
      if (controller.signal.aborted) return;
      setLoadStatus('loading');
      void fetch(`/api/search?q=${encodeURIComponent(trimmedQuery)}`, {
        cache: 'no-store',
        signal: controller.signal,
      })
        .then(async (response) => {
          if (!response.ok) throw new Error('Search is temporarily unavailable.');
          const data: unknown = await response.json();
          if (!isSearchResponse(data)) throw new Error('Search returned an invalid response.');
          if (!controller.signal.aborted) {
            setProducts(data.products);
            setNextCursor(data.nextCursor);
            setLoadStatus('loaded');
            // Save successful queries to history
            saveToHistory(trimmedQuery);
            const searchKey = trimmedQuery.toLowerCase();
            if (lastTrackedSearch.current !== searchKey) {
              lastTrackedSearch.current = searchKey;
              trackSearch(trimmedQuery, data.products.map((product) => product.id));
            }
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) setLoadStatus('error');
        });
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timeoutId);
      activeSearchController.current?.abort();
      activeSearchController.current = null;
      loadMoreLock.current = false;
    };
  }, [isOpen, query]);

  function handleSearchChange(value: string) {
    activeSearchController.current?.abort();
    activeSearchController.current = null;
    loadMoreLock.current = false;
    setQuery(value);
    setProducts([]);
    setNextCursor(null);
    setIsLoadingMore(false);
    setLoadMoreError(false);
    setLoadStatus('idle');
  }

  function handleSelectHistoryItem(term: string) {
    setQuery(term);
    handleSearchChange(term);
    inputRef.current?.focus();
  }

  async function loadMore() {
    const trimmedQuery = query.trim();
    if (!isOpen || !trimmedQuery || !nextCursor || loadMoreLock.current) return;

    loadMoreLock.current = true;
    const controller = new AbortController();
    activeSearchController.current?.abort();
    activeSearchController.current = controller;
    setIsLoadingMore(true);
    setLoadMoreError(false);

    try {
      const params = new URLSearchParams({ q: trimmedQuery, cursor: nextCursor });
      const response = await fetch(`/api/search?${params.toString()}`, {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response.ok) throw new Error('Search is temporarily unavailable.');
      const data: unknown = await response.json();
      if (!isSearchResponse(data)) throw new Error('Search returned an invalid response.');
      if (!controller.signal.aborted) {
        setProducts((current) => {
          const existingIds = new Set(current.map((product) => product.id));
          return [...current, ...data.products.filter((product) => !existingIds.has(product.id))];
        });
        setNextCursor(data.nextCursor);
      }
    } catch {
      if (!controller.signal.aborted) setLoadMoreError(true);
    } finally {
      if (activeSearchController.current === controller) {
        activeSearchController.current = null;
        loadMoreLock.current = false;
        setIsLoadingMore(false);
      }
    }
  }

  // Handle Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const trimmed = query.trim();
  const results = products;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isRtl ? 'البحث في التشكيلة' : 'Search the collection'}
      className="fixed inset-0 z-50 bg-white flex flex-col p-4 sm:p-8 md:p-12 animate-search-modal overflow-y-auto"
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      <div className="max-w-2xl w-full mx-auto flex-1 flex flex-col">
        {/* Top Header Row with Pill Input Bar (Matching Reference Image) */}
        <div className="pt-2 sm:pt-4 pb-4">
          <div className="flex items-center gap-3">
            {/* Pill Search Input */}
            <div className="flex-1 h-[52px] bg-[#F1F3F7] rounded-full px-4 flex items-center transition-all border border-transparent focus-within:border-[#A56A78]/30 focus-within:bg-white focus-within:shadow-[0_2px_12px_rgba(83,39,53,0.08)]">
              <Search className="w-5 h-5 text-gray-400 shrink-0 mr-3 rtl:mr-0 rtl:ml-3" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => handleSearchChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveToHistory(query);
                }}
                placeholder={isRtl ? 'ابحث...' : 'Search...'}
                className="w-full bg-transparent text-sm sm:text-base text-gray-900 placeholder:text-gray-400 outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => handleSearchChange('')}
                  className="p-1 rounded-full text-gray-400 hover:text-gray-700 transition-colors"
                  aria-label="Clear search"
                >
                  <X size={16} />
                </button>
              )}
            </div>

            {/* Cancel Button */}
            <button
              type="button"
              onClick={onClose}
              className="px-2 py-2 text-sm font-semibold text-gray-500 hover:text-black transition-colors shrink-0"
            >
              {isRtl ? 'إلغاء' : 'Cancel'}
            </button>
          </div>
        </div>

        {/* Search Content */}
        <div className="flex-1 pt-2">
          {trimmed && trimmed.length < MIN_SEARCH_LENGTH && (
            <p className="py-8 text-center text-sm text-gray-400">
              {isRtl ? 'أدخلي حرفين على الأقل لبدء البحث.' : 'Type at least 2 characters to search.'}
            </p>
          )}

          {/* Loading status */}
          {loadStatus === 'loading' && (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-gray-400">
              <Loader2 size={18} className="animate-spin text-[#A56A78]" />
              <span>{isRtl ? 'جارٍ البحث...' : 'Searching...'}</span>
            </div>
          )}

          {/* Error status */}
          {loadStatus === 'error' && (
            <p className="py-8 text-center text-sm text-rose-700" role="alert">
              {isRtl ? 'تعذّر تحميل البحث. حاولي مرة أخرى.' : 'Search could not be loaded. Please try again.'}
            </p>
          )}

          {/* Search History Section (When input is empty - Exactly matching screenshot) */}
          {!trimmed && (
            <div className="pt-2">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-bold text-base sm:text-lg text-[#1E1215] tracking-tight">
                  {isRtl ? 'سجل البحث' : 'Search History'}
                </h3>
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={clearHistory}
                    className="text-xs text-gray-400 hover:text-[#532735] transition-colors"
                  >
                    {isRtl ? 'مسح الكل' : 'Clear all'}
                  </button>
                )}
              </div>

              {/* History Items with Diagonal Arrow */}
              <div className="divide-y divide-gray-100">
                {history.map((term, index) => (
                  <div
                    key={term + index}
                    onClick={() => handleSelectHistoryItem(term)}
                    className="group flex items-center justify-between py-3.5 px-1 hover:bg-gray-50/80 rounded-lg cursor-pointer transition-colors"
                  >
                    <span className="text-sm sm:text-base text-gray-600 group-hover:text-[#1E1215] font-medium transition-colors">
                      {term}
                    </span>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeHistoryItem(term);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1 text-gray-400 hover:text-gray-700 transition-opacity"
                        aria-label="Remove term"
                      >
                        <X size={14} />
                      </button>
                      {/* Diagonal arrow pointing towards input (matching screenshot) */}
                      {isRtl ? (
                        <ArrowUpRight
                          size={18}
                          className="text-gray-400 group-hover:text-[#1E1215] transition-colors"
                        />
                      ) : (
                        <ArrowUpLeft
                          size={18}
                          className="text-gray-400 group-hover:text-[#1E1215] transition-colors"
                        />
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Suggested Collection Categories */}
              <div className="mt-8 pt-6 border-t border-gray-100">
                <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-3">
                  {isRtl ? 'تشكيلات مقترحة' : 'Featured Collections'}
                </h4>
                <div className="flex flex-wrap gap-2">
                  {[
                    { nameEn: 'Tote Bags', nameAr: 'حقائب التوت', slug: 'tote-bags' },
                    { nameEn: 'Shoulder Bags', nameAr: 'حقائب الكتف', slug: 'shoulder-bags' },
                    { nameEn: 'Crossbody Bags', nameAr: 'حقائب كروس', slug: 'crossbody-bags' },
                    { nameEn: 'New Arrivals', nameAr: 'وصل حديثاً', slug: 'new' },
                  ].map((cat) => (
                    <Link
                      key={cat.slug}
                      href={cat.slug === 'new' ? '/shop?filter=new' : `/shop?category=${cat.slug}`}
                      onClick={onClose}
                      className="px-3.5 py-1.5 rounded-full bg-gray-100 hover:bg-[#532735] hover:text-white text-gray-700 text-xs font-semibold transition-all"
                    >
                      {isRtl ? cat.nameAr : cat.nameEn}
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Results List (When user is typing) */}
          {trimmed && loadStatus === 'loaded' && results.length > 0 && (
            <div className="pt-2">
              <div className="text-xs uppercase font-semibold text-gray-400 mb-4 tracking-wider">
                {results.length}
                {nextCursor ? '+' : ''} {isRtl ? 'نتيجة مطابقة' : 'matching products found'}
              </div>

              <div className="divide-y divide-gray-100">
                {results.map((product) => {
                  const img = product.images?.[0]?.url || '/brand/campaign-crafted-detail.jpeg';
                  return (
                    <Link
                      key={product.id}
                      href={`/product/${product.slug}`}
                      onClick={() => {
                        saveToHistory(product.nameEn);
                        onClose();
                      }}
                      className="flex items-center gap-4 py-3.5 px-2 hover:bg-gray-50/80 rounded-xl transition-all group"
                    >
                      <div className="relative w-16 h-20 rounded-lg overflow-hidden bg-gray-100 shrink-0 border border-gray-200">
                        <Image
                          src={img}
                          alt={isRtl ? product.nameAr : product.nameEn}
                          fill
                          sizes="64px"
                          className="object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>

                      <div className="flex-1 min-w-0">
                        <h4 className="font-bold text-sm sm:text-base text-[#1E1215] group-hover:text-[#532735] transition-colors truncate">
                          {isRtl ? product.nameAr : product.nameEn}
                        </h4>
                        <p className="text-xs text-gray-500 line-clamp-1 mt-0.5">
                          {isRtl ? product.descriptionAr : product.descriptionEn}
                        </p>
                        <div className="mt-1 font-bold text-xs text-[#532735]">
                          {formatEgp(product.price, isRtl ? 'ar' : 'en')}
                        </div>
                      </div>

                      <div className="text-gray-400 group-hover:text-[#532735] group-hover:translate-x-1 rtl:group-hover:-translate-x-1 transition-all">
                        <ArrowRight size={18} className="rtl:rotate-180" />
                      </div>
                    </Link>
                  );
                })}
              </div>

              {loadMoreError && (
                <p className="py-4 text-center text-sm text-rose-700" role="alert">
                  {isRtl ? 'تعذّر تحميل المزيد من النتائج.' : 'Could not load more results.'}
                </p>
              )}

              {nextCursor && (
                <div className="mt-6 text-center">
                  <button
                    type="button"
                    onClick={() => void loadMore()}
                    disabled={isLoadingMore}
                    className="px-6 py-2.5 rounded-full border border-gray-300 text-gray-700 text-xs font-semibold hover:border-black hover:text-black disabled:opacity-60 transition-all"
                  >
                    {isLoadingMore
                      ? isRtl
                        ? 'جارٍ التحميل...'
                        : 'Loading more...'
                      : isRtl
                      ? 'عرض المزيد'
                      : 'Load more'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Empty Results State */}
          {trimmed && loadStatus === 'loaded' && results.length === 0 && (
            <div className="text-center py-16 text-gray-500">
              <p className="font-bold text-base text-[#1E1215]">
                {isRtl ? 'لم نتمكن من العثور على حقائب مطابقة' : 'No matching handbags found'}
              </p>
              <p className="text-xs text-gray-500 mt-1.5">
                {isRtl
                  ? 'جربي البحث بكلمات أخرى أو تصفحي التشكيلة كاملة'
                  : 'Try searching with another keyword or explore our full collection'}
              </p>
              <Link
                href="/shop"
                onClick={onClose}
                className="inline-block mt-5 px-6 py-2.5 rounded-full bg-[#1E1215] text-white text-xs font-semibold hover:bg-[#532735] active:scale-95 transition-all"
              >
                {t.home.viewAll}
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
