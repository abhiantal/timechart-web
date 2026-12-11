/**
 * NextGen Core - Shared Supabase Auth, Storage Purge & Portal Utilities
 * Used by both #account and #delete-account portals to eliminate duplicate logic
 * and keep session state synchronized across tabs.
 */

import { APP_CONFIG } from './config.js?v=94';

export const SESSION_STORAGE_KEY = 'nexgen_supabase_session';
export const DRAFT_PREFIX = 'nexgen_pending_onboarding_';
const DELETION_BUCKETS = [
  'bucket-media',
  'daily-task-media',
  'weekly-task-media',
  'long-goals-media',
  'social-media',
  'chat-media',
  'diary-media',
  'notes-media',
  'user-avatars',
];

export function isSupabaseConfigured() {
  return Boolean(
    APP_CONFIG.supabase?.url &&
    APP_CONFIG.supabase?.anonKey &&
    !APP_CONFIG.supabase.url.includes('your-project')
  );
}

export function supabaseHeaders(accessToken = null, extra = {}) {
  const headers = {
    apikey: APP_CONFIG.supabase.anonKey,
    'Content-Type': 'application/json',
    ...extra,
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  return headers;
}

export function loadStoredSession() {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.access_token && parsed.user?.id) {
      return parsed;
    }
  } catch (_) {
    // Ignore malformed local storage
  }
  return null;
}

export function saveStoredSession(session) {
  if (!session || !session.access_token || !session.user?.id) return;
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    if (APP_CONFIG.storageKeys?.userId) {
      localStorage.setItem(APP_CONFIG.storageKeys.userId, session.user.id);
    }
    if (APP_CONFIG.storageKeys?.userEmail && session.user.email) {
      localStorage.setItem(APP_CONFIG.storageKeys.userEmail, session.user.email);
    }
  } catch (_) {}
}

export function clearStoredSession() {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
    if (APP_CONFIG.storageKeys?.userId) localStorage.removeItem(APP_CONFIG.storageKeys.userId);
    if (APP_CONFIG.storageKeys?.userEmail) localStorage.removeItem(APP_CONFIG.storageKeys.userEmail);
    if (APP_CONFIG.storageKeys?.activeTier) localStorage.removeItem(APP_CONFIG.storageKeys.activeTier);
  } catch (_) {}
}

export async function parseSupabaseError(response, fallback) {
  try {
    const data = await response.json();
    return data?.error_description || data?.msg || data?.message || data?.error || fallback;
  } catch (_) {
    return fallback;
  }
}

export function setButtonBusy(btnId, isBusy, busyLabel, idleLabel) {
  const btn = document.getElementById(btnId);
  if (!btn) return;
  btn.disabled = isBusy;
  btn.textContent = isBusy ? busyLabel : idleLabel;
}

export async function copyPortalText(text) {
  if (!text) return false;
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {}
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.left = '-999999px';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch (_) {
    return false;
  }
}

/**
 * Removes user-scoped objects across specified Supabase Storage buckets before
 * deleting database records / auth user.
 */
export async function clearUserStorageBuckets(accessToken, userId, includeAvatars = false) {
  if (!userId || !accessToken || !isSupabaseConfigured()) return;
  const buckets = includeAvatars
    ? DELETION_BUCKETS
    : DELETION_BUCKETS.filter((b) => b !== 'user-avatars');

  const listRecursive = async (bucket, prefix) => {
    const filesToDelete = [];
    for (let page = 0; page < 10; page += 1) {
      const resp = await fetch(`${APP_CONFIG.supabase.url}/storage/v1/object/list/${bucket}`, {
        method: 'POST',
        headers: supabaseHeaders(accessToken),
        body: JSON.stringify({
          prefix,
          limit: 1000,
          offset: page * 1000,
          sortBy: { column: 'name', order: 'asc' },
        }),
      });
      if (!resp.ok) break;
      const items = await resp.json();
      if (!Array.isArray(items) || items.length === 0) break;
      for (const item of items) {
        if (!item || !item.name) continue;
        const fullPath = `${prefix}/${item.name}`;
        if (item.id === null || item.metadata === null) {
          const nested = await listRecursive(bucket, fullPath);
          filesToDelete.push(...nested);
        } else {
          filesToDelete.push(fullPath);
        }
      }
      if (items.length < 1000) break;
    }
    return filesToDelete;
  };

  for (const bucket of buckets) {
    try {
      const filesToDelete = await listRecursive(bucket, userId);
      // Batch storage deletes to stay within request size limits
      for (let i = 0; i < filesToDelete.length; i += 200) {
        const chunk = filesToDelete.slice(i, i + 200);
        await fetch(`${APP_CONFIG.supabase.url}/storage/v1/object/${bucket}`, {
          method: 'DELETE',
          headers: supabaseHeaders(accessToken),
          body: JSON.stringify({ prefixes: chunk }),
        });
      }
    } catch (_) {
      // Best-effort storage wipe
    }
  }
}

/**
 * Fetches current user profile from public.user_profiles by user_id.
 */
export async function fetchUserProfile(accessToken, userId) {
  const url = `${APP_CONFIG.supabase.url}/rest/v1/user_profiles?user_id=eq.${encodeURIComponent(userId)}&select=*&limit=1`;
  const resp = await fetch(url, { headers: supabaseHeaders(accessToken) });
  if (!resp.ok) return null;
  const rows = await resp.json();
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}

/**
 * Attempts a session token refresh when access_token expires.
 */
export async function refreshSupabaseSession(refreshToken) {
  if (!refreshToken || !isSupabaseConfigured()) return null;
  try {
    const resp = await fetch(`${APP_CONFIG.supabase.url}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: supabaseHeaders(),
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    if (!resp.ok) return null;
    const refreshed = await resp.json();
    if (refreshed?.access_token && refreshed?.user?.id) {
      saveStoredSession(refreshed);
      return refreshed;
    }
  } catch (_) {}
  return null;
}

/**
 * Checks whether a JWT access_token is expired or expires within [bufferSeconds].
 */
export function jwtExpiresSoon(accessToken, bufferSeconds = 60) {
  if (!accessToken || typeof accessToken !== 'string') return true;
  const parts = accessToken.split('.');
  if (parts.length !== 3) return false;
  try {
    let b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4 !== 0) b64 += '=';
    const payload = JSON.parse(atob(b64));
    if (!payload || typeof payload.exp !== 'number') return false;
    return (payload.exp - bufferSeconds) <= Math.floor(Date.now() / 1000);
  } catch (_) {
    return false;
  }
}

/**
 * Returns a stored Supabase session, transparently refreshing an expired
 * access_token using refresh_token when available.
 */
export async function ensureFreshSession() {
  const current = loadStoredSession();
  if (!current?.access_token) return null;
  if (!jwtExpiresSoon(current.access_token)) return current;
  if (!current.refresh_token) return current;
  const refreshed = await refreshSupabaseSession(current.refresh_token);
  if (refreshed?.access_token) return refreshed;
  return current;
}
