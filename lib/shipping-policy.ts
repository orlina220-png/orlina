import { z } from 'zod';

export const SHIPPING_POLICY_KEY = 'shipping_policy_content';

const languageCopySchema = z.object({
  title: z.string().trim().min(1).max(160),
  intro: z.string().trim().max(600),
  sections: z.array(z.object({
    id: z.string().min(1).max(80),
    title: z.string().trim().min(1).max(200),
    body: z.string().trim().min(1).max(6000),
  })).min(1).max(12).refine(
    (sections) => new Set(sections.map((section) => section.id)).size === sections.length,
    'Section IDs must be unique.',
  ),
}).strict();

export const shippingPolicySchema = z.object({
  en: languageCopySchema,
  ar: languageCopySchema,
}).strict().superRefine((policy, context) => {
  if (JSON.stringify(policy.en.sections.map((section) => section.id))
    !== JSON.stringify(policy.ar.sections.map((section) => section.id))) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['ar', 'sections'],
      message: 'Both languages must have matching sections in the same order.',
    });
  }
});

export type ShippingPolicy = z.infer<typeof shippingPolicySchema>;
export type ShippingPolicyLanguage = 'en' | 'ar';

export const DEFAULT_SHIPPING_POLICY: ShippingPolicy = {
  en: {
    title: 'Shipping & Delivery Policy',
    intro: 'Last updated: October 2026 · Arab Republic of Egypt',
    sections: [
      {
        id: 'coverage',
        title: 'Complete Egyptian Governorate Coverage',
        body: 'ORLINA proudly serves all 27 governorates in Egypt. We partner with specialized luxury couriers to ensure careful handling of our leather and hardware craftsmanship from our central Cairo boutique to your doorstep.',
      },
      {
        id: 'timelines',
        title: 'Delivery Timelines',
        body: 'Delivery across all 27 Egyptian governorates takes 5 to 7 business days from order confirmation.',
      },
      {
        id: 'inspection',
        title: 'Inspection Before Final Payment',
        body: 'You have the right to inspect your handbag in the presence of the courier before completing the delivery payment. If the item does not meet your expectations, you may decline the delivery and only the delivery courier fee applies.',
      },
      {
        id: 'transfers',
        title: 'Payment by InstaPay & Mobile Wallet',
        body: 'When selecting InstaPay or Mobile Wallet, customers transfer the full order total, including shipping, upfront. Cash on Delivery customers pay the full order total in cash when the order is delivered.',
      },
    ],
  },
  ar: {
    title: 'سياسة الشحن والتوصيل',
    intro: 'آخر تحديث: أكتوبر ٢٠٢٦ · مصر',
    sections: [
      {
        id: 'coverage',
        title: 'التوصيل إلى جميع المحافظات',
        body: 'نوصل إلى جميع محافظات مصر الـ٢٧ من متجرنا في القاهرة.',
      },
      {
        id: 'timelines',
        title: 'مدة التوصيل',
        body: 'يستغرق التوصيل من ٥ إلى ٧ أيام عمل من تاريخ تأكيد الطلب.',
      },
      {
        id: 'inspection',
        title: 'معاينة الطلب عند الاستلام',
        body: 'يمكنك معاينة الحقيبة مع مندوب الشحن قبل دفع باقي قيمة الطلب. إذا لم تناسبك، يمكنك رفض الاستلام، وتُطبق تكلفة التوصيل فقط.',
      },
      {
        id: 'transfers',
        title: 'الدفع بإنستاباي أو المحفظة الإلكترونية',
        body: 'عند الدفع بإنستاباي أو المحفظة الإلكترونية، حوّل إجمالي الطلب شاملاً الشحن مسبقاً. أما عند اختيار الدفع عند الاستلام، فيُدفع إجمالي الطلب نقدًا عند التوصيل دون أي تحويل مسبق.',
      },
    ],
  },
};

export function parseShippingPolicy(value?: string | null): { policy: ShippingPolicy; revision: string | null } {
  if (value) {
    try {
      const stored: unknown = JSON.parse(value);
      if (typeof stored === 'object' && stored !== null && 'policy' in stored && 'revision' in stored) {
        const record = stored as { policy: unknown; revision: unknown };
        const parsed = shippingPolicySchema.safeParse(record.policy);
        if (parsed.success && typeof record.revision === 'string') {
          return { policy: parsed.data, revision: record.revision };
        }
      }
    } catch {
      // Invalid or legacy content falls back to the published default.
    }
  }
  return { policy: DEFAULT_SHIPPING_POLICY, revision: null };
}
