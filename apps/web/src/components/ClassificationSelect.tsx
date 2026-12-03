'use client';

// A lead's industry, line of business or source, changeable by hand when
// signed in with Google (PATCH /api/leads/:id/classification). Shown as the
// usual badge otherwise. Industry "Technology" hides the lead: IT and
// software companies are not leads.
import { useState } from 'react';
import { leadsAPI } from '@/lib/api';
import { useMarketingUser } from '@/lib/marketingUser';
import { INDUSTRY_OPTIONS, industryBadge, isPriorityIndustry } from '@/lib/industries';
import { LOB_OPTIONS, serviceBadge, serviceLabel } from '@/lib/lobs';
import { SOURCE_TYPE_OPTIONS, leadSource } from '@/lib/sources';

type Field = 'industry' | 'lob' | 'sourceType';

const OPTIONS: Record<Field, { value: string; label: string }[]> = {
  industry: INDUSTRY_OPTIONS.map((o) => ({ value: o.value, label: o.value === 'Technology' ? 'Technology (hides the lead)' : o.label })),
  lob: LOB_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
  sourceType: SOURCE_TYPE_OPTIONS.map((type) => ({ value: type, label: type })),
};

export default function ClassificationSelect({ lead, field, onChange, className = '' }: { lead: any; field: Field; onChange: () => void; className?: string }) {
  const user = useMarketingUser();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const current = field === 'industry' ? lead.industry || 'Other' : field === 'lob' ? lead.lob || '' : leadSource(lead).type;
  const badge = field === 'industry' ? industryBadge(current) : field === 'lob' ? serviceBadge(lead) : 'bg-gray-100 text-gray-700';
  const label =
    field === 'industry' ? INDUSTRY_OPTIONS.find((o) => o.value === current)?.label || current : field === 'lob' ? serviceLabel(lead) : current;
  const manual = !!lead.signals?.manualClassification?.[field];

  if (!user) {
    return (
      <span className={`inline-flex items-center px-2 py-0.5 rounded-lg text-xs font-medium ${badge} ${className}`}>
        {label}
        {field === 'industry' && isPriorityIndustry(current) && <span className="ml-1">★</span>}
      </span>
    );
  }

  const save = async (value: string) => {
    if (value === current) return;
    if (field === 'industry' && value === 'Technology' && !window.confirm(`Set ${lead.companyName} to Technology? IT and software companies are not leads, so it will disappear from the lists.`)) return;
    setSaving(true);
    setError('');
    try {
      await leadsAPI.updateClassification(lead.id, { [field]: value });
      onChange();
    } catch (e: any) {
      setError(e.message || 'Not saved');
    } finally {
      setSaving(false);
    }
  };

  return (
    <span className={`inline-flex flex-col ${className}`} onClick={(e) => e.stopPropagation()}>
      <select
        value={current}
        disabled={saving}
        onChange={(e) => save(e.target.value)}
        title={manual ? `Set by hand by ${lead.signals.manualClassification.by}` : 'Change it if it is wrong'}
        className={`max-w-[12rem] cursor-pointer rounded-lg border-0 py-0.5 pl-2 pr-6 text-xs font-medium ${badge} ${saving ? 'opacity-50' : ''}`}
      >
        {field === 'lob' && !current && <option value="">Service to be confirmed</option>}
        {OPTIONS[field].map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {manual && <span className="mt-0.5 text-[10px] text-gray-400">set by hand</span>}
      {error && <span className="mt-0.5 text-[10px] text-red-600">{error}</span>}
    </span>
  );
}
