'use client';

// Only people signed in with an Amzur Google account see the app (user,
// 2026-12-08: "only logged in people can access the dashboard, only amzur.com
// email ids"). Everyone else gets the sign-in screen. The API checks the same
// thing on every request (apps/api/src/lib/apiAccess.js), so this screen is the
// door, not the lock. A session lasts 7 days; when it ends, or the API refuses
// the token, the person is signed out and lands here again (lib/api.js).
//
// Sign-in screen (user, 2026-12-08, from a reference design): one rounded card
// on a soft background; on the left an auto-playing carousel of what the tool
// does, on the right the sign-in form.
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import GoogleSignIn from '@/components/GoogleSignIn';
import SidebarIcon from '@/components/SidebarIcon';
import { activityAPI, authAPI } from '@/lib/api';
import { signOut, useMarketingUser } from '@/lib/marketingUser';

const BRAND = '#2f0a4d';
const SLIDE_MS = 5000;

// What the tool does, one slide each (same wording as the home page and dashboard).
const SLIDES = [
  {
    icon: 'user',
    tag: 'Asked for a provider',
    title: 'LinkedIn requests',
    text: 'People publicly asking for a NetSuite partner, a development firm or an automation consultant. Each post is confirmed on LinkedIn itself.',
  },
  {
    icon: 'tender',
    tag: 'Tender / RFP',
    title: 'Open tenders and RFPs',
    text: 'Open calls for IT and software work from UK Contracts Finder, EU TED, US public bodies and regional news. Awarded contracts are left out.',
  },
  {
    icon: 'briefcase',
    tag: 'Hiring',
    title: 'Hiring signals',
    text: 'Companies hiring cloud, data, DevOps and NetSuite roles, counted by distinct role on their own careers page: a project Amzur can staff or deliver.',
  },
  {
    icon: 'news',
    tag: 'Project / initiative',
    title: 'Projects, funding and new leaders',
    text: 'Modernisation, ERP and digital programmes, fresh funding rounds and new CFOs: buyers who haven’t picked a vendor yet.',
  },
  {
    icon: 'star',
    tag: 'Scored 0–100',
    title: 'Checked, scored and explained',
    text: 'Every lead is checked as still open and a fit for the ICP, then scored with the reason for each point, the Amzur service to pitch and who to contact.',
  },
  {
    icon: 'globe',
    tag: 'Website',
    title: 'Website visitors and enquiries',
    text: 'Which companies are reading amzur.com, where they came from and what they read, next to every enquiry from the contact form.',
  },
];

function FeatureCarousel() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    // No auto-play for people who ask for less motion; the dots still work.
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setTimeout(() => setIndex((current) => (current + 1) % SLIDES.length), SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [index, paused]);

  return (
    <div
      className="relative"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      aria-roledescription="carousel"
      aria-label="What the Lead Discovery Engine does"
    >
      <div className="relative min-h-[15rem]">
        {SLIDES.map((slide, i) => (
          <div
            key={slide.title}
            aria-hidden={i !== index}
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${SLIDES.length}`}
            className={`absolute inset-0 transition-all duration-700 ease-out ${i === index ? 'translate-x-0 opacity-100' : 'pointer-events-none translate-x-6 opacity-0'}`}
          >
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-[#2f0a4d] shadow-lg shadow-black/20">
                <SidebarIcon name={slide.icon} className="h-6 w-6" />
              </span>
              <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs font-medium text-white/90">{slide.tag}</span>
            </div>
            <h3 className="mt-6 text-2xl font-semibold leading-snug text-white sm:text-[1.7rem]">{slide.title}</h3>
            <p className="mt-3 text-[15px] leading-relaxed text-white/75">{slide.text}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 flex items-center gap-2">
        {SLIDES.map((slide, i) => (
          <button
            key={slide.title}
            type="button"
            onClick={() => setIndex(i)}
            aria-label={`Show: ${slide.title}`}
            aria-current={i === index}
            className="group py-2"
          >
            <span className={`block h-1.5 rounded-full transition-all duration-500 ${i === index ? 'w-8 bg-white' : 'w-1.5 bg-white/35 group-hover:bg-white/60'}`} />
          </button>
        ))}
        <span className="ml-auto font-mono text-xs text-white/50">
          {String(index + 1).padStart(2, '0')} / {String(SLIDES.length).padStart(2, '0')}
        </span>
      </div>
    </div>
  );
}

// Soft wavy lines behind the carousel (decoration only).
function Waves() {
  return (
    <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 600 800" preserveAspectRatio="xMidYMid slice" fill="none">
      {Array.from({ length: 9 }, (_, i) => (
        <path
          key={i}
          d={`M-50 ${80 + i * 85} C 100 ${20 + i * 85}, 220 ${150 + i * 85}, 360 ${80 + i * 85} S 600 ${20 + i * 85}, 700 ${90 + i * 85}`}
          stroke="white"
          strokeOpacity={0.06}
          strokeWidth={26}
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
}

function SignInScreen() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#f4effb] via-[#eef1fb] to-[#e8f1fb] px-4 py-8 sm:px-8">
      <div className="grid w-full max-w-6xl overflow-hidden rounded-[28px] bg-white shadow-[0_30px_80px_-20px_rgba(47,10,77,0.35)] lg:min-h-[640px] lg:grid-cols-[1.08fr_1fr]">
        {/* Left: what the tool does */}
        <section style={{ background: `linear-gradient(160deg, #4a1677 0%, ${BRAND} 55%, #24073c 100%)` }} className="relative order-2 overflow-hidden px-7 py-8 sm:px-10 sm:py-10 lg:order-1 lg:px-12 lg:py-12">
          <Waves />
          <div className="relative flex h-full flex-col">
            <div className="flex items-center justify-between gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/amzur-logo-white.png" alt="Amzur Technologies" width={140} height={46} className="h-auto w-[130px] sm:w-[140px]" />
              <span className="inline-flex items-center rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium text-white/90">
                <span className="mr-2 inline-block h-2 w-2 animate-pulse rounded-full bg-green-400" />
                Lead Discovery Engine
              </span>
            </div>

            <div className="relative mt-8 flex flex-1 items-center lg:mt-10">
              {/* Floating badges, as in the reference design */}
              <span aria-hidden className="absolute -right-2 -top-5 z-10 hidden h-14 w-14 items-center justify-center rounded-full bg-white text-[#2f0a4d] shadow-xl shadow-black/25 sm:flex">
                <SidebarIcon name="search" className="h-6 w-6" />
              </span>
              <span aria-hidden className="absolute -bottom-5 -left-3 z-10 hidden h-14 w-14 items-center justify-center rounded-full bg-white text-[#2f0a4d] shadow-xl shadow-black/25 sm:flex">
                <SidebarIcon name="check" className="h-6 w-6" />
              </span>

              <div className="w-full rounded-3xl border border-white/15 bg-white/[0.08] p-7 shadow-2xl shadow-black/20 backdrop-blur-sm sm:p-9">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/55">What it does</p>
                <p className="mt-2 text-sm text-white/70">Companies asking for what Amzur sells, found every day.</p>
                <div className="mt-7">
                  <FeatureCarousel />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Right: sign-in form (first on phones, so the button is on screen) */}
        <section className="order-1 flex items-center justify-center px-7 py-10 sm:px-12 lg:order-2 lg:px-16">
          <div className="w-full max-w-[22rem]">
            <h1 className="text-3xl font-semibold tracking-tight text-gray-900">
              Sign in <span aria-hidden>👋</span>
            </h1>
            <p className="mt-2 text-[15px] leading-relaxed text-gray-600">Welcome back. Use your Amzur Google account to see today&apos;s leads.</p>

            <div className="mt-9">
              <GoogleSignIn size="large" align="center" width={352} />
            </div>

            <div className="my-7 flex items-center gap-3 text-xs text-gray-400">
              <span className="h-px flex-1 bg-gray-200" />
              Amzur accounts only
              <span className="h-px flex-1 bg-gray-200" />
            </div>

            <ul className="space-y-3 text-sm text-gray-600">
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-full bg-purple-50 text-[#2f0a4d]">
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
                    <rect x="4" y="11" width="16" height="10" rx="2" />
                    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                  </svg>
                </span>
                <span>
                  Only <span className="font-medium text-gray-900">@amzur.com</span> Google accounts can sign in.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-full bg-purple-50 text-[#2f0a4d]">
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7v5l3 2" />
                  </svg>
                </span>
                <span>You stay signed in for 7 days on this browser.</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-full bg-purple-50 text-[#2f0a4d]">
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 16v-4M12 8h.01" />
                  </svg>
                </span>
                <span>Trouble signing in? Pick your Amzur account in the Google window.</span>
              </li>
            </ul>

            <p className="mt-12 text-xs text-gray-400">© {new Date().getFullYear()} Amzur Technologies · internal tool</p>
          </div>
        </section>
      </div>
    </main>
  );
}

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

  // Each page opened, for the admin's journey view (lead pages carry the lead's id).
  const pathname = usePathname();
  useEffect(() => {
    if (user && pathname) activityAPI.view(pathname);
  }, [user?.email, pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ready) return null;
  if (user) return <>{children}</>;
  return <SignInScreen />;
}
