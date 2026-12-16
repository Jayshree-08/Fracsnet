import React from 'react';

export const StatusBadge: React.FC<{ value: string }> = ({ value }) => {
  const map: Record<string, string> = {
    Answered: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    Verified: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    Substantiated: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    Completed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    Processed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    'Summary-Only': 'bg-amber-50 text-amber-800 border-amber-200',
    Insufficient: 'bg-red-50 text-red-800 border-red-200',
    'Needs Review': 'bg-amber-50 text-amber-800 border-amber-200',
    'Pending Verification': 'bg-amber-50 text-amber-800 border-amber-200',
    'In Progress': 'bg-amber-50 text-amber-800 border-amber-200',
    Pending: 'bg-amber-50 text-amber-800 border-amber-200',
    'Not Started': 'bg-stone-100 text-stone-700 border-stone-200',
    'Critical Missing': 'bg-red-50 text-red-800 border-red-200',
    Critical: 'bg-red-50 text-red-800 border-red-200',
    High: 'bg-orange-50 text-orange-800 border-orange-200',
    Medium: 'bg-amber-50 text-amber-800 border-amber-200',
    Low: 'bg-[#EEF2E8] text-[#4B5D38] border-[#D2DAC7]',
    General: 'bg-[#EEF2E8] text-[#4B5D38] border-[#D2DAC7]',
    Mandatory: 'bg-[#3B4A2B] text-white border-[#3B4A2B]',
    Recommended: 'bg-[#EEF2E8] text-[#4B5D38] border-[#D2DAC7]',
    'Non-applicable': 'bg-stone-100 text-stone-600 border-stone-200',
    Failed: 'bg-red-50 text-red-800 border-red-200',
  };

  const cls = map[value] || 'bg-stone-100 text-stone-700 border-stone-200';
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${cls}`}>
      {value}
    </span>
  );
};
