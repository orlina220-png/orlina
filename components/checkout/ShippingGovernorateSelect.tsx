'use client';

import React from 'react';
import { Select } from '@/components/ui/Select';
import { MapPin, Truck, Clock3 } from 'lucide-react';
import { formatEgp } from '@/lib/money';

export interface GovernorateItem {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  shippingFee: number;
  estimatedDaysEn?: string | null;
  estimatedDaysAr?: string | null;
  isActive: boolean;
}

interface ShippingGovernorateSelectProps {
  governorates: GovernorateItem[];
  value: string;
  onChange: (code: string) => void;
  isRtl: boolean;
  showDetailsPill?: boolean;
}

export function getDeliveryTime(gov: GovernorateItem | undefined, isRtl: boolean): string {
  if (isRtl) {
    return gov?.estimatedDaysAr?.trim() || 'من ٥ إلى ٧ أيام عمل';
  } else {
    return gov?.estimatedDaysEn?.trim() || '5–7 business days';
  }
}

export function ShippingDeliveryCard({
  governorate,
  isRtl,
}: {
  governorate: GovernorateItem | undefined;
  isRtl: boolean;
}) {
  if (!governorate) return null;

  return (
    <div className="shipping-delivery-card" dir={isRtl ? 'rtl' : 'ltr'}>
      <div className="shipping-delivery-main">
        <div className="shipping-delivery-icon" aria-hidden="true">
          <Truck size={20} />
        </div>
        <div className="shipping-delivery-copy">
          <div className="shipping-delivery-label">
            <Clock3 size={14} aria-hidden="true" />
            <span>{isRtl ? 'مدة التوصيل المتوقعة' : 'Estimated delivery'}</span>
          </div>
          <div className="shipping-delivery-details">
            <bdi className="shipping-delivery-time">{getDeliveryTime(governorate, isRtl)}</bdi>
            <span className="shipping-delivery-location">
              <MapPin size={13} aria-hidden="true" />
              {isRtl ? governorate.nameAr : governorate.nameEn}
            </span>
          </div>
        </div>
      </div>
      <div className="shipping-delivery-fee">
        <span>{isRtl ? 'تكلفة الشحن' : 'Shipping fee'}</span>
        <strong>{formatEgp(governorate.shippingFee, isRtl ? 'ar' : 'en')}</strong>
      </div>
    </div>
  );
}

/** One shared menu for shipping, catalog filters and admin fields. */
export function ShippingGovernorateSelect({ governorates, value, onChange, isRtl, showDetailsPill = false }: ShippingGovernorateSelectProps) {
  const activeGovs = governorates.filter(gov => gov.isActive);
  const selectedGov = activeGovs.find(gov => gov.code.toLowerCase() === value.toLowerCase()) || activeGovs[0];
  return <div className="w-full">
    <Select
      value={selectedGov?.code ?? ''}
      onChange={onChange}
      dir={isRtl ? 'rtl' : 'ltr'}
      label={isRtl ? 'محافظة التوصيل' : 'Delivery governorate'}
      placeholder={isRtl ? 'اختر المحافظة' : 'Choose a governorate'}
      searchable
      searchPlaceholder={isRtl ? 'ابحث عن محافظة...' : 'Search governorates…'}
      emptyMessage={isRtl ? 'لا توجد نتائج' : 'No governorates found.'}
      menuHint={isRtl ? 'اختر المحافظة لمعرفة تكلفة ومدة التوصيل' : 'Choose your area for delivery fees and timing'}
      className="shipping-governorate-select"
      options={activeGovs.map(gov => ({
        value: gov.code,
        label: isRtl ? gov.nameAr : gov.nameEn,
        description: (isRtl ? gov.nameEn : gov.nameAr) + ' · ' + getDeliveryTime(gov, isRtl),
        icon: <MapPin size={17} />,
        detail: formatEgp(gov.shippingFee, isRtl ? 'ar' : 'en'),
      }))}
    />
    {showDetailsPill && selectedGov && <div className="mt-2.5"><ShippingDeliveryCard governorate={selectedGov} isRtl={isRtl} /></div>}
  </div>;
}
