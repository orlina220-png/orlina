'use client';

import { Images } from 'lucide-react';
import { AdminSelect, type AdminSelectOption } from './AdminSelect';
import { productColorSwatchStyle } from '@/lib/product-colors';

interface ColorOption {
  id: string;
  colorNameEn: string;
  colorNameAr: string;
  colorHex: string;
  disabled?: boolean;
  detail?: string;
}

export function ColorVariantSelect({ value, variants, onChange, label, disabled = false, includeGeneral = false, compact = false }: {
  value: string;
  variants: ColorOption[];
  onChange: (value: string) => void;
  label: string;
  disabled?: boolean;
  includeGeneral?: boolean;
  compact?: boolean;
}) {
  const options: AdminSelectOption[] = variants.map((variant, index) => ({
    value: variant.id,
    label: variant.colorNameEn || variant.colorNameAr || `Colour ${index + 1}`,
    description: [variant.colorNameAr, variant.disabled ? 'Unavailable' : ''].filter(Boolean).join(' · '),
    icon: <span className={`admin-colour-swatch${variant.colorHex ? '' : ' is-empty'}`} style={variant.colorHex ? productColorSwatchStyle(variant.colorNameEn || variant.colorNameAr, variant.colorHex) : undefined} />,
    detail: variant.detail,
    disabled: variant.disabled,
  }));
  if (includeGeneral) options.unshift({ value: '', label: 'General gallery', description: 'Not linked to a specific colour', icon: <Images size={19} /> });

  return <AdminSelect value={value} options={options} onChange={onChange} label={label} disabled={disabled} searchable compact={compact} className="admin-colour-select" />;
}
