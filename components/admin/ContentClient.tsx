'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import {
  Sliders,
  Save,
  CheckCircle2,
  Eye,
  EyeOff,
  Phone,
  Share2,
  ArrowUp,
  ArrowDown,
  Plus,
  Trash2,
  Upload,
  Loader2,
} from 'lucide-react';
import { InstagramIcon, FacebookIcon, TikTokIcon, WhatsAppIcon } from '@/components/ui/SocialIcons';
import { useConfirm } from '@/components/ui/LuxuryConfirmModal';
import { isVideoMediaUrl } from '@/lib/media';

interface HeroSlide {
  id: string;
  titleEn: string;
  titleAr: string;
  subtitleEn?: string | null;
  subtitleAr?: string | null;
  desktopImageUrl: string;
  ctaTextEn?: string | null;
  ctaTextAr?: string | null;
  ctaLink?: string | null;
  displayOrder: number;
  isActive: boolean;
}

interface ContentClientProps {
  slides: HeroSlide[];
  initialSettings?: Record<string, string>;
}

export function ContentClient({ slides: initialSlides, initialSettings = {} }: ContentClientProps) {
  const router = useRouter();
  const { confirm, alert } = useConfirm();
  const [slides, setSlides] = useState<HeroSlide[]>(initialSlides);
  const [settings, setSettings] = useState<Record<string, string>>({
    social_whatsapp_number: initialSettings.social_whatsapp_number || '01271188308',
    social_whatsapp_enabled: initialSettings.social_whatsapp_enabled ?? 'true',
    social_instagram_url: initialSettings.social_instagram_url || '',
    social_instagram_enabled: initialSettings.social_instagram_enabled ?? 'true',
    social_facebook_url: initialSettings.social_facebook_url || '',
    social_facebook_enabled: initialSettings.social_facebook_enabled ?? 'true',
    social_tiktok_url: initialSettings.social_tiktok_url || '',
    social_tiktok_enabled: initialSettings.social_tiktok_enabled ?? 'true',
    concierge_phone: initialSettings.concierge_phone || '01271188308',
    ...initialSettings,
  });

  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [uploadingSlideId, setUploadingSlideId] = useState<string | null>(null);

  const handleUploadSlideImage = async (slideId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSlideId(slideId);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/admin/media/upload', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to upload slide image');
      if (data.url) {
        handleSlideChange(slideId, 'desktopImageUrl', data.url);
      }
    } catch (err: unknown) {
      await alert({
        title: 'Upload Failed',
        message: err instanceof Error ? err.message : 'Upload failed',
        type: 'danger',
      });
    } finally {
      setUploadingSlideId(null);
      e.target.value = '';
    }
  };

  const handleSlideChange = <K extends keyof HeroSlide>(id: string, field: K, value: HeroSlide[K]) => {
    setSlides((prev) =>
      prev.map((s) => (s.id === id ? { ...s, [field]: value } : s))
    );
  };

  const moveSlide = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= slides.length) return;
    const updated = [...slides];
    const temp = updated[index];
    updated[index] = updated[targetIndex];
    updated[targetIndex] = temp;
    // Automatically renumber displayOrder based on array position
    updated.forEach((s, idx) => {
      s.displayOrder = idx;
    });
    setSlides(updated);
  };

  const handleAddSlide = () => {
    const newSlide: HeroSlide = {
      id: `new-${Date.now()}`,
      titleEn: 'A little romance.\nEvery day.',
      titleAr: 'حقائب لكل يوم.',
      subtitleEn: 'For the moments that become your story. Beautiful bags with a character all their own.',
      subtitleAr: 'تصفحي حقائب بتصاميم وألوان مختلفة.',
      desktopImageUrl: '/brand/rose-reverie-v2.webp',
      ctaTextEn: 'Discover the collection',
      ctaTextAr: 'تسوقي الحقائب',
      ctaLink: '/shop',
      displayOrder: slides.length,
      isActive: true,
    };
    setSlides((prev) => [...prev, newSlide]);
  };

  const handleDeleteSlide = async (id: string) => {
    if (slides.length <= 1) {
      await alert({
        title: 'Showcase Requirement',
        message: 'At least one hero slide must remain in the boutique showcase.',
        type: 'warning',
      });
      return;
    }
    const confirmed = await confirm({
      title: 'Delete Hero Slide?',
      message: 'Are you sure you want to delete this hero slide from the homepage showcase?\nThis action cannot be undone.',
      confirmText: 'Delete Slide',
      cancelText: 'Cancel',
      type: 'danger',
    });
    if (confirmed) {
      const filtered = slides.filter((s) => s.id !== id);
      filtered.forEach((s, idx) => {
        s.displayOrder = idx;
      });
      setSlides(filtered);
    }
  };

  const handleSettingChange = (key: string, value: string) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  const handleToggleSetting = (key: string) => {
    setSettings((prev) => {
      const current = prev[key] === 'true';
      return { ...prev, [key]: current ? 'false' : 'true' };
    });
  };

  const handleSave = async () => {
    setIsSaving(true);
    setSaveSuccess(false);
    try {
      const res = await fetch('/api/admin/content', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slides, settings }),
      });
      if (!res.ok) throw new Error('Failed to update content and settings');
      setSaveSuccess(true);
      router.refresh();
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err: unknown) {
      await alert({
        title: 'Update Error',
        message: err instanceof Error ? err.message : 'Error updating content',
        type: 'danger',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-10 max-w-7xl mx-auto font-sans pb-20">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-lg border border-[#E9D9DE] shadow-boutique">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#A56A78]">
            Storefront Presentation & Channels
          </span>
          <h1 className="font-serif text-3xl font-bold text-[#532735]">
            Visual Content & Social Media Hub
          </h1>
          <p className="text-xs text-gray-500 mt-1">
            Manage homepage cinematic hero slides, social media links ON/OFF, WhatsApp hotline, and boutique concierge channels.
          </p>
        </div>

        <button
          onClick={handleSave}
          disabled={isSaving}
          className="flex items-center justify-center gap-2 px-7 py-3 rounded-full bg-[#532735] text-[#FCF7F8] text-xs font-bold hover:bg-[#A56A78] hover:text-[#532735] shadow-md transition-all disabled:opacity-50"
        >
          {saveSuccess ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-green-300" />
              <span>Saved Successfully!</span>
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              <span>{isSaving ? 'Saving Changes...' : 'Save All Changes'}</span>
            </>
          )}
        </button>
      </div>

      {/* SECTION 1: Social Media & Concierge Controls (User Requirement) */}
      <div className="bg-white p-6 sm:p-8 rounded-lg border border-[#E9D9DE] shadow-boutique space-y-6">
        <div className="flex items-center justify-between border-b border-[#E9D9DE] pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#532735]/5 flex items-center justify-center text-[#532735]">
              <Share2 className="w-5 h-5 text-[#A56A78]" />
            </div>
            <div>
              <h2 className="font-serif text-xl font-bold text-[#532735]">
                Social Media Channels & Official Hotline
              </h2>
              <p className="text-xs text-gray-500">
                Turn individual channels ON or OFF. Disabled platforms are automatically hidden from the storefront footer, contact page, and floating widget.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          
          {/* WhatsApp Direct Chat */}
          <div className={`p-5 rounded-lg border transition-all ${
            settings.social_whatsapp_enabled === 'true'
              ? 'bg-green-50/40 border-green-200'
              : 'bg-gray-50 border-gray-200 opacity-70'
          }`}>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-green-600 text-white flex items-center justify-center shadow-sm">
                  <WhatsAppIcon className="w-4 h-4" />
                </div>
                <div>
                  <strong className="block text-sm text-[#532735]">WhatsApp Hotline & Concierge</strong>
                  <span className="text-[11px] text-gray-500">Opens instant chat on web & mobile</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleToggleSetting('social_whatsapp_enabled')}
                className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
                  settings.social_whatsapp_enabled === 'true'
                    ? 'bg-green-600 text-white shadow-sm'
                    : 'bg-gray-200 text-gray-600'
                }`}
              >
                {settings.social_whatsapp_enabled === 'true' ? 'Active (ON)' : 'Disabled (OFF)'}
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                WhatsApp Egyptian Mobile Number:
              </label>
              <input
                type="text"
                value={settings.social_whatsapp_number || ''}
                onChange={(e) => handleSettingChange('social_whatsapp_number', e.target.value)}
                placeholder="01271188308"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E9D9DE] text-xs font-mono bg-white focus:outline-none focus:border-[#A56A78]"
              />
              <span className="text-[10px] text-gray-500 mt-1 block">
                Official boutique number: <strong>01271188308</strong> (formatted internationally as 201271188308)
              </span>
            </div>
          </div>

          {/* Instagram Channel */}
          <div className={`p-5 rounded-lg border transition-all ${
            settings.social_instagram_enabled === 'true'
              ? 'bg-pink-50/40 border-pink-200'
              : 'bg-gray-50 border-gray-200 opacity-70'
          }`}>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-amber-500 via-pink-600 to-purple-600 text-white flex items-center justify-center shadow-sm">
                  <InstagramIcon className="w-4 h-4" />
                </div>
                <div>
                  <strong className="block text-sm text-[#532735]">Instagram Boutique</strong>
                  <span className="text-[11px] text-gray-500">Showcase handbag reels & stories</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleToggleSetting('social_instagram_enabled')}
                className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
                  settings.social_instagram_enabled === 'true'
                    ? 'bg-pink-600 text-white shadow-sm'
                    : 'bg-gray-200 text-gray-600'
                }`}
              >
                {settings.social_instagram_enabled === 'true' ? 'Active (ON)' : 'Disabled (OFF)'}
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Instagram Profile URL:
              </label>
              <input
                type="text"
                value={settings.social_instagram_url || ''}
                onChange={(e) => handleSettingChange('social_instagram_url', e.target.value)}
                placeholder="https://instagram.com/orlina_luxury"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E9D9DE] text-xs font-mono bg-white focus:outline-none focus:border-[#A56A78]"
              />
            </div>
          </div>

          {/* Facebook Official Page */}
          <div className={`p-5 rounded-lg border transition-all ${
            settings.social_facebook_enabled === 'true'
              ? 'bg-blue-50/40 border-blue-200'
              : 'bg-gray-50 border-gray-200 opacity-70'
          }`}>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-blue-600 text-white flex items-center justify-center shadow-sm">
                  <FacebookIcon className="w-4 h-4" />
                </div>
                <div>
                  <strong className="block text-sm text-[#532735]">Facebook Page</strong>
                  <span className="text-[11px] text-gray-500">Official luxury handbag brand page</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleToggleSetting('social_facebook_enabled')}
                className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
                  settings.social_facebook_enabled === 'true'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'bg-gray-200 text-gray-600'
                }`}
              >
                {settings.social_facebook_enabled === 'true' ? 'Active (ON)' : 'Disabled (OFF)'}
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Facebook Page URL:
              </label>
              <input
                type="text"
                value={settings.social_facebook_url || ''}
                onChange={(e) => handleSettingChange('social_facebook_url', e.target.value)}
                placeholder="https://facebook.com/orlinaluxury"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E9D9DE] text-xs font-mono bg-white focus:outline-none focus:border-[#A56A78]"
              />
            </div>
          </div>

          {/* TikTok Channel */}
          <div className={`p-5 rounded-lg border transition-all ${
            settings.social_tiktok_enabled === 'true'
              ? 'bg-slate-50 border-slate-300'
              : 'bg-gray-50 border-gray-200 opacity-70'
          }`}>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-black text-white flex items-center justify-center shadow-sm">
                  <TikTokIcon className="w-4 h-4 text-[#A56A78]" />
                </div>
                <div>
                  <strong className="block text-sm text-[#532735]">TikTok Channel</strong>
                  <span className="text-[11px] text-gray-500">Handbag styling videos & unboxings</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleToggleSetting('social_tiktok_enabled')}
                className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
                  settings.social_tiktok_enabled === 'true'
                    ? 'bg-black text-white shadow-sm'
                    : 'bg-gray-200 text-gray-600'
                }`}
              >
                {settings.social_tiktok_enabled === 'true' ? 'Active (ON)' : 'Disabled (OFF)'}
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                TikTok Profile URL:
              </label>
              <input
                type="text"
                value={settings.social_tiktok_url || ''}
                onChange={(e) => handleSettingChange('social_tiktok_url', e.target.value)}
                placeholder="https://tiktok.com/@orlina_eg"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E9D9DE] text-xs font-mono bg-white focus:outline-none focus:border-[#A56A78]"
              />
            </div>
          </div>

        </div>

        {/* Direct Telephone Concierge */}
        <div className="pt-6 border-t border-[#E9D9DE] grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div>
            <label className="block text-xs font-bold text-[#532735] mb-1 flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-[#A56A78]" />
              <span>Telephone Concierge (Displayed on Contact & Footer)</span>
            </label>
            <input
              type="text"
              value={settings.concierge_phone || ''}
              onChange={(e) => handleSettingChange('concierge_phone', e.target.value)}
              placeholder="01271188308"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E9D9DE] text-xs font-mono bg-white focus:outline-none focus:border-[#A56A78]"
            />
          </div>

        </div>
      </div>

      {/* SECTION 2: Hero Carousel Slides Editor with Reorder, Add, and Delete */}
      <div className="bg-white p-6 sm:p-8 rounded-lg border border-[#E9D9DE] shadow-boutique space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E9D9DE] pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#532735]/5 flex items-center justify-center text-[#532735]">
              <Sliders className="w-5 h-5 text-[#A56A78]" />
            </div>
            <div>
              <h2 className="font-serif text-xl font-bold text-[#532735]">
                Cinematic Hero Carousel Slides
              </h2>
              <p className="text-xs text-gray-500">
                Choose the images and words customers see first, then arrange the slides in order.
              </p>
              <span className="hero-slide-count">
                {slides.filter((slide) => slide.isActive).length} visible · {slides.length} total
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleAddSlide}
            className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#532735] text-[#FCF7F8] text-xs font-bold hover:bg-[#A56A78] hover:text-[#532735] transition-all shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Add New Slide</span>
          </button>
        </div>

        <div className="space-y-6">
          {slides.map((slide, index) => (
            <div
              key={slide.id}
              className={`hero-slide-card ${slide.isActive ? '' : 'is-hidden'}`}
            >
              {/* Slide Card Header with Reordering and Delete */}
              <div className="hero-slide-card-header">
                <div className="hero-slide-heading">
                  <span className="hero-slide-number">{String(index + 1).padStart(2, '0')}</span>
                  <div>
                    <strong>Hero slide</strong>
                    <span>{slide.isActive ? 'Visible on homepage' : 'Hidden from homepage'}</span>
                  </div>
                </div>

                <div className="hero-slide-actions">
                  {/* Move Up */}
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => moveSlide(index, 'up')}
                    className="hero-slide-order-button"
                    aria-label={`Move slide ${index + 1} up`}
                    title="Move up"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>

                  {/* Move Down */}
                  <button
                    type="button"
                    disabled={index === slides.length - 1}
                    onClick={() => moveSlide(index, 'down')}
                    className="hero-slide-order-button"
                    aria-label={`Move slide ${index + 1} down`}
                    title="Move down"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>

                  {/* Delete Slide */}
                  <button
                    type="button"
                    onClick={() => handleDeleteSlide(slide.id)}
                    className="hero-slide-delete"
                    title="Delete slide"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>

              <div className="hero-slide-card-body">
                
                {/* Slide Image Preview & Presets */}
                <div className="hero-slide-media">
                  <div className="hero-slide-preview">
                    {isVideoMediaUrl(slide.desktopImageUrl) ? <video src={slide.desktopImageUrl} muted loop autoPlay playsInline className="absolute inset-0 h-full w-full object-cover" /> : <Image
                      src={slide.desktopImageUrl || '/brand/rose-reverie-v2.webp'}
                      alt={slide.titleEn || 'Slide preview'}
                      fill
                      sizes="(max-width: 767px) 100vw, 360px"
                      className="object-cover"
                    />}
                    <span className="hero-slide-preview-label">Storefront image</span>
                    {uploadingSlideId === slide.id && (
                      <div className="absolute inset-0 bg-black/60 flex flex-col items-center justify-center text-white text-xs gap-2">
                        <Loader2 className="w-6 h-6 animate-spin text-[#E9D9DE]" />
                        <span>Uploading media...</span>
                        <span className="slide-upload-meter" aria-hidden="true"><i /></span>
                      </div>
                    )}
                  </div>

                  {/* Direct Image Upload Button */}
                  <div>
                    <label className="flex items-center justify-center gap-2 w-full py-2 px-3 rounded-lg border border-[#532735] bg-[#532735]/5 hover:bg-[#532735] text-[#532735] hover:text-[#FCF7F8] text-xs font-semibold cursor-pointer transition-all">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingSlideId === slide.id ? 'Uploading...' : 'Upload a new image or video'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm,video/quicktime"
                        disabled={uploadingSlideId === slide.id}
                        onChange={(e) => handleUploadSlideImage(slide.id, e)}
                        className="hidden"
                      />
                    </label>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#532735] mb-1">
                      Image URL or path
                    </label>
                    <input
                      type="text"
                      value={slide.desktopImageUrl}
                      onChange={(e) => handleSlideChange(slide.id, 'desktopImageUrl', e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-[#E9D9DE] text-[11px] font-mono bg-white focus:outline-none focus:border-[#A56A78]"
                    />
                  </div>

                  {/* Brand Presets */}
                  <div className="hero-slide-presets">
                    <span>
                      Or choose a brand image
                    </span>
                    <div className="hero-slide-preset-list">
                      <button
                        type="button"
                        onClick={() => handleSlideChange(slide.id, 'desktopImageUrl', '/brand/rose-reverie-v2.webp')}
                        className={`hero-slide-preset ${slide.desktopImageUrl === '/brand/rose-reverie-v2.webp' ? 'is-selected' : ''}`}
                        aria-pressed={slide.desktopImageUrl === '/brand/rose-reverie-v2.webp'}
                      >
                        <span className="hero-slide-preset-image">
                          <Image src="/brand/rose-reverie-v2.webp" alt="" fill sizes="72px" />
                        </span>
                        <span>Rose Reverie</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSlideChange(slide.id, 'desktopImageUrl', '/brand/poetry-in-details-v2.webp')}
                        className={`hero-slide-preset ${slide.desktopImageUrl === '/brand/poetry-in-details-v2.webp' ? 'is-selected' : ''}`}
                        aria-pressed={slide.desktopImageUrl === '/brand/poetry-in-details-v2.webp'}
                      >
                        <span className="hero-slide-preset-image">
                          <Image src="/brand/poetry-in-details-v2.webp" alt="" fill sizes="72px" />
                        </span>
                        <span>Poetry in Details</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Slide Text Fields */}
                <div className="hero-slide-fields text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block font-bold text-[#532735]">Headline (English)</label>
                        <span className="text-[10px] text-gray-500">Enter for line 2 (italic)</span>
                      </div>
                      <textarea
                        rows={2}
                        value={slide.titleEn}
                        onChange={(e) => handleSlideChange(slide.id, 'titleEn', e.target.value)}
                        placeholder="Line 1&#10;Line 2 (Italic)"
                        className="w-full px-3.5 py-2 rounded-xl border border-[#E9D9DE] text-xs bg-white focus:outline-none focus:border-[#A56A78] resize-none"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block font-bold text-[#532735]">Headline (Arabic)</label>
                        <span className="text-[10px] text-gray-500">سطر جديد للخط المائل</span>
                      </div>
                      <textarea
                        rows={2}
                        dir="rtl"
                        value={slide.titleAr}
                        onChange={(e) => handleSlideChange(slide.id, 'titleAr', e.target.value)}
                        placeholder="سطر 1&#10;سطر 2 (مائل)"
                        className="w-full px-3.5 py-2 rounded-xl border border-[#E9D9DE] text-xs bg-white focus:outline-none focus:border-[#A56A78] resize-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-bold text-[#532735] mb-1">Subtext (English)</label>
                      <input
                        type="text"
                        value={slide.subtitleEn || ''}
                        onChange={(e) => handleSlideChange(slide.id, 'subtitleEn', e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl border border-[#E9D9DE] text-xs bg-white focus:outline-none focus:border-[#A56A78]"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#532735] mb-1">Subtext (Arabic)</label>
                      <input
                        type="text"
                        dir="rtl"
                        value={slide.subtitleAr || ''}
                        onChange={(e) => handleSlideChange(slide.id, 'subtitleAr', e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl border border-[#E9D9DE] text-xs bg-white focus:outline-none focus:border-[#A56A78]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center pt-2">
                    <div>
                      <label className="block font-bold text-[#532735] mb-1">CTA Destination Link</label>
                      <input
                        type="text"
                        value={slide.ctaLink || '/shop'}
                        onChange={(e) => handleSlideChange(slide.id, 'ctaLink', e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl border border-[#E9D9DE] text-xs font-mono bg-white focus:outline-none focus:border-[#A56A78]"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-[#532735] mb-1">CTA Button Text (EN)</label>
                      <input
                        type="text"
                        value={slide.ctaTextEn || 'Shop Now'}
                        onChange={(e) => handleSlideChange(slide.id, 'ctaTextEn', e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl border border-[#E9D9DE] text-xs bg-white focus:outline-none focus:border-[#A56A78]"
                      />
                    </div>

                    <div className="pt-4">
                      <button
                        type="button"
                        onClick={() => handleSlideChange(slide.id, 'isActive', !slide.isActive)}
                        className={`hero-slide-visibility ${slide.isActive ? 'is-visible' : ''}`}
                        aria-pressed={slide.isActive}
                      >
                        {slide.isActive ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        <span>{slide.isActive ? 'Active on Homepage' : 'Hidden from Store'}</span>
                      </button>
                    </div>
                  </div>

                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Bottom Add Slide Button */}
        <div className="pt-4 border-t border-[#E9D9DE] flex justify-center">
          <button
            type="button"
            onClick={handleAddSlide}
            className="flex items-center gap-2 px-8 py-3 rounded-full border-2 border-dashed border-[#532735]/40 hover:border-[#532735] text-[#532735] font-bold text-xs hover:bg-[#532735]/5 transition-all"
          >
            <Plus className="w-4 h-4 text-[#A56A78]" />
            <span>+ Add Another Hero Slide</span>
          </button>
        </div>
      </div>

    </div>
  );
}
