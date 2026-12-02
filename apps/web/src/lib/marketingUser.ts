'use client';

// The person signed in with Google (only needed to verify leads as marketing).
// The session token is the auth_token cookie every API call sends; the name and
// picture are kept in localStorage for display. Components follow changes via
// useMarketingUser().
// Vercel setting (web project): NEXT_PUBLIC_GOOGLE_CLIENT_ID. It is built into
// the page, so a changed value needs a new deploy of the web project.
import { useEffect, useState } from 'react';
import { authAPI, getToken, removeToken, setToken } from './api';

export type MarketingUser = { email: string; name: string; picture?: string | null };

const KEY = 'marketing_user';
const CHANGED = 'marketing-user-changed';
const SIGN_IN_ERROR = 'marketing-sign-in-error';
const SESSION_DAYS = 7; // matches the API token's lifetime

export const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '';

export function getMarketingUser(): MarketingUser | null {
  if (typeof window === 'undefined' || !getToken()) return null;
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    return null;
  }
}

function changed() {
  window.dispatchEvent(new Event(CHANGED));
}

export function signOut() {
  removeToken();
  try {
    localStorage.removeItem(KEY);
  } catch {
    // storage unavailable
  }
  (window as any).google?.accounts?.id?.disableAutoSelect?.();
  changed();
}

// Apollo credits need a Google sign-in, so every credit is recorded against a person.
export const SIGN_IN_FOR_CREDITS = 'Sign in with Google first: Apollo credits are recorded against the person who uses them.';
export const signedInForCredits = () => !!getMarketingUser();

export function useMarketingUser() {
  const [user, setUser] = useState<MarketingUser | null>(null);
  useEffect(() => {
    const update = () => setUser(getMarketingUser());
    update();
    window.addEventListener(CHANGED, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(CHANGED, update);
      window.removeEventListener('storage', update);
    };
  }, []);
  return user;
}

export function onSignInError(listener: (message: string) => void) {
  const handler = (event: Event) => listener((event as CustomEvent).detail);
  window.addEventListener(SIGN_IN_ERROR, handler);
  return () => window.removeEventListener(SIGN_IN_ERROR, handler);
}

// Google's "Sign in with Google" script, loaded once.
let scriptLoading: Promise<void> | null = null;
let initialized = false;

async function handleCredential({ credential }: { credential: string }) {
  try {
    const { token, user } = await authAPI.google(credential);
    setToken(token, SESSION_DAYS);
    localStorage.setItem(KEY, JSON.stringify(user));
    changed();
  } catch (error: any) {
    window.dispatchEvent(new CustomEvent(SIGN_IN_ERROR, { detail: error?.message || 'Google sign-in failed' }));
  }
}

export function loadGoogleSignIn(): Promise<any> {
  if (!GOOGLE_CLIENT_ID) return Promise.reject(new Error('Google sign-in is not set up'));
  if (!scriptLoading) {
    scriptLoading = new Promise<void>((resolve, reject) => {
      if ((window as any).google?.accounts?.id) return resolve();
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        scriptLoading = null;
        reject(new Error('Could not load Google sign-in'));
      };
      document.head.appendChild(script);
    });
  }
  return scriptLoading.then(() => {
    const google = (window as any).google;
    if (!initialized) {
      // hd: show only Amzur Google accounts in the account chooser (the API checks the domain too).
      google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: handleCredential, hd: 'amzur.com', ux_mode: 'popup' });
      initialized = true;
    }
    return google;
  });
}
