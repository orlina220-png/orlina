import React from 'react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { ContactMessagesClient } from '@/components/admin/ContactMessagesClient';

export const metadata: Metadata = {
  title: 'Customer Inquiries & Messages',
};

export const dynamic = 'force-dynamic';

export default async function AdminContactPage() {
  if (!await getAdminSession()) redirect('/admin/login');

  const [messages, unreadCount] = await Promise.all([
    prisma.contactMessage.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200,
    }),
    prisma.contactMessage.count({
      where: { isRead: false },
    }),
  ]);

  return (
    <ContactMessagesClient
      initialMessages={messages}
      initialUnreadCount={unreadCount}
    />
  );
}
