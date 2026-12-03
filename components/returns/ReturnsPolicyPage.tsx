'use client';

import { useReturnsPolicy } from '@/lib/returns-policy-context';
import { useLocale } from '@/lib/locale-context';

export function ReturnsPolicyPage() {
  const copy = useReturnsPolicy();
  const { isRtl } = useLocale();
  return <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 md:py-20"><article className="public-returns-policy"><span className="eyebrow">{isRtl ? 'راحة بالكِ أولويتنا' : 'CLIENT PEACE OF MIND'}</span><h1>{copy.title}</h1>{copy.intro && <p className="public-policy-intro">{copy.intro}</p>}<div>{copy.sections.map((section, index) => <section key={section.id}><span>{String(index + 1).padStart(2, '0')}</span><div><h2>{section.title}</h2><p>{section.body}</p></div></section>)}</div></article></div>;
}
