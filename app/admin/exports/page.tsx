'use client';

import { AdminSelect } from '@/components/admin/AdminSelect';
import { useState } from 'react';
import { FileSpreadsheet, Download } from 'lucide-react';

export default function AdminExportsPage() {
  const [status, setStatus] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [isExporting, setIsExporting] = useState(false);

  const handleDownload = () => {
    setIsExporting(true);
    const params = new URLSearchParams();
    if (status && status !== 'ALL') params.append('status', status);
    if (fromDate) params.append('from', fromDate);
    if (toDate) params.append('to', toDate);

    const downloadUrl = `/api/orders/export?${params.toString()}`;
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.setAttribute('download', '');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => setIsExporting(false), 2000);
  };

  return (
    <div className="max-w-4xl mx-auto font-sans space-y-8 pb-16">
      
      {/* Header */}
      <div>
        <span className="text-xs font-semibold uppercase tracking-wider text-[#A56A78]">
          Accounting & Auditing
        </span>
        <h1 className="font-serif text-3xl font-bold text-[#532735]">
          Invoices & Excel Export Center
        </h1>
        <p className="text-xs text-gray-500 mt-1">
          Export comprehensive multi-sheet Microsoft Excel (.xlsx) workbooks with formula injection sanitization.
        </p>
      </div>

      {/* Export Options Box */}
      <div className="bg-white p-6 sm:p-10 rounded-lg border border-[#E9D9DE] shadow-boutique space-y-6">
        <div className="flex items-center gap-2 text-[#532735] pb-4 border-b border-[#E9D9DE]">
          <FileSpreadsheet className="w-5 h-5 text-[#A56A78]" />
          <h2 className="font-serif text-lg font-bold">
            Configure Workbook Export
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          {/* Status Filter */}
          <div>
            <label className="block font-bold text-[#532735] uppercase tracking-wider mb-1.5">
              Order Status Filter
            </label>
            <AdminSelect value={status} onChange={setStatus} label="Order status filter" options={[
              { value: 'ALL', label: 'All eligible orders' },
              { value: 'CONFIRMED', label: 'Confirmed only' },
              { value: 'DELIVERED', label: 'Delivered only' },
              { value: 'PENDING', label: 'Pending only' },
              { value: 'CANCELLED', label: 'Cancelled only' },
            ]} />
          </div>

          {/* From Date */}
          <div>
            <label className="block font-bold text-[#532735] uppercase tracking-wider mb-1.5">
              From Date
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-[#E9D9DE] bg-[#FCF7F8]/50 text-xs focus:outline-none focus:border-[#A56A78]"
            />
          </div>

          {/* To Date */}
          <div>
            <label className="block font-bold text-[#532735] uppercase tracking-wider mb-1.5">
              To Date
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-[#E9D9DE] bg-[#FCF7F8]/50 text-xs focus:outline-none focus:border-[#A56A78]"
            />
          </div>
        </div>

        {/* Workbook Sheets Information */}
        <div className="p-4 rounded-lg bg-[#FCF7F8] border border-[#E9D9DE] text-xs space-y-2 text-[#532735]">
          <span className="font-bold block">Generated Workbook Specifications:</span>
          <ul className="list-disc list-inside space-y-1 text-gray-600 pl-1">
            <li><strong>Sheet 1 (Orders):</strong> Customer contacts, delivery addresses, order status, total and remaining balance.</li>
            <li><strong>Sheet 2 (Order Items):</strong> Detailed handbag line items with color names, SKU codes, quantities, and unit prices.</li>
            <li><strong>Sheet 3 (Order Totals):</strong> Subtotals, discounts, shipping, recorded deposits and remaining balances.</li>
            <li><strong>Sheet 4 (Payments):</strong> Payment records, reviewer notes and review times in Cairo.</li>
            <li><strong>Security Feature:</strong> Automatic cell prefix sanitization protecting against spreadsheet formula injection attacks.</li>
          </ul>
        </div>

        {/* Action Button */}
        <div className="pt-4 border-t border-[#E9D9DE] flex justify-end">
          <button
            onClick={handleDownload}
            disabled={isExporting}
            className="flex items-center gap-2 px-8 py-3.5 rounded-full bg-[#532735] text-[#FCF7F8] font-semibold text-xs hover:bg-[#A56A78] hover:text-[#532735] transition-all shadow-md"
          >
            <Download className="w-4 h-4" />
            <span>{isExporting ? 'Generating Spreadsheet...' : 'Download Excel (.xlsx) Report'}</span>
          </button>
        </div>

      </div>

    </div>
  );
}
