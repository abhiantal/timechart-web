/**
 * NextGen Core - Configuration & Environment Manager
 * Security Rule: Secrets & private keys must NEVER be hardcoded into client source files.
 * Public client environment values are dynamically loaded from .env or window.__ENV__.
 */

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
    url: '',
    anonKey: '',
  },
  razorpay: {
    keyId: '', // Dynamically retrieved from secure server order generation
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
   * Asynchronously loads environment variables without exposing secrets.
   * Deduplicated across callers so UI boot never stalls or repeats 404 fetches.
   */
  _envPromise: null,
  _envAttempted: false,

  async loadEnv() {
    if (this.supabase.url) return;

    // 1. Check window.__ENV__ (injected by server / deployment environment)
    if (window.__ENV__ && window.__ENV__.VITE_SUPABASE_URL) {
      this.supabase.url = window.__ENV__.VITE_SUPABASE_URL;
      this.supabase.anonKey = window.__ENV__.VITE_SUPABASE_ANON_KEY || '';
      if (window.__ENV__.VITE_RAZORPAY_KEY_ID) {
        this.razorpay.keyId = window.__ENV__.VITE_RAZORPAY_KEY_ID;
      }
      this._envAttempted = true;
      return;
    }

    if (this._envAttempted) return;
    if (this._envPromise) return this._envPromise;

    // Static GitHub Pages never exposes .env; skip probing to prevent 404 noise in console/network
    if (/\.github\.io$/i.test(window.location.hostname || '')) {
      this._envAttempted = true;
      return;
    }

    this._envPromise = (async () => {
      const candidateSet = new Set();
      try {
        candidateSet.add(new URL('./.env', window.location.href).href);
      } catch (_) {}
      if (candidateSet.size === 0) candidateSet.add('./.env');

      for (const envUrl of candidateSet) {
        try {
          const response = await fetch(envUrl, { cache: 'no-store' });
          if (!response.ok) continue;
          const text = await response.text();
          if (!text.includes('SUPABASE_URL')) continue;
          const lines = text.split('\n');
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) continue;
            const [key, ...rest] = trimmed.split('=');
            const value = rest.join('=').trim().replace(/^["']|["']$/g, '');
            if (key === 'VITE_SUPABASE_URL' || key === 'SUPABASE_URL') {
              this.supabase.url = value;
            } else if (key === 'VITE_SUPABASE_ANON_KEY' || key === 'SUPABASE_ANON_KEY') {
              this.supabase.anonKey = value;
            } else if (key === 'VITE_RAZORPAY_KEY_ID' || key === 'RAZORPAY_KEY_ID') {
              this.razorpay.keyId = value;
            }
          }
          if (this.supabase.url) break;
        } catch (_) {
          // Continue checking fallback candidate paths
        }
      }
      this._envAttempted = true;
      this._envPromise = null;
    })();

    return this._envPromise;
  }
};
