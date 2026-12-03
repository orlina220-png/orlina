'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Save, CheckCircle2 } from 'lucide-react';
import { useConfirm } from '@/components/ui/LuxuryConfirmModal';
import { productColorSwatchStyle } from '@/lib/product-colors';

interface VariantItem {
  id: string;
  colorNameEn: string;
  colorNameAr: string;
  colorHex: string;
  sku: string;
  stock: number;
  product: {
    id: string;
    nameEn: string;
    nameAr: string;
    isPublished: boolean;
  };
}

interface ProductColorVariantPayload {
  id: string;
  colorNameEn: string;
  colorNameAr: string;
  colorHex: string;
  stock: number;
}

export function InventoryClient({ variants: initialVariants }: { variants: VariantItem[] }) {
  const router = useRouter();
  const { alert } = useConfirm();
  const [variants, setVariants] = useState<VariantItem[]>(initialVariants);
  const [isSaving, setIsSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState(false);

  const handleStockChange = (id: string, newStock: number) => {
    setVariants((prev) =>
      prev.map((v) => (v.id === id ? { ...v, stock: Math.max(0, newStock) } : v))
    );
  };

  const handleSaveStock = async () => {
    setIsSaving(true);
    setSuccessMsg(false);

    try {
      // Group by productId
      const productMap = new Map<string, ProductColorVariantPayload[]>();
      for (const v of variants) {
        if (!productMap.has(v.product.id)) {
          productMap.set(v.product.id, []);
        }
        productMap.get(v.product.id)!.push({
          id: v.id,
          colorNameEn: v.colorNameEn,
          colorNameAr: v.colorNameAr,
          colorHex: v.colorHex,
          stock: v.stock,
        });
      }

      for (const [productId, colorVars] of productMap.entries()) {
        await fetch(`/api/admin/products/${productId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ colorVariants: colorVars }),
        });
      }

      setSuccessMsg(true);
      router.refresh();
      setTimeout(() => setSuccessMsg(false), 3000);
    } catch (err: unknown) {
      await alert({
        title: 'Inventory Error',
        message: err instanceof Error ? err.message : 'Error updating inventory',
        type: 'danger',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto font-sans pb-16">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#A56A78]">
            Stock & Warehousing
          </span>
          <h1 className="font-serif text-3xl font-bold text-[#532735]">
            Color Variant Inventory
          </h1>
          <p className="text-xs text-gray-500 mt-1">
            Real-time stock monitoring per color variant. Stock restoration upon cancellation is strictly idempotent.
          </p>
        </div>

        <button
          onClick={handleSaveStock}
          disabled={isSaving}
          className="flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#532735] text-[#FCF7F8] text-xs font-semibold hover:bg-[#A56A78] hover:text-[#532735] transition-all shadow-md"
        >
          <Save className="w-4 h-4" />
          <span>{isSaving ? 'Updating...' : 'Save Stock Levels'}</span>
        </button>
      </div>

      {successMsg && (
        <div className="p-4 rounded-xl bg-green-50 border border-green-200 text-green-800 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-green-600" />
          <span>Inventory levels updated successfully!</span>
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-lg border border-[#E9D9DE] shadow-boutique overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-[#532735] text-white">
                <th className="py-3.5 px-4 uppercase font-semibold">Handbag Model</th>
                <th className="py-3.5 px-4 uppercase font-semibold">Color Variant</th>
                <th className="py-3.5 px-4 uppercase font-semibold">Internal SKU</th>
                <th className="py-3.5 px-4 uppercase font-semibold">Status</th>
                <th className="py-3.5 px-4 uppercase font-semibold text-right">Stock Level (Units)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9D9DE]/60">
              {variants.map((v) => (
                <tr key={v.id} className="hover:bg-[#FCF7F8]/60 transition-colors">
                  <td className="py-3 px-4 font-bold text-[#532735]">
                    {v.product.nameEn}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2">
                      <span className="w-3.5 h-3.5 rounded-full border border-black/20" style={productColorSwatchStyle(v.colorNameEn || v.colorNameAr, v.colorHex)} />
                      <span className="font-semibold text-gray-800">{v.colorNameEn}</span>
                      <span className="text-gray-400 text-[10px]">({v.colorNameAr})</span>
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono text-gray-500">
                    {v.sku}
                  </td>
                  <td className="py-3 px-4">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      v.stock === 0
                        ? 'bg-red-100 text-red-800'
                        : v.stock <= 2
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-green-100 text-green-800'
                    }`}>
                      {v.stock === 0 ? 'Out of Stock' : v.stock <= 2 ? 'Low Stock' : 'In Stock'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <input
                        type="number"
                        min="0"
                        value={v.stock}
                        onChange={(e) => handleStockChange(v.id, Number(e.target.value))}
                        className="w-20 px-2.5 py-1.5 rounded-lg border border-[#E9D9DE] text-xs font-mono font-bold text-center text-[#532735]"
                      />
                      <span className="text-gray-500 text-[11px]">pcs</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
}
