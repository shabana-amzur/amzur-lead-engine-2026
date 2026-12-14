'use client';

// IT Staffing: "Vendor use confirmed". Job posts rarely say whether a company
// takes staffing vendors, so the team ticks this once someone has confirmed it;
// it earns the 10 points for accepting vendors (API lib/staffingScore.js,
// user, 2026-12-14). Needs Google sign-in, so the lead records who confirmed it.
import { useEffect, useState } from 'react';
import { leadsAPI } from '@/lib/api';
import { signOut, useMarketingUser } from '@/lib/marketingUser';

export default function VendorConfirmed({ lead, onChange }: { lead: any; onChange?: () => void }) {
  const user = useMarketingUser();
  const workflow = lead.signals?.workflow || {};
  const saved = !!workflow.vendorConfirmed;
  const [checked, setChecked] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => setChecked(saved), [saved]);

  const toggle = async () => {
    const next = !checked;
    setChecked(next); // shows at once; undone if saving fails
    setSaving(true);
    setMessage('');
    try {
      await leadsAPI.updateWorkflow(lead.id, { vendorConfirmed: next });
      onChange?.();
    } catch (error: any) {
      setChecked(!next);
      if (/sign in/i.test(error?.message || '')) signOut();
      setMessage(error?.message || 'Could not save. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const on = saved && workflow.vendorConfirmedAt ? new Date(workflow.vendorConfirmedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  return (
    <div className="mt-3 border-t border-gray-100 pt-3">
      <label className={`flex items-start gap-2 text-sm ${user ? 'cursor-pointer text-gray-800' : 'text-gray-500'}`}>
        <input type="checkbox" checked={checked} disabled={!user || saving} onChange={toggle} className="mt-0.5 h-4 w-4 accent-green-600" />
        <span>
          Vendor use confirmed <span className="text-gray-500">(adds 10 points unless the posting already says so)</span>
          <span className="block text-xs text-gray-500">
            {saved ? `Confirmed by ${workflow.vendorConfirmedBy}${on ? ` on ${on}` : ''}` : user ? 'Tick when the company has said it takes candidates from staffing vendors.' : 'Sign in with Google to confirm.'}
          </span>
        </span>
      </label>
      {message && <p className="mt-1 text-xs text-red-700">{message}</p>}
    </div>
  );
}
