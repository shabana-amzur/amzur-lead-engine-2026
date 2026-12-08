'use client';

// Only people signed in with an Amzur Google account see the app (user,
// 2026-12-08: "only logged in people can access the dashboard, only amzur.com
// email ids"). Everyone else gets the sign-in screen. The API checks the same
// thing on every request (apps/api/src/lib/apiAccess.js), so this screen is the
// door, not the lock. A session lasts 7 days; when it ends, or the API refuses
// the token, the person is signed out and lands here again (lib/api.js).
import { useEffect, useState } from 'react';
import GoogleSignIn from '@/components/GoogleSignIn';
import { authAPI } from '@/lib/api';
import { signOut, useMarketingUser } from '@/lib/marketingUser';

const BRAND = '#2f0a4d';

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const user = useMarketingUser();
  const [ready, setReady] = useState(false);

  useEffect(() => setReady(true), []);

  // A saved session the server no longer accepts (expired, or signed with an
  // old secret): sign out now rather than show a dashboard that can't load.
  useEffect(() => {
    if (!user) return;
    // A network failure (TypeError) isn't a refusal: stay signed in.
    authAPI.verify().catch((error) => {
      if (!(error instanceof TypeError)) signOut();
    });
  }, [user?.email]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ready) return null;
  if (user) return <>{children}</>;

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 px-6">
      <div className="w-full max-w-sm overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
        <div style={{ backgroundColor: BRAND }} className="px-6 py-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/amzur-logo-white.png" alt="Amzur Technologies" width={140} height={46} className="h-auto w-[140px]" />
          <p className="mt-2 text-sm font-medium text-white/90">Lead Discovery Engine</p>
        </div>
        <div className="px-6 py-6">
          <h1 className="text-lg font-semibold text-gray-900">Sign in</h1>
          <p className="mt-1 text-sm text-gray-600">Use your Amzur Google account. Only @amzur.com email addresses can open the dashboard.</p>
          <div className="mt-5 flex justify-center [&>div]:items-center [&_span]:text-center">
            <GoogleSignIn />
          </div>
        </div>
      </div>
    </main>
  );
}
