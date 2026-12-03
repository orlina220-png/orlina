'use client';

import { BadgeDollarSign, CheckCircle2, Clock3, PackageCheck, RotateCcw, Truck, XCircle } from 'lucide-react';
import { ORDER_STATUSES } from '@/lib/order-editor';
import { AdminSelect, type AdminSelectOption } from './AdminSelect';

const presentation = {
  PENDING: { label: 'Pending', description: 'Awaiting review', Icon: Clock3 },
  CONFIRMED: { label: 'Confirmed', description: 'Verified and ready to dispatch', Icon: CheckCircle2 },
  SHIPPED: { label: 'Shipped', description: 'On the way with the courier', Icon: Truck },
  DELIVERED: { label: 'Delivered', description: 'Delivered to the customer', Icon: PackageCheck },
  CANCELLED: { label: 'Cancelled', description: 'Order has been cancelled', Icon: XCircle },
  RETURNED: { label: 'Returned', description: 'Shipment returned to the store', Icon: RotateCcw },
  REFUNDED: { label: 'Refunded', description: 'Customer payment was refunded', Icon: BadgeDollarSign },
} as const;

const options: AdminSelectOption[] = ORDER_STATUSES.map(value => {
  const { label, description, Icon } = presentation[value];
  return { value, label, description, icon: <Icon size={16} />, tone: value.toLowerCase() };
});

export function OrderStatusSelect({ value, onChange, label = 'Order status', disabled = false, compact = false, placeholder, includeAll = false }: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  disabled?: boolean;
  compact?: boolean;
  placeholder?: string;
  includeAll?: boolean;
}) {
  const choices = includeAll ? [{ value: '', label: 'All statuses' }, ...options] : placeholder ? [{ value: '', label: placeholder, disabled: true }, ...options] : options;
  return <AdminSelect value={value} onChange={onChange} label={label} options={choices} disabled={disabled} compact={compact} placeholder={placeholder} className="admin-status-select" />;
}
