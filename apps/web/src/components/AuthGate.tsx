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

// What the engine does, on the brand panel (same wording as the home page).
const HIGHLIGHTS = [
  { title: 'LinkedIn requests', text: 'from people asking for a partner or development firm.' },
  { title: 'Open tenders and RFPs', text: 'for IT and software work.' },
  { title: 'Hiring signals', text: 'from companies hiring cloud, data and NetSuite roles.' },
  { title: 'Scored and checked', text: 'with the Amzur service to pitch and who to contact.' },
];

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
    <main className="flex min-h-screen flex-col bg-gray-50 lg:flex-row">
      {/* Brand panel: same colour and logo as the dashboard sidebar and home page */}
      <section style={{ backgroundColor: BRAND }} className="relative overflow-hidden px-8 py-10 text-white lg:flex lg:w-[46%] lg:flex-col lg:justify-between lg:px-14 lg:py-12">
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-white/5" />
        <div aria-hidden className="pointer-events-none absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-white/5" />

        <div className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/amzur-logo-white.png" alt="Amzur Technologies" width={150} height={49} className="h-auto w-[150px]" />
          <span className="mt-6 inline-flex items-center rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium text-white/90">
            <span className="mr-2 inline-block h-2 w-2 rounded-full bg-green-400" />
            Lead Discovery Engine
          </span>
        </div>

        <div className="relative mt-8 max-w-md lg:mt-0">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight lg:text-4xl">Companies asking for what Amzur sells, found every day.</h2>
          <ul className="mt-8 hidden space-y-4 text-sm text-white/80 sm:block">
            {HIGHLIGHTS.map(({ title, text }) => (
              <li key={title} className="flex gap-3">
                <span className="mt-0.5 flex h-5 w-5 flex-none items-center justify-center rounded-full bg-white/15 text-[11px] text-white">✓</span>
                <span>
                  <span className="font-medium text-white">{title}</span> {text}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative mt-8 hidden text-xs text-white/50 lg:block">Amzur Technologies · internal tool</p>
      </section>

      {/* Sign-in panel */}
      <section className="flex flex-1 items-center justify-center px-6 py-12 sm:px-10">
        <div className="w-full max-w-sm">
          <h1 className="text-2xl font-semibold tracking-tight text-gray-900">Sign in to the dashboard</h1>
          <p className="mt-2 text-sm leading-relaxed text-gray-600">Use your Amzur Google account to see today&apos;s leads.</p>

          <div className="mt-8 rounded-xl border border-gray-200 bg-white px-6 py-7 shadow-sm">
            <GoogleSignIn size="large" align="center" />
            <div className="mt-6 flex items-start gap-2.5 rounded-lg bg-gray-50 px-3 py-2.5 text-xs leading-relaxed text-gray-600">
              <svg viewBox="0 0 24 24" className="mt-px h-4 w-4 flex-none text-gray-400" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
                <rect x="4" y="11" width="16" height="10" rx="2" />
                <path d="M8 11V7a4 4 0 0 1 8 0v4" />
              </svg>
              <span>
                Only <span className="font-medium text-gray-800">@amzur.com</span> accounts can sign in. You stay signed in for 7 days.
              </span>
            </div>
          </div>

          <p className="mt-6 text-center text-xs text-gray-400">Trouble signing in? Make sure you pick your Amzur account in the Google window.</p>
        </div>
      </section>
    </main>
  );
}
