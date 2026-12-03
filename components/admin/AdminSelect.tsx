'use client';

import { Select, type SelectProps } from '@/components/ui/Select';
export type { SelectOption as AdminSelectOption } from '@/components/ui/Select';

export function AdminSelect(props: SelectProps) {
  return <Select {...props} />;
}
