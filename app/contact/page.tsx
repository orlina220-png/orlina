import React from 'react';
import type { Metadata } from 'next';
import { connection } from 'next/server';
import { getStoreSettings } from '@/lib/store-settings';
import { ContactClient } from '@/components/contact/ContactClient';

export const metadata: Metadata = {
  title: 'Client Concierge & Contact | ORLINA',
  description: 'Connect with the ORLINA concierge team in Cairo, Egypt. Call 01271188308 or chat on WhatsApp.',
};

// Static, cached for a day; saving the contact details in Content refreshes it at once.
export const revalidate = 86400;

export default async function ContactPage() {
  if (process.env.ORLINA_PAGES_PRODUCTION === '1') await connection();
  const { contact: settings, hotline: hotlinePhone } = await getStoreSettings();
  const whatsappNumber = settings.social_whatsapp_number || '01271188308';
  const whatsappEnabled = settings.social_whatsapp_enabled !== 'false';

  return (
    <ContactClient
      hotlinePhone={hotlinePhone}
      whatsappNumber={whatsappNumber}
      whatsappEnabled={whatsappEnabled}
    />
  );
}
