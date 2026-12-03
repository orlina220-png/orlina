'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Star } from 'lucide-react';
import { useLocale } from '@/lib/locale-context';

interface ProductReview {
  id: string;
  reviewerName: string;
  rating: number;
  comment: string;
  createdAt: string;
}

interface ReviewsResponse {
  reviews: ProductReview[];
  averageRating: number;
  reviewCount: number;
}

function isReviewsResponse(value: unknown): value is ReviewsResponse {
  if (typeof value !== 'object' || value === null) return false;
  const response = value as Record<string, unknown>;
  return Array.isArray(response.reviews) &&
    response.reviews.every((review) =>
      typeof review === 'object' &&
      review !== null &&
      'id' in review &&
      typeof review.id === 'string' &&
      'reviewerName' in review &&
      typeof review.reviewerName === 'string' &&
      'rating' in review &&
      typeof review.rating === 'number' &&
      'comment' in review &&
      typeof review.comment === 'string' &&
      'createdAt' in review &&
      typeof review.createdAt === 'string'
    ) &&
    typeof response.averageRating === 'number' &&
    typeof response.reviewCount === 'number';
}

export function ProductReviews({ productSlug }: { productSlug: string }) {
  const { isRtl } = useLocale();
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [averageRating, setAverageRating] = useState(0);
  const [reviewCount, setReviewCount] = useState(0);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [isEligible, setIsEligible] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isCheckingEligibility, setIsCheckingEligibility] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [reviewSubmitted, setReviewSubmitted] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    async function loadReviews() {
      try {
        const response = await fetch(`/api/products/${encodeURIComponent(productSlug)}/reviews`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('load');

        const data: unknown = await response.json();
        if (!isReviewsResponse(data)) throw new Error('shape');
        setReviews(data.reviews);
        setAverageRating(data.averageRating);
        setReviewCount(data.reviewCount);
      } catch {
        if (!controller.signal.aborted) {
          setError(isRtl ? 'تعذّر تحميل التقييمات. حاولي مرة أخرى لاحقًا.' : 'Reviews could not be loaded. Please try again later.');
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }

    void loadReviews();
    return () => controller.abort();
  }, [isRtl, productSlug]);

  async function checkEligibility(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setIsCheckingEligibility(true);

    try {
      const response = await fetch(`/api/products/${encodeURIComponent(productSlug)}/reviews/eligibility`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, phone }),
      });

      if (response.status === 403) {
        throw new Error(isRtl
          ? 'لم نعثر على طلب مُسلَّم لهذا المنتج بهذا الرقم. يمكنكِ كتابة التقييم بعد تسليم الطلب.'
          : 'We could not find a delivered order for this product and phone number. You can review it once the order is delivered.');
      }
      if (!response.ok) {
        throw new Error(isRtl
          ? 'تعذّر التحقق من الطلب. راجعي الاسم ورقم الهاتف وحاولي مرة أخرى.'
          : 'We could not verify the order. Check the name and phone number and try again.');
      }

      const result: unknown = await response.json();
      if (typeof result !== 'object' || result === null || !('eligible' in result) || result.eligible !== true) {
        throw new Error(isRtl
          ? 'تعذّر التحقق من الطلب. حاولي مرة أخرى.'
          : 'We could not verify the order. Please try again.');
      }

      setIsEligible(true);
    } catch (eligibilityError) {
      setError(eligibilityError instanceof Error
        ? eligibilityError.message
        : (isRtl ? 'تعذّر التحقق من الطلب.' : 'We could not verify the order.'));
    } finally {
      setIsCheckingEligibility(false);
    }
  }

  async function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setIsSubmitting(true);

    try {
      const response = await fetch(`/api/products/${encodeURIComponent(productSlug)}/reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reviewerName: name, phone, rating, comment }),
      });

      if (!response.ok) {
        if (response.status === 403) {
          throw new Error(isRtl
            ? 'لم نعثر على طلب مُسلَّم لهذا المنتج بهذا الرقم حتى الآن. يمكنكِ كتابة التقييم بعد تسليم الطلب.'
            : 'We could not find a delivered order for this product and phone number yet. You can review it once the order is delivered.');
        }
        if (response.status === 409) {
          throw new Error(isRtl
            ? 'تم إرسال تقييم لهذا الطلب من قبل.'
            : 'This delivered order has already reviewed this product.');
        }
        if (response.status === 400) {
          throw new Error(isRtl
            ? 'راجعي الاسم ورقم الهاتف والتقييم واكتبي تعليقًا من 8 أحرف على الأقل.'
            : 'Check your name, phone number, and rating, and enter a review of at least 8 characters.');
        }
        throw new Error(isRtl
          ? 'تعذّر إرسال التقييم. حاولي مرة أخرى.'
          : 'Your review could not be submitted. Please try again.');
      }

      setReviewSubmitted(true);

      try {
        // Cache-busting query so the reviewer sees their own review instead of the CDN-cached list.
        const refreshed = await fetch(`/api/products/${encodeURIComponent(productSlug)}/reviews?fresh=${Date.now()}`, {
          cache: 'no-store',
        });
        if (!refreshed.ok) throw new Error('refresh');
        const data: unknown = await refreshed.json();
        if (!isReviewsResponse(data)) throw new Error('shape');
        setReviews(data.reviews);
        setAverageRating(data.averageRating);
        setReviewCount(data.reviewCount);
      } catch {
        setError(isRtl
          ? 'تم إرسال تقييمك، لكن تعذّر تحديث قائمة التقييمات.'
          : 'Your review was submitted, but the review list could not be refreshed.');
      }
    } catch (submitError) {
      setError(submitError instanceof Error
        ? submitError.message
        : (isRtl ? 'تعذّر إرسال التقييم.' : 'Your review could not be submitted.'));
    } finally {
      setIsSubmitting(false);
    }
  }

  const dateLocale = isRtl ? 'ar-EG' : 'en-GB';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-[#f0e2d4] bg-gradient-to-br from-[#fffaf2] to-white p-5">
        <div className="text-center">
          <div className="font-serif text-4xl text-[#532735]">
            {reviewCount ? averageRating.toFixed(1) : '—'}
          </div>
          <div className="mt-1 flex justify-center text-amber-500" aria-label={isRtl ? 'متوسط التقييم' : 'Average rating'}>
            {Array.from({ length: 5 }, (_, index) => (
              <Star
                key={index}
                size={14}
                className={index < Math.round(averageRating) ? 'fill-amber-400 text-amber-400' : 'text-[#dfd3d8]'}
              />
            ))}
          </div>
        </div>
        <div className="min-w-[9rem] flex-1 border-s border-[#eadde2] ps-4">
          <p className="text-sm font-semibold text-[#532735]">
            {reviewCount
              ? (isRtl ? `${reviewCount} تقييم من طلبات تم تسليمها` : `${reviewCount} review${reviewCount === 1 ? '' : 's'} from delivered orders`)
              : (isRtl ? 'لسه مفيش تقييمات' : 'No reviews yet')}
          </p>
          <p className="mt-1 text-xs text-[#8f7884]">
            {isRtl ? 'التقييم متاح بعد تسليم الطلب.' : 'Reviews are available after an order is delivered.'}
          </p>
        </div>
      </div>

      {!reviewSubmitted && !isEligible && (
        <form onSubmit={checkEligibility} className="space-y-4 rounded-2xl border border-[#eadde2] bg-white p-5 shadow-[0_8px_28px_rgba(83,39,53,0.06)]">
          <div>
            <h3 className="font-serif text-xl text-[#532735]">
              {isRtl ? 'اكتبي اسمك ورقم هاتفك أولًا' : 'Start with your name and phone'}
            </h3>
            <p className="mt-1 text-xs leading-5 text-[#8f7884]">
              {isRtl
                ? 'سنتحقق من وجود طلب لهذا المنتج تم تسليمه قبل إتاحة كتابة التقييم.'
                : 'We will check for a delivered order containing this product before opening the review form.'}
            </p>
          </div>

          <div>
            <label className="mb-2 block text-xs font-semibold text-[#532735]" htmlFor={`review-name-${productSlug}`}>
              {isRtl ? 'الاسم' : 'Name'}
            </label>
            <input
              id={`review-name-${productSlug}`}
              type="text"
              autoComplete="name"
              dir="auto"
              required
              minLength={2}
              maxLength={80}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="w-full rounded-xl border border-[#eadde2] bg-[#fdfafb] px-4 py-3 text-start text-sm text-[#33242a] outline-none transition focus:border-[#9b6b7d] focus:ring-2 focus:ring-[#9b6b7d]/15"
            />
          </div>

          <div>
            <label className="mb-2 block text-xs font-semibold text-[#532735]" htmlFor={`review-phone-${productSlug}`}>
              {isRtl ? 'رقم الهاتف' : 'Phone number'}
            </label>
            <input
              id={`review-phone-${productSlug}`}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              dir="ltr"
              required
              maxLength={40}
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="01XXXXXXXXX or +201XXXXXXXXX"
              className="w-full rounded-xl border border-[#eadde2] bg-[#fdfafb] px-4 py-3 text-sm text-[#33242a] outline-none transition focus:border-[#9b6b7d] focus:ring-2 focus:ring-[#9b6b7d]/15"
            />
            <p className="mt-1.5 text-[11px] leading-5 text-[#9a8790]">
              {isRtl ? 'لن يظهر رقم الهاتف مع التقييم، وسيظهر الاسم الذي أدخلته.' : 'Your phone number stays private; the name you enter will appear with your review.'}
            </p>
          </div>

          <button
            type="submit"
            disabled={isCheckingEligibility}
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#532735] px-6 py-3 text-xs font-semibold tracking-wide text-white transition hover:bg-[#6b3649] disabled:cursor-wait disabled:opacity-60"
          >
            {isCheckingEligibility
              ? (isRtl ? 'جارٍ التحقق...' : 'Checking...')
              : (isRtl ? 'تحققي من الطلب' : 'Check order')}
          </button>
        </form>
      )}

      {!reviewSubmitted && isEligible && (
        <form onSubmit={submitReview} className="space-y-4 rounded-2xl border border-[#eadde2] bg-white p-5 shadow-[0_8px_28px_rgba(83,39,53,0.06)]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-serif text-xl text-[#532735]">
                {isRtl ? 'اكتبي تقييمك' : 'Write a review'}
              </h3>
              <p className="mt-1 text-xs leading-5 text-[#8f7884]">
                {isRtl ? 'تم التحقق من طلبك. الاسم الذي أدخلته سيظهر مع التقييم.' : 'Your order is verified. The name you entered will appear with your review.'}
              </p>
              <p className="mt-2 text-sm font-semibold text-[#532735]" dir="auto">{name}</p>
            </div>
            <button
              type="button"
              onClick={() => setIsEligible(false)}
              className="text-xs font-medium text-[#8f7884] underline underline-offset-4 hover:text-[#532735]"
            >
              {isRtl ? 'تغيير البيانات' : 'Change details'}
            </button>
          </div>

          <fieldset>
            <legend className="mb-2 text-xs font-semibold text-[#532735]">
              {isRtl ? 'تقييمك' : 'Your rating'}
            </legend>
            <div className="flex gap-1" dir="ltr">
              {Array.from({ length: 5 }, (_, index) => {
                const value = index + 1;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setRating(value)}
                    aria-label={isRtl ? `${value} من 5 نجوم` : `${value} out of 5 stars`}
                    aria-pressed={rating === value}
                    className="rounded-md p-1 transition hover:scale-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#532735]"
                  >
                    <Star size={23} className={value <= rating ? 'fill-amber-400 text-amber-400' : 'text-[#d9cbd1]'} />
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div>
            <label className="mb-2 block text-xs font-semibold text-[#532735]" htmlFor={`review-comment-${productSlug}`}>
              {isRtl ? 'تعليقك' : 'Your review'}
            </label>
            <textarea
              id={`review-comment-${productSlug}`}
              required
              minLength={8}
              maxLength={1200}
              rows={4}
              dir="auto"
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              placeholder={isRtl ? 'احكيلنا عن تجربتك مع المنتج...' : 'Tell us about your experience with this product...'}
              className="w-full resize-y rounded-xl border border-[#eadde2] bg-[#fdfafb] px-4 py-3 text-start text-sm leading-6 text-[#33242a] outline-none transition focus:border-[#9b6b7d] focus:ring-2 focus:ring-[#9b6b7d]/15"
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#532735] px-6 py-3 text-xs font-semibold tracking-wide text-white transition hover:bg-[#6b3649] disabled:cursor-wait disabled:opacity-60"
          >
            {isSubmitting
              ? (isRtl ? 'جارٍ الإرسال...' : 'Submitting...')
              : (isRtl ? 'إرسال التقييم' : 'Submit review')}
          </button>
        </form>
      )}

      {error && (
        <p className="text-sm leading-6 text-rose-700" role="alert">{error}</p>
      )}

      {reviewSubmitted && (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-800" role="status">
          {isRtl ? 'شكرًا لكِ، تم نشر تقييمك.' : 'Thank you. Your review has been submitted.'}
        </p>
      )}

      <div className="space-y-3">
        {isLoading ? (
          <p className="py-4 text-center text-sm text-[#8f7884]" role="status">
            {isRtl ? 'جارٍ تحميل التقييمات...' : 'Loading reviews...'}
          </p>
        ) : reviews.length > 0 ? reviews.map((review) => (
          <article key={review.id} className="rounded-xl border border-[#f0e7eb] bg-[#fffdfd] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex text-amber-500" aria-label={`${review.rating} / 5`}>
                  {Array.from({ length: 5 }, (_, index) => (
                    <Star
                      key={index}
                      size={13}
                      className={index < review.rating ? 'fill-amber-400 text-amber-400' : 'text-[#dfd3d8]'}
                    />
                  ))}
                </div>
                <span className="text-[10px] font-medium text-[#785c6a]">
                  {isRtl ? 'طلب مُسلَّم' : 'Delivered order'}
                </span>
              </div>
              <span className="text-xs font-semibold text-[#532735]" dir="auto">
                {review.reviewerName}
              </span>
              <time className="text-[11px] text-[#9a8790]" dateTime={review.createdAt}>
                {new Intl.DateTimeFormat(dateLocale, { dateStyle: 'medium' }).format(new Date(review.createdAt))}
              </time>
            </div>
            <p className="mt-3 whitespace-pre-wrap text-start text-sm leading-6 text-[#5f4b54]" dir="auto">{review.comment}</p>
          </article>
        )) : (
          <p className="py-3 text-center text-sm text-[#8f7884]">
            {isRtl ? 'كن أول من يشارك تجربته بعد استلام الطلب.' : 'Be the first to share your experience after delivery.'}
          </p>
        )}
      </div>
    </div>
  );
}
