/**
 * NextGen Core - Configuration & Environment Manager
 * Security Rule: Private secrets (service_role keys, webhook secrets) must NEVER
 * appear in client source files. Only public Supabase client coordinates (URL & anon key)
 * are exposed to browser portals so static hosts work without build steps.
 */

const PUBLIC_SUPABASE_URL = 'https://sydhhdgisrqtelvivjbz.supabase.co';
const PUBLIC_SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN5ZGhoZGdpc3JxdGVsdml2amJ6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg3NjI3NDQsImV4cCI6MjEwNDMzODc0NH0.kr7XZVIVAf_5J-4ITZrIOylsiWvQpC1CKUUaJcv_l1k';

export const APP_CONFIG = {
  name: 'NextGen Technologies',
  version: '1.0.0',
  storageKeys: {
    theme: 'nexgen_theme_preference',
    userId: 'nexgen_user_id',
    userEmail: 'nexgen_user_email',
    activeTier: 'nexgen_active_tier',
  },
  supabase: {
    url: (typeof window !== 'undefined' && window.__ENV__?.VITE_SUPABASE_URL) || PUBLIC_SUPABASE_URL,
    anonKey: (typeof window !== 'undefined' && window.__ENV__?.VITE_SUPABASE_ANON_KEY) || PUBLIC_SUPABASE_ANON_KEY,
  },
  razorpay: {
    keyId: (typeof window !== 'undefined' && window.__ENV__?.VITE_RAZORPAY_KEY_ID) || '',
  },
  themes: {
    LIGHT: 'light',
    DARK: 'dark',
  },
  breakpoints: {
    mobile: 640,
    tablet: 900,
    desktop: 1240,
  },
  animation: {
    defaultThreshold: 0.15,
  },

  /**
   * Asynchronously merges runtime environment overrides (window.__ENV__ or localhost .env)
   * without failing or causing 404 console noise on static hosts like GitHub Pages.
   */
  _envPromise: null,
  _envAttempted: false,

  async loadEnv() {
    // 1. Check window.__ENV__ overrides (injected by server / deployment environment)
    if (typeof window !== 'undefined' && window.__ENV__) {
      if (window.__ENV__.VITE_SUPABASE_URL) {
        this.supabase.url = window.__ENV__.VITE_SUPABASE_URL;
      }
      if (window.__ENV__.VITE_SUPABASE_ANON_KEY) {
        this.supabase.anonKey = window.__ENV__.VITE_SUPABASE_ANON_KEY;
      }
      if (window.__ENV__.VITE_RAZORPAY_KEY_ID) {
        this.razorpay.keyId = window.__ENV__.VITE_RAZORPAY_KEY_ID;
      }
    }

    if (this._envAttempted) return;
    if (this._envPromise) return this._envPromise;

    const host = (typeof window !== 'undefined' && window.location.hostname) || '';
    const isLocalHost = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
    if (!isLocalHost) {
      this._envAttempted = true;
      return;
    }

    this._envPromise = (async () => {
      try {
        const envUrl = new URL('./.env', window.location.href).href;
        const response = await fetch(envUrl, { cache: 'no-store' });
        if (response.ok) {
          const text = await response.text();
          if (text.includes('SUPABASE_URL')) {
            const lines = text.split('\n');
            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed || trimmed.startsWith('#')) continue;
              const [key, ...rest] = trimmed.split('=');
              const value = rest.join('=').trim().replace(/^["']|["']$/g, '');
              if (key === 'VITE_SUPABASE_URL' || key === 'SUPABASE_URL') {
                if (value) this.supabase.url = value;
              } else if (key === 'VITE_SUPABASE_ANON_KEY' || key === 'SUPABASE_ANON_KEY') {
                if (value) this.supabase.anonKey = value;
              } else if (key === 'VITE_RAZORPAY_KEY_ID' || key === 'RAZORPAY_KEY_ID') {
                if (value) this.razorpay.keyId = value;
              }
            }
          }
        }
      } catch (_) {
        // Public defaults remain active
      }
      this._envAttempted = true;
      this._envPromise = null;
    })();

    return this._envPromise;
  }
};
