import React from 'react';
import type { Metadata } from 'next';
import { prisma } from '@/lib/prisma';
import { ContactClient } from '@/components/contact/ContactClient';

export const metadata: Metadata = {
  title: 'Client Concierge & Contact | ORLINA',
  description: 'Connect with the ORLINA concierge team in Cairo, Egypt. Call 01271188308 or chat on WhatsApp.',
};

// Static, cached for a day; saving the contact details in Content refreshes it at once.
export const revalidate = 86400;

export default async function ContactPage() {
  const settingsRecords = await prisma.siteSetting.findMany({ where: { NOT: { key: { startsWith: 'promotion:' } } } });
  const settings = settingsRecords.reduce((acc, s) => {
    acc[s.key] = s.value;
    return acc;
  }, {} as Record<string, string>);

  const hotlinePhone = settings.concierge_phone || settings.social_whatsapp_number || '01271188308';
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
