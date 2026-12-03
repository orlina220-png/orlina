'use client';

import { Clock, MapPin, ShieldCheck, Truck } from 'lucide-react';
import { useShippingPolicy } from '@/lib/shipping-policy-context';
import { useLocale } from '@/lib/locale-context';

const icons = [MapPin, Clock, ShieldCheck, Truck];

export function ShippingPolicyContent() {
  const copy = useShippingPolicy();
  const { isRtl } = useLocale();

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 md:py-20 font-sans" dir={isRtl ? 'rtl' : 'ltr'}>
      <div className="bg-[#FFFFFF] p-8 sm:p-12 rounded-sm border border-[#E9D9DE] shadow-boutique space-y-8">
        <div>
          <span className="text-xs font-semibold uppercase tracking-widest text-[#A56A78] block mb-1">
            {isRtl ? 'خدمات أورلينو' : 'Boutique Services'}
          </span>
          <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#532735]">
            {copy.title}
          </h1>
          {copy.intro && <p className="text-xs text-gray-500 mt-1">{copy.intro}</p>}
        </div>
        <div className="space-y-6 text-sm text-gray-700 leading-relaxed">
          {copy.sections.map((section, index) => {
            const Icon = icons[index % icons.length];
            return (
              <section key={section.id} className="space-y-2">
                <h2 className="font-serif text-xl font-bold text-[#532735] flex items-center gap-2">
                  <Icon className="w-5 h-5 text-[#A56A78]" />
                  <span>{index + 1}. {section.title}</span>
                </h2>
                <p className="whitespace-pre-line">{section.body}</p>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
