'use client';

import Image from 'next/image';
import Link from '@/components/ui/IntentLink';
import { ArrowRight, PackageCheck, Truck, Heart } from 'lucide-react';
import { useLocale } from '@/lib/locale-context';

export function StorePromises() {
  const { isRtl } = useLocale();
  return <div className="store-promises">{[
    { Icon: Truck, title: isRtl ? 'التوصيل في مصر' : 'From Cairo, to everywhere', detail: isRtl ? 'نوصل إلى جميع المحافظات' : 'Delivery across Egypt' },
    { Icon: PackageCheck, title: isRtl ? 'افحصي طلبك عند الاستلام' : 'A little peace of mind', detail: isRtl ? 'يمكنك معاينة الطلب' : 'Inspect your bag on arrival' },
    { Icon: Heart, title: isRtl ? 'حقائب بتصاميم متنوعة' : 'It’s all in the details', detail: isRtl ? 'اختاري ما يناسبك' : 'Thoughtfully curated for you' },
  ].map(({ Icon, title, detail }) => <div key={title}><Icon size={21} strokeWidth={1.1} /><span><strong>{title}</strong><small>{detail}</small></span></div>)}</div>;
}

export function EditorialStory() {
  const { isRtl } = useLocale();
  return <section className="editorial-story"><div className="story-image"><Image src="/brand/poetry-in-details-v2.webp" alt="Burgundy leather bag and softly draped rose silk in the afternoon light" fill sizes="(max-width: 767px) 100vw, 55vw" className="object-cover" /><span className="image-caption">STUDIES IN SOFTNESS — THE ORLINO EDIT</span></div><div className="story-copy"><span className="eyebrow">{isRtl ? 'عن أورلينا' : 'The Orlino point of view'}</span><h2>{isRtl ? 'حقائب للاستخدام اليومي.' : 'Softly spoken.'}<br /><em>{isRtl ? 'تصاميم تناسبك.' : 'Never forgotten.'}</em></h2><p>{isRtl ? 'تصفحي حقائب بأشكال وألوان مختلفة، واختاري ما يناسب احتياجاتك.' : 'Some pieces just feel like you. The perfect curve. A beautiful detail. The bag you reach for without a second thought.'}</p><Link href="/shop" className="text-link">{isRtl ? 'تصفحي الحقائب' : 'Find your everyday muse'}<ArrowRight size={16} className="rtl:rotate-180" /></Link><span className="story-signature" dir="ltr">Beautifully yours, Orlino.</span></div></section>;
}
