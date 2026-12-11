/**
 * NextGen Page Controller - Dedicated Delete Account & Data Center
 * Handles Google Play compliant online Sign-In to Delete, Clear App Data Only,
 * Permanent Account Deletion across all 9 storage buckets + delete_own_account RPC.
 */

import { APP_CONFIG } from '../core/config.js?v=94';
import { toast } from '../components/toast.js?v=94';
import {
  isSupabaseConfigured,
  supabaseHeaders,
  loadStoredSession,
  saveStoredSession,
  clearStoredSession,
  parseSupabaseError,
  setButtonBusy,
  copyPortalText,
  clearUserStorageBuckets,
  fetchUserProfile,
  refreshSupabaseSession,
  ensureFreshSession,
} from '../core/supabase-portal.js?v=94';

export class DeleteAccountController {
  constructor() {
    this.isInitialized = false;
    this.session = null;
    this.profile = null;
    this.lastDeletionReceipt = null;
  }

  async init() {
    if (!this.isInitialized) {
      this.isInitialized = true;
      this.bindEvents();
    }

    if (!isSupabaseConfigured() && typeof APP_CONFIG.loadEnv === 'function') {
      await APP_CONFIG.loadEnv();
    }

    if (!isSupabaseConfigured()) {
      this.session = null;
      this.profile = null;
      this.render();
      return;
    }

    this.session = await ensureFreshSession();
    if (this.session) {
      await this.loadSignedInContext();
    }
    this.render();
  }

  bindEvents() {
    document.addEventListener('click', async (e) => {
      if (!document.getElementById('delete-account-root')) return;

      const eyeBtn = e.target.closest('[data-toggle-del-password]');
      if (eyeBtn) {
        const input = document.getElementById('del-login-password');
        if (input) {
          const showing = input.type === 'text';
          input.type = showing ? 'password' : 'text';
          eyeBtn.textContent = showing ? 'Show' : 'Hide';
        }
        return;
      }

      const copyBtn = e.target.closest('[data-copy-email]');
      if (copyBtn) {
        const email = copyBtn.getAttribute('data-copy-email');
        if (email && await copyPortalText(email)) {
          toast.success({ title: 'Email Copied', message: `${email} copied to clipboard.` });
        }
        return;
      }

      if (e.target.closest('#del-signout-btn')) {
        await this.signOut();
        return;
      }

      if (e.target.closest('#del-clear-data-btn')) {
        await this.handleClearData();
        return;
      }

      if (e.target.closest('#del-delete-submit-btn')) {
        await this.handleDeleteAccount();
      }
    });

    document.addEventListener('submit', async (e) => {
      if (!document.getElementById('delete-account-root')) return;
      if (e.target.id === 'del-login-form') {
        e.preventDefault();
        await this.handleLogin();
      }
    });
  }

  showAlert(type, message) {
    const el = document.getElementById('del-status-alert');
    if (!el) return;
    el.className = `account-alert account-alert-${type}`;
    el.textContent = message;
    el.hidden = false;
  }

  hideAlert() {
    const el = document.getElementById('del-status-alert');
    if (el) el.hidden = true;
  }

  async loadSignedInContext() {
    if (!this.session?.access_token || !this.session?.user?.id) return false;
    try {
      let profile = await fetchUserProfile(this.session.access_token, this.session.user.id);
      if (profile === null && this.session.refresh_token) {
        const refreshed = await refreshSupabaseSession(this.session.refresh_token);
        if (refreshed) {
          this.session = refreshed;
          profile = await fetchUserProfile(this.session.access_token, this.session.user.id);
        }
      }
      this.profile = profile;
      return true;
    } catch (_) {
      return false;
    }
  }

  render() {
    const root = document.getElementById('delete-account-root');
    if (!root) return;

    const configBanner = document.getElementById('del-config-banner');
    if (configBanner) configBanner.hidden = isSupabaseConfigured();

    const receiptBox = document.getElementById('del-deleted-receipt');
    if (receiptBox) {
      receiptBox.hidden = !this.lastDeletionReceipt;
      if (this.lastDeletionReceipt) {
        const ts = document.getElementById('del-deleted-timestamp');
        const summary = document.getElementById('del-deleted-summary');
        if (ts) ts.textContent = this.lastDeletionReceipt.timestamp;
        if (summary) summary.textContent = this.lastDeletionReceipt.summary;
      }
    }

    const signedIn = Boolean(this.session?.access_token);
    const outView = document.getElementById('del-signed-out-view');
    const inView = document.getElementById('del-signed-in-view');
    if (outView) outView.hidden = signedIn;
    if (inView) inView.hidden = !signedIn;

    if (signedIn) {
      const emailPill = document.getElementById('del-user-email-pill');
      const username = this.profile?.username ? `@${this.profile.username} • ` : '';
      const email = this.profile?.email || this.session?.user?.email || 'Verified Account';
      if (emailPill) emailPill.textContent = `${username}${email}`;
    }
  }

  async handleLogin() {
    this.hideAlert();
    if (!isSupabaseConfigured() && typeof APP_CONFIG.loadEnv === 'function') {
      await APP_CONFIG.loadEnv();
    }

    if (!isSupabaseConfigured()) {
      this.showAlert('warning', 'Supabase web configuration is not active on this host yet. Use the in-app Delete Account path or email timechart011@gmail.com below.');
      return;
    }

    const email = (document.getElementById('del-login-email')?.value || '').trim();
    const password = document.getElementById('del-login-password')?.value || '';
    if (!email || !password) {
      this.showAlert('error', 'Please enter your registered email address and password.');
      return;
    }

    setButtonBusy('del-login-submit-btn', true, 'Verifying...', 'Verify & Continue to Delete');
    try {
      const resp = await fetch(`${APP_CONFIG.supabase.url}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: supabaseHeaders(),
        body: JSON.stringify({ email, password }),
      });

      if (!resp.ok) {
        this.showAlert('error', await parseSupabaseError(resp, 'Invalid email or password.'));
        return;
      }

      const data = await resp.json();
      this.session = data;
      this.lastDeletionReceipt = null;
      saveStoredSession(data);
      await this.loadSignedInContext();

      this.showAlert('info', 'Identity verified. You can now clear app data or permanently delete your account below.');
      this.render();
    } catch (_) {
      this.showAlert('error', 'Network error while verifying credentials. Please try again.');
    } finally {
      setButtonBusy('del-login-submit-btn', false, 'Verifying...', 'Verify & Continue to Delete');
    }
  }

  async signOut() {
    const token = this.session?.access_token;
    clearStoredSession();
    this.session = null;
    this.profile = null;
    this.hideAlert();
    this.render();

    if (token && isSupabaseConfigured()) {
      try {
        await fetch(`${APP_CONFIG.supabase.url}/auth/v1/logout`, {
          method: 'POST',
          headers: supabaseHeaders(token),
        });
      } catch (_) {}
    }

    toast.info({ title: 'Signed Out', message: 'Signed out of the Delete Account portal.' });
  }

  async handleClearData() {
    this.hideAlert();
    if (!this.session?.access_token) return;

    const confirmText = (document.getElementById('del-clear-confirm-input')?.value || '').trim();
    if (confirmText !== 'CLEAR DATA') {
      this.showAlert('error', 'Please type CLEAR DATA exactly to confirm clearing your synced app data.');
      return;
    }

    setButtonBusy('del-clear-data-btn', true, 'Clearing Data...', 'Clear App Data Only');
    try {
      const freshSession = await ensureFreshSession();
      if (freshSession?.access_token) this.session = freshSession;
      await clearUserStorageBuckets(this.session.access_token, this.session.user?.id, false);
      const rpcResp = await fetch(`${APP_CONFIG.supabase.url}/rest/v1/rpc/clear_user_data`, {
        method: 'POST',
        headers: supabaseHeaders(this.session.access_token),
        body: JSON.stringify({}),
      });

      if (!rpcResp.ok) {
        this.showAlert('error', await parseSupabaseError(rpcResp, 'Could not clear app data. Try signing in again.'));
        return;
      }

      const confirmInput = document.getElementById('del-clear-confirm-input');
      if (confirmInput) confirmInput.value = '';
      this.showAlert('success', 'All synced productivity, StudyBook, social, chat, AI history, and media data were wiped cleanly. Login remains active.');
      toast.success({ title: 'App Data Cleared', message: 'Your synced data was cleared while keeping your login account active.' });
    } catch (_) {
      this.showAlert('error', 'Network error while clearing data. Please try again.');
    } finally {
      setButtonBusy('del-clear-data-btn', false, 'Clearing Data...', 'Clear App Data Only');
    }
  }

  async handleDeleteAccount() {
    this.hideAlert();
    if (!this.session?.access_token) return;

    const ack = Boolean(document.getElementById('del-delete-ack')?.checked);
    const confirmText = (document.getElementById('del-delete-confirm-input')?.value || '').trim();
    if (!ack) {
      this.showAlert('error', 'Please check the acknowledgment box confirming permanent deletion.');
      return;
    }
    if (confirmText !== 'DELETE') {
      this.showAlert('error', 'Please type DELETE exactly in uppercase to confirm permanent account deletion.');
      return;
    }

    const deletedEmail = this.session.user?.email || 'your account';
    setButtonBusy('del-delete-submit-btn', true, 'Deleting Permanently...', 'Permanently Delete My Account');

    try {
      const freshSession = await ensureFreshSession();
      if (freshSession?.access_token) this.session = freshSession;
      await clearUserStorageBuckets(this.session.access_token, this.session.user?.id, true);
      const rpcResp = await fetch(`${APP_CONFIG.supabase.url}/rest/v1/rpc/delete_own_account`, {
        method: 'POST',
        headers: supabaseHeaders(this.session.access_token),
        body: JSON.stringify({}),
      });

      if (!rpcResp.ok) {
        this.showAlert('error', await parseSupabaseError(rpcResp, 'Account deletion failed. Please sign in again or contact timechart011@gmail.com.'));
        return;
      }

      const ackEl = document.getElementById('del-delete-ack');
      const confirmInputEl = document.getElementById('del-delete-confirm-input');
      const clearInputEl = document.getElementById('del-clear-confirm-input');
      if (ackEl) ackEl.checked = false;
      if (confirmInputEl) confirmInputEl.value = '';
      if (clearInputEl) clearInputEl.value = '';

      clearStoredSession();
      this.session = null;
      this.profile = null;
      this.lastDeletionReceipt = {
        timestamp: new Date().toLocaleString(),
        summary: `Account (${deletedEmail}), authentication record, uploaded cloud media, and associated Time Chart records were permanently deleted.`,
      };
      toast.success({ title: 'Account Deleted', message: 'Your Time Chart account has been permanently erased.' });
      this.render();
    } catch (_) {
      this.showAlert('error', 'Network error while deleting account. Please check connection and retry.');
    } finally {
      setButtonBusy('del-delete-submit-btn', false, 'Deleting Permanently...', 'Permanently Delete My Account');
    }
  }
}

export const deleteAccountController = new DeleteAccountController();
