'use client';

import React, { useRef, useState } from 'react';
import { useLocale } from '@/lib/locale-context';
import { MapPin, CheckCircle2, AlertCircle, Phone, ArrowUpRight } from 'lucide-react';
import { WhatsAppIcon } from '@/components/ui/SocialIcons';
import { trackContact, trackServerConfirmedEvent } from '@/lib/analytics/meta-events';

interface ContactClientProps {
  hotlinePhone?: string;
  whatsappNumber?: string;
  conciergeEmail?: string;
  whatsappEnabled?: boolean;
}

export function ContactClient({
  hotlinePhone = '01271188308',
  whatsappNumber = '01271188308',
  whatsappEnabled = true,
}: ContactClientProps) {
  const { isRtl } = useLocale();

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  // Synchronous guard so a double tap cannot store (and report) the same message twice.
  const submitInFlight = useRef(false);

  // Clean and format Egyptian number: 01271188308 -> +20 127 118 8308
  const cleanDigits = (whatsappNumber || '01271188308').replace(/[^0-9]/g, '');
  const digitsWithoutPrefix = cleanDigits.startsWith('20')
    ? cleanDigits.slice(2)
    : cleanDigits.startsWith('0')
    ? cleanDigits.slice(1)
    : cleanDigits;

  const internationalWhatsappUrl = `20${digitsWithoutPrefix}`;
  // Formatted display: +20 127 118 8308
  const displayFormattedPhone = `+20 ${digitsWithoutPrefix.slice(0, 3)} ${digitsWithoutPrefix.slice(3, 6)} ${digitsWithoutPrefix.slice(6)}`;
  const hotlineDigits = hotlinePhone.replace(/[^0-9+]/g, '');

  const whatsappPrefillMessage = encodeURIComponent(
    isRtl
      ? 'مرحباً، أود الاستفسار عن المنتجات والتوصيل.'
      : 'Hello ORLINA, I would like to inquire about your luxury handbag collection and delivery.'
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitInFlight.current) return;
    submitInFlight.current = true;
    setIsSubmitting(true);
    setStatusMessage(null);

    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, phone, email, subject, message }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to submit message.');
      }

      // Meta Lead: only after the server stored the message, with the server's event ID.
      trackServerConfirmedEvent(data.metaLead);

      setStatusMessage({
        type: 'success',
        text: isRtl
          ? 'وصلتنا رسالتك، وسنتواصل معك قريباً.'
          : 'Thank you! Your message has been sent successfully. Our team will get back to you shortly.',
      });

      setName('');
      setPhone('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : (isRtl ? 'حدث خطأ أثناء الإرسال. يرجى المحاولة ثانية.' : 'An error occurred. Please try again.'),
      });
    } finally {
      submitInFlight.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <main className="contact-page">
      <div className="contact-page-inner">
        <div className="contact-layout">
          
          <div className="contact-intro">
            
            <header className="contact-intro-header">
              <span className="contact-kicker">{isRtl ? 'خدمة العملاء' : 'THE ORLINA CONCIERGE'}</span>
              <h1 className="contact-title">
                {isRtl ? 'نحن هنا' : "We're here"}
              </h1>
              <p className="contact-title-accent">
                {isRtl ? 'كيف يمكننا مساعدتك؟' : 'whenever you need us.'}
              </p>
              <p className="contact-intro-copy">
                {isRtl
                  ? 'إذا كان لديك سؤال عن منتج أو طلب، تواصلي معنا عبر إحدى الطرق التالية.'
                  : 'Have a question about sizing, an order, or just want to say hello? Reach out through any of the channels below.'}
              </p>
            </header>

            <div className="contact-methods">
              
              {whatsappEnabled && <div className="contact-method-card contact-method-whatsapp">
                <div className="contact-method-icon">
                  <WhatsAppIcon className="w-5 h-5" />
                </div>
                <div className="contact-method-copy">
                  <span>{isRtl ? 'واتساب' : 'WHATSAPP'}</span>
                  <a
                    href={`https://wa.me/${internationalWhatsappUrl}`}
                    onClick={() => trackContact('whatsapp')}
                    target="_blank"
                    rel="noopener noreferrer"
                    dir="ltr"
                  >
                    {displayFormattedPhone}
                  </a>
                  <small>
                    {isRtl ? 'نرد عادةً خلال دقائق' : 'Fastest response · Usually within minutes'}
                  </small>
                </div>
              </div>}

              <a className="contact-method-card" href={`tel:${hotlineDigits}`} onClick={() => trackContact('phone')}>
                <div className="contact-method-icon"><Phone size={19} /></div>
                <div className="contact-method-copy">
                  <span>{isRtl ? 'اتصلي بنا' : 'CALL OUR TEAM'}</span>
                  <strong dir="ltr">{hotlinePhone}</strong>
                  <small>{isRtl ? 'اتصلي بنا إذا احتجتِ إلى مساعدة' : 'We would love to help'}</small>
                </div>
              </a>

              <div className="contact-method-card contact-location-card">
                <div className="contact-method-icon"><MapPin size={19} /></div>
                <div className="contact-method-copy">
                  <span>{isRtl ? 'الموقع' : 'LOCATION'}</span>
                  <strong>{isRtl ? 'مصر' : 'Egypt'}</strong>
                  <small>{isRtl ? 'نوصل إلى جميع المحافظات' : 'Shipping nationwide'}</small>
                </div>
              </div>

            </div>

            {whatsappEnabled && (
              <div className="pt-2">
                <a
                  href={`https://wa.me/${internationalWhatsappUrl}?text=${whatsappPrefillMessage}`}
                  onClick={() => trackContact('whatsapp')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="contact-whatsapp-cta group"
                  aria-label={isRtl ? 'محادثة مباشرة عبر واتساب' : 'Direct WhatsApp Chat'}
                >
                  <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                    <WhatsAppIcon className="w-6 h-6 text-white" />
                  </div>
                  <div className="flex-1 text-start">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[14px] tracking-wide text-white">
                        {isRtl ? 'راسلينا على واتساب' : 'Chat Directly on WhatsApp'}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/20 text-[10.5px] font-semibold text-white tracking-wider uppercase">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-pulse" />
                        <span>{isRtl ? 'متاحون الآن' : 'Online'}</span>
                      </span>
                    </div>
                    <small className="block text-white/85 text-[11.5px] font-normal mt-0.5">
                      {isRtl ? 'للاستفسار عن المنتجات والطلبات' : 'Fast response for styling advice & instant assistance'}
                    </small>
                  </div>
                  <ArrowUpRight size={19} className="shrink-0 text-white/80 group-hover:text-white group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                </a>
              </div>
            )}

          </div>

          <section className="contact-form-card">
            <header className="contact-form-heading">
              <span className="contact-kicker">{isRtl ? 'تواصلي معنا' : 'WE’RE LISTENING'}</span>
              <h2>
                {isRtl ? 'أرسلي لنا رسالة' : 'Send us a message'}
              </h2>
              <p>
                {isRtl ? 'الحقول المشار إليها بـ * مطلوبة' : 'Fields marked with * are required'}
              </p>
            </header>

            {/* Submission Status Message */}
            {statusMessage && (
              <div
                className={`contact-form-status ${
                  statusMessage.type === 'success'
                    ? 'is-success'
                    : 'is-error'
                }`}
              >
                {statusMessage.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                )}
                <span>{statusMessage.text}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              
              {/* Name & Email Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="contact-field-label">
                    {isRtl ? 'الاسم' : 'NAME'} <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={isRtl ? 'الاسم' : 'Your name'}
                    className="contact-field-input"
                  />
                </div>

                <div>
                  <label className="contact-field-label">
                    {isRtl ? 'البريد الإلكتروني (اختياري)' : 'EMAIL (OPTIONAL)'}
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="contact-field-input"
                  />
                </div>
              </div>

              {/* Mobile Number Row */}
              <div>
                <label className="contact-field-label">
                  {isRtl ? 'رقم الموبايل' : 'MOBILE NUMBER'} <span className="text-red-500">*</span>
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="01012345678"
                  className="contact-field-input"
                />
              </div>

              {/* Subject Row */}
              <div>
                <label className="contact-field-label">
                  {isRtl ? 'الموضوع' : 'SUBJECT'}
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder={isRtl ? 'مثال: استفسار عن طلب، تفاصيل التوصيل...' : 'e.g. Order inquiry, sizing question...'}
                  className="contact-field-input"
                />
              </div>

              {/* Message Row */}
              <div>
                <label className="contact-field-label">
                  {isRtl ? 'الرسالة' : 'MESSAGE'} <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={5}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={isRtl ? 'أخبرينا كيف يمكننا مساعدتك...' : 'Tell us how we can help...'}
                  className="contact-field-input contact-message-input"
                />
              </div>

              {/* Submit Button */}
              <div className="contact-submit-wrap">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="contact-submit-button"
                >
                  {isSubmitting
                    ? (isRtl ? 'جاري الإرسال...' : 'Sending Message...')
                    : (isRtl ? 'إرسال الرسالة' : 'Send Message')}
                </button>
              </div>

            </form>
          </section>

        </div>

      </div>
    </main>
  );
}
