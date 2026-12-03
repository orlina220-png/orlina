'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  MessageSquare,
  Search,
  Phone,
  CheckCircle2,
  Trash2,
  Clock,
  User,
  Sparkles,
  CheckCheck,
  Eye,
  EyeOff,
} from 'lucide-react';
import { WhatsAppIcon } from '@/components/ui/SocialIcons';
import { useConfirm } from '@/components/ui/LuxuryConfirmModal';

export interface ContactMessageRecord {
  id: string;
  name: string | null;
  phone: string;
  email: string;
  subject: string;
  message: string;
  isRead: boolean;
  createdAt: string | Date;
}

interface ContactMessagesClientProps {
  initialMessages: ContactMessageRecord[];
  initialUnreadCount: number;
}

export function ContactMessagesClient({
  initialMessages,
  initialUnreadCount,
}: ContactMessagesClientProps) {
  const router = useRouter();
  const { confirm, alert } = useConfirm();
  const [messages, setMessages] = useState<ContactMessageRecord[]>(initialMessages);
  const [unreadCount, setUnreadCount] = useState<number>(initialUnreadCount);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'ALL' | 'UNREAD' | 'READ'>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (text: string) => {
    setToastMessage(text);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleToggleRead = async (id: string, currentStatus: boolean) => {
    setBusyId(id);
    const newStatus = !currentStatus;
    try {
      const res = await fetch('/api/admin/contact', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, isRead: newStatus }),
      });
      if (!res.ok) throw new Error('Could not update message.');

      setMessages((prev) =>
        prev.map((msg) => (msg.id === id ? { ...msg, isRead: newStatus } : msg))
      );
      setUnreadCount((prev) => Math.max(0, prev + (newStatus ? -1 : 1)));
      showToast(newStatus ? 'Message marked as read' : 'Message marked as unread');
      router.refresh();
    } catch (err: unknown) {
      await alert({
        title: 'Error',
        message: err instanceof Error ? err.message : 'Failed to update message',
        type: 'danger',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      const res = await fetch('/api/admin/contact', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ markAllRead: true }),
      });
      if (!res.ok) throw new Error('Could not mark all as read.');

      setMessages((prev) => prev.map((msg) => ({ ...msg, isRead: true })));
      setUnreadCount(0);
      showToast('All messages marked as read');
      router.refresh();
    } catch (err: unknown) {
      await alert({
        title: 'Error',
        message: err instanceof Error ? err.message : 'Failed to update messages',
        type: 'danger',
      });
    }
  };

  const handleDelete = async (id: string, customerName: string | null) => {
    const confirmed = await confirm({
      title: 'Delete Message?',
      message: `Are you sure you want to permanently delete the message from ${customerName || 'this customer'}?\nThis cannot be undone.`,
      confirmText: 'Delete Message',
      cancelText: 'Cancel',
      type: 'danger',
    });
    if (!confirmed) return;
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/contact?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Could not delete message.');

      const target = messages.find((m) => m.id === id);
      setMessages((prev) => prev.filter((msg) => msg.id !== id));
      if (target && !target.isRead) {
        setUnreadCount((prev) => Math.max(0, prev - 1));
      }
      showToast('Message deleted');
      router.refresh();
    } catch (err: unknown) {
      await alert({
        title: 'Error',
        message: err instanceof Error ? err.message : 'Failed to delete message',
        type: 'danger',
      });
    } finally {
      setBusyId(null);
    }
  };

  const getWhatsAppHref = (phone: string, customerName: string | null) => {
    let clean = phone.replace(/[^0-9]/g, '');
    if (clean.startsWith('0')) clean = clean.substring(1);
    if (!clean.startsWith('20')) clean = `20${clean}`;
    const prefill = encodeURIComponent(
      `Hello ${customerName || ''}, thank you for reaching out to ORLINA. How can we assist you today?`
    );
    return `https://wa.me/${clean}?text=${prefill}`;
  };

  const formatDate = (dateVal: string | Date) => {
    const d = new Date(dateVal);
    const day = new Intl.DateTimeFormat('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'Africa/Cairo',
    }).format(d);
    const time = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Africa/Cairo',
    }).format(d);
    return `${day} · ${time}`;
  };

  // Filter and search
  const filteredMessages = messages.filter((msg) => {
    if (filter === 'UNREAD' && msg.isRead) return false;
    if (filter === 'READ' && !msg.isRead) return false;

    if (!search.trim()) return true;
    const term = search.toLowerCase();
    return (
      (msg.name && msg.name.toLowerCase().includes(term)) ||
      msg.phone.includes(term) ||
      msg.subject.toLowerCase().includes(term) ||
      msg.message.toLowerCase().includes(term)
    );
  });

  return (
    <div className="space-y-6 pb-12 max-w-7xl mx-auto">
      {/* Toast */}
      {toastMessage && (
        <div className="fixed top-20 right-6 z-50 bg-[#532735] text-white px-5 py-3 rounded-xl shadow-2xl flex items-center gap-3 text-xs font-semibold border border-[#A56A78] animate-in fade-in slide-in-from-top-4">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header */}
      <header className="workspace-page-heading flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-[#A56A78]">
            CLIENT CONCIERGE & INQUIRIES
          </span>
          <h1 className="font-serif text-3xl font-bold text-[#532735]">
            Customer messages
          </h1>
          <p className="text-xs text-gray-500 mt-1">
            Review inquiries submitted through the Contact Us page and reply directly via WhatsApp or phone call.
          </p>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            onClick={handleMarkAllRead}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full border border-[#A56A78] text-[#532735] hover:bg-[#532735] hover:text-white transition-all text-xs font-semibold bg-white shadow-xs"
          >
            <CheckCheck size={16} />
            <span>Mark all read</span>
          </button>
        )}
      </header>

      {/* KPI Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl border border-[#E9D9DE] bg-white shadow-xs flex items-center justify-between">
          <div>
            <span className="block text-[11px] font-bold uppercase tracking-wider text-[#80606B]">
              Total Messages
            </span>
            <strong className="text-2xl font-bold text-[#532735] mt-1 block">
              {messages.length}
            </strong>
            <small className="text-[11px] text-gray-500">From the website contact form</small>
          </div>
          <div className="w-11 h-11 rounded-xl bg-[#F4E8EC] text-[#532735] flex items-center justify-center">
            <MessageSquare size={20} />
          </div>
        </div>

        <div className="p-5 rounded-2xl border border-[#E9D9DE] bg-white shadow-xs flex items-center justify-between">
          <div>
            <span className="block text-[11px] font-bold uppercase tracking-wider text-[#A56A78]">
              Unread Inquiries
            </span>
            <strong className="text-2xl font-bold text-[#A56A78] mt-1 block">
              {unreadCount}
            </strong>
            <small className="text-[11px] text-gray-500">
              {unreadCount === 0 ? 'All caught up' : 'Awaiting your attention'}
            </small>
          </div>
          <div className="w-11 h-11 rounded-xl bg-[#FCF7F8] text-[#A56A78] border border-[#A56A78]/30 flex items-center justify-center">
            <Sparkles size={20} />
          </div>
        </div>

        <div className="p-5 rounded-2xl border border-[#E9D9DE] bg-white shadow-xs flex items-center justify-between">
          <div>
            <span className="block text-[11px] font-bold uppercase tracking-wider text-[#80606B]">
              Handled & Replied
            </span>
            <strong className="text-2xl font-bold text-[#532735] mt-1 block">
              {messages.length - unreadCount}
            </strong>
            <small className="text-[11px] text-gray-500">Archived inquiries</small>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <CheckCircle2 size={20} />
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="p-4 rounded-2xl border border-[#E9D9DE] bg-white shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
        {/* Search */}
        <div className="relative w-full sm:w-80">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, phone, message…"
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-[#E9D9DE] text-xs bg-[#FCF7F8] focus:bg-white focus:outline-none focus:border-[#A56A78] text-[#532735]"
          />
        </div>

        {/* Status Filters */}
        <div className="flex items-center gap-1.5 w-full sm:w-auto">
          {(['ALL', 'UNREAD', 'READ'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilter(st)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                filter === st
                  ? 'bg-[#532735] text-white shadow-xs'
                  : 'bg-[#FCF7F8] text-[#63404D] hover:bg-[#F4E8EC]'
              }`}
            >
              {st === 'ALL' ? `All (${messages.length})` : st === 'UNREAD' ? `Unread (${unreadCount})` : 'Read'}
            </button>
          ))}
        </div>
      </div>

      {/* Messages List */}
      {filteredMessages.length === 0 ? (
        <div className="p-16 rounded-2xl border border-[#E9D9DE] bg-white text-center space-y-3 shadow-xs">
          <div className="w-14 h-14 rounded-full bg-[#F4E8EC] text-[#532735] flex items-center justify-center mx-auto">
            <MessageSquare size={24} />
          </div>
          <h2 className="font-serif text-xl font-bold text-[#532735]">
            {search ? 'No matching inquiries found' : 'No customer messages yet'}
          </h2>
          <p className="text-xs text-gray-500 max-w-sm mx-auto">
            {search
              ? 'Try searching with another keyword or customer phone number.'
              : 'When visitors send inquiries through the Contact Us page, their messages will appear here.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredMessages.map((msg) => (
            <article
              key={msg.id}
              className={`p-5 sm:p-6 rounded-2xl border transition-all bg-white shadow-xs ${
                !msg.isRead
                  ? 'border-[#A56A78] ring-1 ring-[#A56A78]/30 bg-gradient-to-r from-white via-white to-[#FDF5F8]'
                  : 'border-[#E9D9DE] opacity-90 hover:opacity-100'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-[#F4E8EC]">
                {/* Customer Details */}
                <div className="flex items-start gap-3.5">
                  <div
                    className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 font-bold text-sm ${
                      !msg.isRead
                        ? 'bg-[#532735] text-white shadow-sm'
                        : 'bg-[#F4E8EC] text-[#532735]'
                    }`}
                  >
                    {msg.name ? msg.name.charAt(0).toUpperCase() : <User size={18} />}
                  </div>

                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <strong className="text-sm font-bold text-[#532735]">
                        {msg.name || 'Valued Customer'}
                      </strong>
                      {!msg.isRead && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#A56A78] text-white text-[10px] font-bold tracking-wider uppercase">
                          <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                          <span>NEW</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 text-xs text-gray-600 mt-1 flex-wrap">
                      <span className="font-mono font-medium text-[#532735]" dir="ltr">
                        {msg.phone}
                      </span>
                      {msg.email && !msg.email.includes('@client.orlina-eg.com') && (
                        <>
                          <span className="text-gray-300">·</span>
                          <span className="text-gray-500">{msg.email}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Date & Quick Reply Tools */}
                <div className="flex items-center gap-2 flex-wrap sm:justify-end">
                  <div className="flex items-center gap-1.5 text-[11px] text-gray-400 mr-2">
                    <Clock size={13} />
                    <span>{formatDate(msg.createdAt)}</span>
                  </div>

                  {/* Direct WhatsApp Action */}
                  <a
                    href={getWhatsAppHref(msg.phone, msg.name)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs transition-colors"
                    title="Open WhatsApp chat with prefilled greeting"
                  >
                    <WhatsAppIcon className="w-3.5 h-3.5 text-white" />
                    <span>WhatsApp</span>
                  </a>

                  {/* Direct Call Action */}
                  <a
                    href={`tel:${msg.phone}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#532735] hover:bg-[#6c3345] text-white text-xs font-semibold shadow-xs transition-colors"
                    title="Call customer directly"
                  >
                    <Phone size={13} />
                    <span>Call</span>
                  </a>
                </div>
              </div>

              {/* Message Content */}
              <div className="pt-4 space-y-2">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#A56A78]">
                    Subject:
                  </span>
                  <h3 className="text-sm font-semibold text-[#532735]">
                    {msg.subject}
                  </h3>
                </div>

                <div className="p-3.5 rounded-xl bg-[#FCF7F8] border border-[#E9D9DE]/60 text-xs text-gray-800 leading-relaxed whitespace-pre-wrap font-sans">
                  {msg.message}
                </div>
              </div>

              {/* Card Footer Actions */}
              <div className="pt-3.5 mt-3.5 border-t border-[#F4E8EC] flex items-center justify-between text-xs">
                <button
                  type="button"
                  disabled={busyId === msg.id}
                  onClick={() => handleToggleRead(msg.id, msg.isRead)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#80606B] hover:text-[#532735] transition-colors"
                >
                  {msg.isRead ? (
                    <>
                      <EyeOff size={14} />
                      <span>Mark as unread</span>
                    </>
                  ) : (
                    <>
                      <Eye size={14} />
                      <span>Mark as read</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={busyId === msg.id}
                  onClick={() => handleDelete(msg.id, msg.name)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-800 transition-colors"
                >
                  <Trash2 size={14} />
                  <span>Delete</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
