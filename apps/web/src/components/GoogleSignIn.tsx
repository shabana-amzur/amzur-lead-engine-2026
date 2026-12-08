'use client';

// "Sign in with Google" (Amzur accounts), needed only to verify leads as
// marketing. Signed in: shows the person and a Sign out link.
import { useEffect, useRef, useState } from 'react';
import { GOOGLE_CLIENT_ID, loadGoogleSignIn, onSignInError, signOut, useMarketingUser } from '@/lib/marketingUser';

// align 'center': for the sign-in screen (components/AuthGate.tsx).
// width: the button's width in px (Google allows 200-400), for the sign-in screen.
export default function GoogleSignIn({ size = 'medium', align = 'end', width }: { size?: 'small' | 'medium' | 'large'; align?: 'end' | 'center'; width?: number }) {
  const user = useMarketingUser();
  const buttonRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');

  useEffect(() => onSignInError(setError), []);

  useEffect(() => {
    if (user || !GOOGLE_CLIENT_ID || !buttonRef.current) return;
    let cancelled = false;
    loadGoogleSignIn()
      .then((google) => {
        if (cancelled || !buttonRef.current) return;
        buttonRef.current.innerHTML = '';
        google.accounts.id.renderButton(buttonRef.current, { theme: 'outline', size, text: 'signin_with', shape: 'pill', ...(width ? { width, logo_alignment: 'center' } : {}) });
      })
      .catch((e) => setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [user, size, width]);

  if (!GOOGLE_CLIENT_ID) {
    return <span className="text-xs text-gray-400" title="Set NEXT_PUBLIC_GOOGLE_CLIENT_ID">Google sign-in not set up</span>;
  }

  if (user) {
    return (
      <div className="flex items-center gap-2 text-sm text-gray-700">
        {user.picture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={user.picture} alt="" className="h-7 w-7 rounded-full" referrerPolicy="no-referrer" />
        ) : (
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-100 text-xs font-medium text-blue-800">
            {user.name.slice(0, 1).toUpperCase()}
          </span>
        )}
        <span className="max-w-[10rem] truncate" title={user.email}>{user.name}</span>
        <button type="button" onClick={signOut} className="text-xs text-blue-700 hover:text-blue-900">
          Sign out
        </button>
      </div>
    );
  }

  return (
    <div className={`flex flex-col gap-1 ${align === 'center' ? 'items-center' : 'items-end'}`}>
      <div ref={buttonRef} />
      {error && <span className={`max-w-xs text-xs text-red-700 ${align === 'center' ? 'text-center' : 'text-right'}`}>{error}</span>}
    </div>
  );
}
