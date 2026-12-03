import { z } from 'zod';

export const RETURNS_POLICY_KEY = 'returns_policy_content';

const copySchema = z.object({
  title: z.string().trim().min(1).max(160),
  intro: z.string().trim().max(600),
  messageTitle: z.string().trim().min(1).max(160),
  message: z.string().trim().min(1).max(2400),
  inspectionMessage: z.string().trim().min(1).max(1200),
  sections: z.array(z.object({
    id: z.string().min(1).max(80),
    title: z.string().trim().min(1).max(200),
    body: z.string().trim().min(1).max(6000),
  })).min(1).max(12).refine((sections) => new Set(sections.map((section) => section.id)).size === sections.length, 'Section IDs must be unique.'),
}).strict();

export const returnsPolicySchema = z.object({ en: copySchema, ar: copySchema }).strict().superRefine((policy, context) => {
  if (JSON.stringify(policy.en.sections.map((section) => section.id)) !== JSON.stringify(policy.ar.sections.map((section) => section.id))) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['ar', 'sections'], message: 'Both languages must have matching sections in the same order.' });
  }
});
export type ReturnsPolicy = z.infer<typeof returnsPolicySchema>;
export type PolicyLanguage = 'en' | 'ar';

export const DEFAULT_RETURNS_POLICY: ReturnsPolicy = {
  en: {
    title: 'Returns & Exchanges Policy',
    intro: 'Egyptian Consumer Protection Law compliant · Cairo, Egypt',
    messageTitle: 'Returns & exchanges',
    message: 'Exchange or return within 14 days of delivery, with the bag unworn and its original tags and accessories included. Replacement and courier fees are covered for manufacturing defects.',
    inspectionMessage: 'Inspect handbag hardware and materials with our courier before final payment.',
    sections: [
      { id: 'window', title: '14-Day Return & Exchange Window', body: 'We want you to love your ORLINA bag. You may request an exchange or return within 14 days of receiving your package, provided the handbag is unused, undamaged, with all original tags, dust bags, and protective plastics intact.' },
      { id: 'defects', title: 'Manufacturing Defects Guarantee', body: 'Every ORLINA handbag undergoes rigorous quality inspection. In the rare event of a manufacturing defect in hardware, stitching, or leather, we offer a complimentary replacement or 100% refund within 30 days of purchase.' },
      { id: 'courier', title: 'Return Courier Fees', body: 'For standard changes of mind or color exchanges, the customer covers the return courier fee for their governorate. For defective or incorrect items delivered, ORLINA covers all courier expenses.' },
    ],
  },
  ar: {
    title: 'سياسة الاستبدال والاسترجاع',
    intro: 'أورلينا، القاهرة، مصر',
    messageTitle: 'الاستبدال والاسترجاع',
    message: 'يمكنك طلب الاستبدال أو الاسترجاع خلال ١٤ يوماً من الاستلام، بشرط أن تكون الحقيبة بحالتها الأصلية ومعها الملحقات والبطاقات. نتحمل تكلفة الاستبدال والشحن إذا كان بها عيب مصنعي.',
    inspectionMessage: 'يمكنك معاينة الحقيبة مع مندوب التوصيل قبل دفع باقي المبلغ.',
    sections: [
      { id: 'window', title: 'الاستبدال والاسترجاع خلال ١٤ يوماً', body: 'يمكنك طلب الاستبدال أو الاسترجاع خلال ١٤ يوماً من استلام الطلب. يجب أن تكون الحقيبة غير مستخدمة أو تالفة، وأن تكون البطاقات وأكياس الحفظ والأغلفة الأصلية معها.' },
      { id: 'defects', title: 'العيوب المصنعية', body: 'نفحص كل حقيبة قبل شحنها. إذا ظهر عيب مصنعي في الإكسسوارات أو الخياطة أو الجلد، نوفر استبدالاً مجانياً أو استرداداً كاملاً خلال ٣٠ يوماً من الشراء.' },
      { id: 'courier', title: 'تكلفة شحن الاسترجاع', body: 'إذا غيرت رأيك أو أردت استبدال اللون، تتحمل تكلفة الشحن حسب المحافظة. إذا وصلتك قطعة خاطئة أو بها عيب مصنعي، تتحمل أورلينا تكلفة الشحن.' },
    ],
  },
};

export function parseReturnsPolicy(value?: string | null): { policy: ReturnsPolicy; revision: string | null } {
  if (value) {
    try {
      const stored = JSON.parse(value);
      const parsed = returnsPolicySchema.safeParse(stored.policy);
      if (parsed.success && typeof stored.revision === 'string') return { policy: parsed.data, revision: stored.revision };
    } catch { /* A missing or malformed setting uses the existing policy copy. */ }
  }
  return { policy: DEFAULT_RETURNS_POLICY, revision: null };
}
