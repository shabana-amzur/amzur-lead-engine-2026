'use client';

// Apollo credits are recorded against the person who spends them (decided
// 2026-12-02), so revealing emails and phone numbers needs a Google sign-in.
import GoogleSignIn from '@/components/GoogleSignIn';
import { useMarketingUser } from '@/lib/marketingUser';

export default function CreditSignIn() {
  const user = useMarketingUser();
  if (user) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
      <span>Sign in with Google to reveal emails and phone numbers: Apollo credits are recorded against the person who uses them.</span>
      <GoogleSignIn size="small" />
    </div>
  );
}
