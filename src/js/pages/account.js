/**
 * NextGen Page Controller - Unified Account Portal
 * Handles Log In, Sign Up, Password Recovery, Storage Wipe, Clear App Data,
 * and Permanent Account Deletion via Supabase Auth, Storage & RPC APIs.
 */

import { APP_CONFIG } from '../core/config.js?v=79';
import { toast } from '../components/toast.js?v=75';

const SESSION_STORAGE_KEY = 'nexgen_supabase_session';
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

export class AccountController {
  constructor() {
    this.isInitialized = false;
    this.activeMode = 'login';
    this.postLoginMode = null;
    this.session = null;
    this.profile = null;
    this.isBusy = false;
    this.recoveryPending = false;
    this.lastDeletionReceipt = null;
    this.restoreSession();
  }

  /**
   * Parses Supabase Auth callback parameters from URL hash (magic link / recovery / verification).
   */
  consumeAuthCallback(rawHash) {
    const clean = (rawHash || '').replace(/^#\/?/, '');
    if (!clean.includes('access_token=') && !clean.includes('error_description=')) {
      return false;
    }

    const params = new URLSearchParams(clean);
    const errorDesc = params.get('error_description');
    if (errorDesc) {
      this.pendingAlert = { type: 'error', message: errorDesc };
      this.activeMode = 'login';
      return true;
    }

    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token') || '';
    const authType = params.get('type') || '';

    if (accessToken) {
      this.saveSession({
        access_token: accessToken,
        refresh_token: refreshToken,
        user: null,
      });
      this.recoveryPending = authType === 'recovery';
      this.activeMode = this.recoveryPending ? 'login' : 'delete';
      this.fetchCurrentUser().catch(() => {});
      return true;
    }

    return false;
  }

  init(initialMode = null) {
    if (initialMode && ['login', 'signup', 'delete'].includes(initialMode)) {
      this.activeMode = initialMode;
    }

    if (!this.isInitialized) {
      this.isInitialized = true;
      this.bindDelegatedEvents();
    }

    this.ensureConfigLoaded().then(() => {
      if (this.session?.access_token && !this.session.user) {
        return this.fetchCurrentUser();
      }
      if (this.session?.user?.id && !this.profile) {
        return this.fetchProfile();
      }
      return null;
    }).finally(() => {
      this.syncUI();
    });

    this.syncUI();
  }

  async ensureConfigLoaded() {
    if (!APP_CONFIG.supabase.url || !APP_CONFIG.supabase.anonKey) {
      await APP_CONFIG.loadEnv();
    }
    return Boolean(APP_CONFIG.supabase.url && APP_CONFIG.supabase.anonKey);
  }

  restoreSession() {
    try {
      const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.access_token) {
          this.session = parsed;
        }
      }
    } catch (_) {
      this.session = null;
    }
  }

  saveSession(sessionData) {
    this.session = sessionData;
    try {
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(sessionData));
      if (sessionData?.user?.id) {
        localStorage.setItem(APP_CONFIG.storageKeys.userId, sessionData.user.id);
      }
      if (sessionData?.user?.email) {
        localStorage.setItem(APP_CONFIG.storageKeys.userEmail, sessionData.user.email);
      }
    } catch (_) {}
  }

  clearSession() {
    this.session = null;
    this.profile = null;
    this.recoveryPending = false;
    try {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
      localStorage.removeItem(APP_CONFIG.storageKeys.userId);
      localStorage.removeItem(APP_CONFIG.storageKeys.userEmail);
    } catch (_) {}
  }

  bindDelegatedEvents() {
    document.addEventListener('click', (e) => {
      const portal = document.getElementById('account-portal-root');
      if (!portal) return;

      const modeBtn = e.target.closest('[data-account-mode]');
      if (modeBtn && portal.contains(modeBtn)) {
        e.preventDefault();
        this.activeMode = modeBtn.getAttribute('data-account-mode') || 'login';
        this.hideAlert();
        this.syncUI();
        return;
      }

      const eyeBtn = e.target.closest('[data-toggle-password]');
      if (eyeBtn && portal.contains(eyeBtn)) {
        e.preventDefault();
        const targetId = eyeBtn.getAttribute('data-toggle-password');
        const input = targetId ? document.getElementById(targetId) : null;
        if (input) {
          const makeVisible = input.type === 'password';
          input.type = makeVisible ? 'text' : 'password';
          eyeBtn.textContent = makeVisible ? 'Hide' : 'Show';
        }
        return;
      }

      if (e.target.closest('#account-toggle-reset-btn')) {
        e.preventDefault();
        const resetBox = document.getElementById('account-reset-box');
        if (resetBox) {
          resetBox.hidden = !resetBox.hidden;
        }
        return;
      }

      if (e.target.closest('#account-goto-login-for-delete-btn')) {
        e.preventDefault();
        this.postLoginMode = 'delete';
        this.activeMode = 'login';
        this.hideAlert();
        this.syncUI();
        const emailInput = document.getElementById('account-login-email');
        if (emailInput) emailInput.focus();
        return;
      }

      if (e.target.closest('#account-signout-btn')) {
        e.preventDefault();
        this.handleSignOut();
        return;
      }

      if (e.target.closest('#account-clear-data-btn')) {
        e.preventDefault();
        this.handleClearData();
        return;
      }

      if (e.target.closest('#account-delete-submit-btn')) {
        e.preventDefault();
        this.handleDeleteAccount();
      }
    });

    document.addEventListener('submit', (e) => {
      const form = e.target;
      if (!form || !document.getElementById('account-portal-root')) return;

      if (form.id === 'account-login-form') {
        e.preventDefault();
        this.handleLogin();
      } else if (form.id === 'account-signup-form') {
        e.preventDefault();
        this.handleSignUp();
      } else if (form.id === 'account-reset-form') {
        e.preventDefault();
        this.handlePasswordResetRequest();
      } else if (form.id === 'account-recovery-form') {
        e.preventDefault();
        this.handleRecoveryPasswordUpdate();
      }
    });
  }

  getSupabaseHeaders(accessToken = null) {
    return {
      'apikey': APP_CONFIG.supabase.anonKey,
      'Authorization': `Bearer ${accessToken || APP_CONFIG.supabase.anonKey}`,
      'Content-Type': 'application/json',
    };
  }

  showAlert(type, message) {
    const box = document.getElementById('account-status-alert');
    if (!box) return;
    box.className = `account-alert account-alert-${type}`;
    box.textContent = message;
    box.hidden = false;
  }

  hideAlert() {
    const box = document.getElementById('account-status-alert');
    if (box) {
      box.hidden = true;
      box.textContent = '';
    }
  }

  setButtonBusy(buttonId, busy, busyLabel, idleLabel) {
    const btn = document.getElementById(buttonId);
    if (!btn) return;
    btn.disabled = busy;
    btn.textContent = busy ? busyLabel : idleLabel;
  }

  syncUI() {
    const root = document.getElementById('account-portal-root');
    if (!root) return;

    const configBanner = document.getElementById('account-config-banner');
    const isConfigured = Boolean(APP_CONFIG.supabase.url && APP_CONFIG.supabase.anonKey);
    if (configBanner) {
      configBanner.hidden = isConfigured;
    }

    if (this.pendingAlert) {
      this.showAlert(this.pendingAlert.type, this.pendingAlert.message);
      this.pendingAlert = null;
    }

    const receiptBox = document.getElementById('account-deleted-receipt');
    if (receiptBox) {
      receiptBox.hidden = !this.lastDeletionReceipt;
      if (this.lastDeletionReceipt) {
        const ts = document.getElementById('account-deleted-timestamp');
        const summary = document.getElementById('account-deleted-summary');
        if (ts) ts.textContent = this.lastDeletionReceipt.timestamp;
        if (summary) summary.textContent = this.lastDeletionReceipt.summary;
      }
    }

    // Mode tabs & panels
    root.querySelectorAll('[data-account-mode]').forEach((tab) => {
      if (!tab.classList.contains('terms-filter-pill')) return;
      const isSelected = tab.getAttribute('data-account-mode') === this.activeMode;
      tab.classList.toggle('active', isSelected);
      tab.setAttribute('aria-selected', String(isSelected));
    });

    const loginPanel = document.getElementById('account-panel-login');
    const signupPanel = document.getElementById('account-panel-signup');
    const deletePanel = document.getElementById('account-panel-delete');
    if (loginPanel) loginPanel.hidden = this.activeMode !== 'login';
    if (signupPanel) signupPanel.hidden = this.activeMode !== 'signup';
    if (deletePanel) deletePanel.hidden = this.activeMode !== 'delete';

    // Session & delete subviews
    const isSignedIn = Boolean(this.session?.access_token);
    const sessionCard = document.getElementById('account-session-card');
    const guestDeleteBox = document.getElementById('account-delete-guest-box');
    const authDeleteBox = document.getElementById('account-delete-auth-box');
    const recoveryCard = document.getElementById('account-recovery-card');

    if (sessionCard) sessionCard.hidden = !isSignedIn;
    if (guestDeleteBox) guestDeleteBox.hidden = isSignedIn;
    if (authDeleteBox) authDeleteBox.hidden = !isSignedIn;
    if (recoveryCard) recoveryCard.hidden = !(isSignedIn && this.recoveryPending);

    if (isSignedIn) {
      const user = this.session.user || {};
      const meta = user.user_metadata || {};
      const displayName = this.profile?.display_name || meta.full_name || meta.display_name || meta.username || 'Time Chart Member';
      const username = this.profile?.username || meta.username || (user.email ? user.email.split('@')[0] : 'member');
      const tier = (this.profile?.subscription_tier || 'free').replace('_', ' ').toUpperCase();

      const nameEl = document.getElementById('account-session-name');
      const emailEl = document.getElementById('account-session-email');
      const usernameEl = document.getElementById('account-session-username');
      const idEl = document.getElementById('account-session-id');
      const tierEl = document.getElementById('account-session-tier');

      if (nameEl) nameEl.textContent = displayName;
      if (emailEl) emailEl.textContent = user.email || '—';
      if (usernameEl) usernameEl.textContent = `@${username}`;
      if (idEl) idEl.textContent = user.id || '—';
      if (tierEl) tierEl.textContent = `${tier} TIER`;
    }
  }

  async parseAuthError(response, fallback) {
    try {
      const body = await response.json();
      return body.msg || body.error_description || body.message || body.error || fallback;
    } catch (_) {
      return fallback;
    }
  }

  async fetchCurrentUser() {
    if (!this.session?.access_token || !(await this.ensureConfigLoaded())) return null;
    const resp = await fetch(`${APP_CONFIG.supabase.url}/auth/v1/user`, {
      headers: this.getSupabaseHeaders(this.session.access_token),
    });
    if (!resp.ok) {
      if (resp.status === 401 || resp.status === 403) {
        this.clearSession();
      }
      return null;
    }
    const user = await resp.json();
    this.saveSession({ ...this.session, user });
    await this.fetchProfile();
    this.syncUI();
    return user;
  }

  async fetchProfile() {
    if (!this.session?.access_token || !this.session?.user?.id || !(await this.ensureConfigLoaded())) return null;
    try {
      const uid = encodeURIComponent(this.session.user.id);
      const resp = await fetch(
        `${APP_CONFIG.supabase.url}/rest/v1/user_profiles?user_id=eq.${uid}&select=username,display_name,subscription_tier&limit=1`,
        { headers: this.getSupabaseHeaders(this.session.access_token) }
      );
      if (resp.ok) {
        const rows = await resp.json();
        this.profile = Array.isArray(rows) && rows.length ? rows[0] : null;
      }
    } catch (_) {}
    return this.profile;
  }

  async handleLogin() {
    if (this.isBusy) return;
    if (!(await this.ensureConfigLoaded())) {
      this.showAlert('warning', 'Supabase web configuration is not active on this host yet. Use the in-app Delete Account path or email timechart011@gmail.com below.');
      return;
    }

    const email = (document.getElementById('account-login-email')?.value || '').trim();
    const password = document.getElementById('account-login-password')?.value || '';
    if (!email || !password) {
      this.showAlert('error', 'Please enter both your email address and password.');
      return;
    }

    this.isBusy = true;
    this.lastDeletionReceipt = null;
    this.hideAlert();
    this.setButtonBusy('account-login-submit-btn', true, 'Signing In...', 'Log In');

    try {
      const resp = await fetch(`${APP_CONFIG.supabase.url}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: this.getSupabaseHeaders(),
        body: JSON.stringify({ email, password }),
      });

      if (!resp.ok) {
        const msg = await this.parseAuthError(resp, 'Invalid email or password.');
        this.showAlert('error', msg);
        return;
      }

      const data = await resp.json();
      this.saveSession({
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        user: data.user,
      });
      await this.fetchProfile();

      this.activeMode = this.postLoginMode || 'delete';
      this.postLoginMode = null;

      toast.show({
        title: 'Signed In',
        message: `Welcome back, ${data.user?.email || 'Member'}.`,
        duration: 3000,
      });
      this.showAlert('success', 'Signed in successfully. You can review your account, clear app data, or delete your account below.');
    } catch (_) {
      this.showAlert('error', 'Network error while signing in. Please check your connection and try again.');
    } finally {
      this.isBusy = false;
      this.setButtonBusy('account-login-submit-btn', false, 'Signing In...', 'Log In');
      this.syncUI();
    }
  }

  async handleSignUp() {
    if (this.isBusy) return;
    if (!(await this.ensureConfigLoaded())) {
      this.showAlert('warning', 'Supabase web configuration is not active on this host yet. Please sign up inside the Time Chart Android app.');
      return;
    }

    const fullName = (document.getElementById('account-signup-name')?.value || '').trim();
    const rawUsername = (document.getElementById('account-signup-username')?.value || '').trim();
    const username = rawUsername.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase();
    const email = (document.getElementById('account-signup-email')?.value || '').trim();
    const password = document.getElementById('account-signup-password')?.value || '';
    const confirmPassword = document.getElementById('account-signup-confirm')?.value || '';
    const agreedTerms = Boolean(document.getElementById('account-signup-terms')?.checked);

    if (!fullName || username.length < 3 || username.length > 30) {
      this.showAlert('error', 'Enter your full name and a username (3–30 letters, numbers, or underscores).');
      return;
    }
    if (!email || !email.includes('@')) {
      this.showAlert('error', 'Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      this.showAlert('error', 'Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      this.showAlert('error', 'Passwords do not match.');
      return;
    }
    if (!agreedTerms) {
      this.showAlert('error', 'Please confirm you are 13+ and agree to the Terms of Service & Privacy Policy.');
      return;
    }

    this.isBusy = true;
    this.lastDeletionReceipt = null;
    this.hideAlert();
    this.setButtonBusy('account-signup-submit-btn', true, 'Creating Account...', 'Create Account');

    try {
      const resp = await fetch(`${APP_CONFIG.supabase.url}/auth/v1/signup`, {
        method: 'POST',
        headers: this.getSupabaseHeaders(),
        body: JSON.stringify({
          email,
          password,
          data: {
            username,
            full_name: fullName,
            display_name: fullName,
          },
        }),
      });

      if (!resp.ok) {
        const msg = await this.parseAuthError(resp, 'Unable to create account with those details.');
        this.showAlert('error', msg);
        return;
      }

      const data = await resp.json();
      if (data.access_token && data.user) {
        this.saveSession({
          access_token: data.access_token,
          refresh_token: data.refresh_token,
          user: data.user,
        });
        await this.fetchProfile();
        this.activeMode = 'delete';
        toast.show({
          title: 'Account Created',
          message: 'Your Time Chart account is ready and synced.',
          duration: 3500,
        });
        this.showAlert('success', 'Your Time Chart account has been created and signed in.');
      } else {
        this.activeMode = 'login';
        this.showAlert(
          'success',
          `Verification email sent to ${email}. Confirm your inbox link first, then log in above or inside the Time Chart app.`
        );
      }
    } catch (_) {
      this.showAlert('error', 'Network error while creating account. Please try again.');
    } finally {
      this.isBusy = false;
      this.setButtonBusy('account-signup-submit-btn', false, 'Creating Account...', 'Create Account');
      this.syncUI();
    }
  }

  async handlePasswordResetRequest() {
    if (this.isBusy) return;
    if (!(await this.ensureConfigLoaded())) {
      this.showAlert('warning', 'Supabase web configuration is not active on this host yet. Email timechart011@gmail.com to request account deletion.');
      return;
    }

    const email = (document.getElementById('account-reset-email')?.value || '').trim();
    if (!email || !email.includes('@')) {
      this.showAlert('error', 'Enter your registered email address to receive a password setup/reset link.');
      return;
    }

    this.isBusy = true;
    this.setButtonBusy('account-reset-submit-btn', true, 'Sending...', 'Send Reset Link');

    try {
      const redirectTo = `${window.location.origin}${window.location.pathname}`;
      const resp = await fetch(`${APP_CONFIG.supabase.url}/auth/v1/recover`, {
        method: 'POST',
        headers: this.getSupabaseHeaders(),
        body: JSON.stringify({ email, redirect_to: redirectTo }),
      });

      if (!resp.ok) {
        const msg = await this.parseAuthError(resp, 'Could not send reset email right now.');
        this.showAlert('error', msg);
        return;
      }

      this.showAlert(
        'success',
        `If ${email} is registered, a password setup/reset link has been sent. Check your inbox (and spam folder).`
      );
    } catch (_) {
      this.showAlert('error', 'Network error while requesting password reset.');
    } finally {
      this.isBusy = false;
      this.setButtonBusy('account-reset-submit-btn', false, 'Sending...', 'Send Reset Link');
    }
  }

  async handleRecoveryPasswordUpdate() {
    if (this.isBusy || !this.session?.access_token) return;
    const newPassword = document.getElementById('account-recovery-password')?.value || '';
    if (newPassword.length < 6) {
      this.showAlert('error', 'New password must be at least 6 characters long.');
      return;
    }

    this.isBusy = true;
    this.setButtonBusy('account-recovery-submit-btn', true, 'Saving...', 'Save New Password');

    try {
      const resp = await fetch(`${APP_CONFIG.supabase.url}/auth/v1/user`, {
        method: 'PUT',
        headers: this.getSupabaseHeaders(this.session.access_token),
        body: JSON.stringify({ password: newPassword }),
      });

      if (!resp.ok) {
        const msg = await this.parseAuthError(resp, 'Unable to update password.');
        this.showAlert('error', msg);
        return;
      }

      this.recoveryPending = false;
      this.showAlert('success', 'Your new password has been saved.');
      this.syncUI();
    } catch (_) {
      this.showAlert('error', 'Network error while updating password.');
    } finally {
      this.isBusy = false;
      this.setButtonBusy('account-recovery-submit-btn', false, 'Saving...', 'Save New Password');
    }
  }

  async handleSignOut() {
    if (this.isBusy) return;
    if (this.session?.access_token && APP_CONFIG.supabase.url && APP_CONFIG.supabase.anonKey) {
      fetch(`${APP_CONFIG.supabase.url}/auth/v1/logout`, {
        method: 'POST',
        headers: this.getSupabaseHeaders(this.session.access_token),
      }).catch(() => {});
    }
    this.clearSession();
    this.activeMode = 'login';
    this.hideAlert();
    toast.show({ title: 'Signed Out', message: 'You have been signed out of the web portal.', duration: 2500 });
    this.syncUI();
  }

  async wipeUserStorage({ includeProfile = false } = {}) {
    const userId = this.session?.user?.id;
    const accessToken = this.session?.access_token;
    if (!userId || !accessToken) return;

    const buckets = includeProfile
      ? DELETION_BUCKETS
      : DELETION_BUCKETS.filter((b) => b !== 'user-avatars');

    await Promise.all(buckets.map((bucket) => this.wipeFolderRecursively(bucket, userId, accessToken, 0)));
  }

  async wipeFolderRecursively(bucket, folderPath, accessToken, depth = 0) {
    if (depth >= 10) return;
    try {
      const listResp = await fetch(`${APP_CONFIG.supabase.url}/storage/v1/object/list/${bucket}`, {
        method: 'POST',
        headers: this.getSupabaseHeaders(accessToken),
        body: JSON.stringify({
          prefix: folderPath,
          limit: 1000,
          offset: 0,
          sortBy: { column: 'name', order: 'asc' },
        }),
      });
      if (!listResp.ok) return;

      const items = await listResp.json();
      if (!Array.isArray(items) || !items.length) return;

      const filesToDelete = [];
      for (const item of items) {
        if (!item?.name) continue;
        const fullPath = `${folderPath}/${item.name}`;
        if (!item.id) {
          await this.wipeFolderRecursively(bucket, fullPath, accessToken, depth + 1);
        } else {
          filesToDelete.push(fullPath);
        }
      }

      if (filesToDelete.length) {
        await fetch(`${APP_CONFIG.supabase.url}/storage/v1/object/${bucket}`, {
          method: 'DELETE',
          headers: this.getSupabaseHeaders(accessToken),
          body: JSON.stringify({ prefixes: filesToDelete }),
        });
      }
    } catch (_) {
      // Non-fatal: DB triggers also purge referenced media rows during deletion
    }
  }

  async handleClearData() {
    if (this.isBusy || !this.session?.access_token) return;
    const confirmText = (document.getElementById('account-clear-confirm-input')?.value || '').trim();
    if (confirmText !== 'CLEAR DATA') {
      this.showAlert('error', 'Please type CLEAR DATA exactly to confirm clearing your synced app data.');
      return;
    }

    this.isBusy = true;
    this.hideAlert();
    this.setButtonBusy('account-clear-data-btn', true, 'Clearing Data...', 'Clear App Data Only');

    try {
      await this.wipeUserStorage({ includeProfile: false });

      const rpcResp = await fetch(`${APP_CONFIG.supabase.url}/rest/v1/rpc/clear_user_data`, {
        method: 'POST',
        headers: this.getSupabaseHeaders(this.session.access_token),
        body: '{}',
      });

      if (!rpcResp.ok) {
        const msg = await this.parseAuthError(rpcResp, 'Could not clear app data. Try signing in again.');
        this.showAlert('error', msg);
        return;
      }

      const confirmInput = document.getElementById('account-clear-confirm-input');
      if (confirmInput) confirmInput.value = '';

      toast.show({
        title: 'App Data Cleared',
        message: 'Your synced data was cleared while keeping your login account active.',
        duration: 4000,
      });
      this.showAlert('success', 'All tasks, goals, StudyBook notes, diary entries, posts, chats, and cloud media were wiped. Your login account remains active.');
    } catch (_) {
      this.showAlert('error', 'Network error while clearing data. Please try again.');
    } finally {
      this.isBusy = false;
      this.setButtonBusy('account-clear-data-btn', false, 'Clearing Data...', 'Clear App Data Only');
    }
  }

  async handleDeleteAccount() {
    if (this.isBusy || !this.session?.access_token) return;
    const ack = Boolean(document.getElementById('account-delete-ack')?.checked);
    const confirmText = (document.getElementById('account-delete-confirm-input')?.value || '').trim();

    if (!ack) {
      this.showAlert('error', 'Please check the acknowledgment box confirming permanent deletion.');
      return;
    }
    if (confirmText !== 'DELETE') {
      this.showAlert('error', 'Please type DELETE exactly in uppercase to confirm permanent account deletion.');
      return;
    }

    const deletedEmail = this.session.user?.email || 'your account';
    this.isBusy = true;
    this.hideAlert();
    this.setButtonBusy('account-delete-submit-btn', true, 'Deleting Permanently...', 'Permanently Delete My Account');

    try {
      await this.wipeUserStorage({ includeProfile: true });

      const rpcResp = await fetch(`${APP_CONFIG.supabase.url}/rest/v1/rpc/delete_own_account`, {
        method: 'POST',
        headers: this.getSupabaseHeaders(this.session.access_token),
        body: '{}',
      });

      if (!rpcResp.ok) {
        const msg = await this.parseAuthError(rpcResp, 'Account deletion failed. Try signing out and logging back in first.');
        this.showAlert('error', msg);
        return;
      }

      this.clearSession();
      this.lastDeletionReceipt = {
        timestamp: new Date().toLocaleString(),
        summary: `Account (${deletedEmail}), authentication record, uploaded cloud media, and associated Time Chart records were permanently deleted.`,
      };
      this.activeMode = 'delete';
      toast.show({
        title: 'Account Deleted',
        message: 'Your Time Chart account and associated data have been permanently removed.',
        duration: 5000,
      });
    } catch (_) {
      this.showAlert('error', 'Network error during account deletion. Please try again or email timechart011@gmail.com.');
    } finally {
      this.isBusy = false;
      this.setButtonBusy('account-delete-submit-btn', false, 'Deleting Permanently...', 'Permanently Delete My Account');
      this.syncUI();
    }
  }
}

export const accountController = new AccountController();
