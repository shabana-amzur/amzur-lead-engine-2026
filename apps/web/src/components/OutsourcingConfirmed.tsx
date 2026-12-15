'use client';

// Extended Team: "Outsourcing confirmed". Job ads rarely say whether a company
// outsources development, so the team ticks this once a call or a LinkedIn check
// has confirmed it; it earns the 10 points for outsourcing intent (API
// lib/extendedScore.js, user, 2026-12-15). Needs Google sign-in, so the lead
// records who confirmed it. Same as VendorConfirmed.tsx for IT Staffing.
import { useEffect, useState } from 'react';
import { leadsAPI } from '@/lib/api';
import { signOut, useMarketingUser } from '@/lib/marketingUser';

export default function OutsourcingConfirmed({ lead, onChange }: { lead: any; onChange?: () => void }) {
  const user = useMarketingUser();
  const workflow = lead.signals?.workflow || {};
  const saved = !!workflow.outsourcingConfirmed;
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
      await leadsAPI.updateWorkflow(lead.id, { outsourcingConfirmed: next });
      onChange?.();
    } catch (error: any) {
      setChecked(!next);
      if (/sign in/i.test(error?.message || '')) signOut();
      setMessage(error?.message || 'Could not save. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const on = saved && workflow.outsourcingConfirmedAt ? new Date(workflow.outsourcingConfirmedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  return (
    <div className="mt-1.5">
      <label className={`flex items-start gap-2 text-sm ${user ? 'cursor-pointer text-gray-800' : 'text-gray-500'}`}>
        <input type="checkbox" checked={checked} disabled={!user || saving} onChange={toggle} className="mt-0.5 h-4 w-4 accent-green-600" />
        <span>
          Outsourcing confirmed <span className="text-gray-500">(+10 points)</span>
          <span className="block text-xs text-gray-500">
            {saved ? `Confirmed by ${workflow.outsourcingConfirmedBy}${on ? ` on ${on}` : ''}` : user ? 'Tick once you confirm they outsource development or use an external partner.' : 'Sign in with Google to confirm.'}
          </span>
        </span>
      </label>
      {message && <p className="mt-1 text-xs text-red-700">{message}</p>}
    </div>
  );
}
