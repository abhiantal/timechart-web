/**
 * NextGen Page Controller - Full-Screen Feedback & Roadmap Portal
 * Orchestrates star rating, category/module tagging, identity auto-fill,
 * Supabase Cloud sync, offline queue retry, and live vault history.
 */

import { APP_CONFIG } from '../core/config.js?v=94';
import { toast } from '../components/toast.js?v=94';
import { $, escapeHtml } from '../utils/dom.js?v=94';
import { loadStoredSession, copyPortalText, ensureFreshSession } from '../core/supabase-portal.js?v=94';

const VAULT_STORAGE_KEY = 'nexgen_feedback_vault';

const RATING_DESCRIPTIONS = {
  1: '😡 1/5 — Needs Work & Polish',
  2: '😕 2/5 — Fair, Has Some Issues',
  3: '😐 3/5 — Average Experience',
  4: '😊 4/5 — Great & Very Useful',
  5: '🚀 5/5 — Superb! Absolutely Love It!',
};

const CATEGORY_PLACEHOLDERS = {
  'Feature Request': 'Describe the feature or workflow you would love to see added to Time Chart...',
  'Bug Report': 'What went wrong? Share steps to reproduce, device model, or screenshots via email if helpful...',
  'UI & Design': 'How does Time Chart look and feel to you? Thoughts on dark mode, clarity, animations, or layout...',
  'Performance': 'Any lag, slow loading, notification timing issue, or battery concern? Let our engineers know...',
  'General Feedback': 'Share your overall thoughts, praise, or questions directly with NextGen Technologies...',
};

function formatFeedbackDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export class FeedbackController {
  constructor() {
    this.eventsBound = false;
    this.globalHooksBound = false;
    this.selectedRating = 5;
    this.selectedCategory = 'Feature Request';
    this.selectedTags = new Set();
    this.isSubmitting = false;
    this.isRetryingVault = false;
    this.lastRefId = '';
  }

  setupGlobalHooks(navigateToFeedback) {
    if (this.globalHooksBound) return;
    this.globalHooksBound = true;

    window.addEventListener('online', () => {
      this.retryPendingVaultSubmissions();
    });

    window.addEventListener('nexgen:theme-change', () => {
      this.updateTelemetryBadge();
    });

    window.addEventListener('keydown', (e) => {
      if (e.altKey && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault();
        if (typeof navigateToFeedback === 'function') {
          navigateToFeedback();
        }
      }
    });
  }

  init() {
    if (!document.getElementById('feedback-portal-root')) return;

    if (!this.eventsBound) {
      this.eventsBound = true;
      this.bindDelegatedEvents();
    }

    this.updateRatingUI(this.selectedRating);
    this.syncCategoryUI(this.selectedCategory);
    this.autoFillIdentity();
    this.updateTelemetryBadge();
    this.updateCloudBadge();
    this.renderVaultHistory();
  }

  bindDelegatedEvents() {
    document.addEventListener('pointerover', (e) => {
      if (!document.getElementById('feedback-portal-root')) return;
      const starBtn = e.target.closest('.feedback-star-btn');
      if (!starBtn) return;
      const val = parseInt(starBtn.getAttribute('data-star-val'), 10);
      if (Number.isNaN(val)) return;
      document.querySelectorAll('#feedback-portal-root .feedback-star-btn').forEach((b) => {
        const bVal = parseInt(b.getAttribute('data-star-val'), 10);
        b.classList.toggle('hovered', bVal <= val);
      });
      const label = $('#feedback-rating-label');
      if (label) label.textContent = RATING_DESCRIPTIONS[val] || '';
    });

    document.addEventListener('pointerout', (e) => {
      if (!document.getElementById('feedback-portal-root')) return;
      const row = e.target.closest('#feedback-stars-row');
      if (!row || (e.relatedTarget && row.contains(e.relatedTarget))) return;
      document.querySelectorAll('#feedback-portal-root .feedback-star-btn').forEach((b) => {
        b.classList.remove('hovered');
      });
      const label = $('#feedback-rating-label');
      if (label) label.textContent = RATING_DESCRIPTIONS[this.selectedRating] || '';
    });

    document.addEventListener('input', (e) => {
      if (!document.getElementById('feedback-portal-root')) return;
      if (e.target && e.target.id === 'feedback-message') {
        this.updateCharCounter(e.target.value.length);
      }
    });

    document.addEventListener('click', async (e) => {
      if (!document.getElementById('feedback-portal-root')) return;

      const starBtn = e.target.closest('.feedback-star-btn');
      if (starBtn) {
        const val = parseInt(starBtn.getAttribute('data-star-val'), 10);
        if (!Number.isNaN(val)) {
          this.selectedRating = val;
          this.updateRatingUI(val);
        }
        return;
      }

      const catPill = e.target.closest('.feedback-cat-pill');
      if (catPill) {
        const category = catPill.getAttribute('data-category') || 'General Feedback';
        this.selectedCategory = category;
        this.syncCategoryUI(category);
        return;
      }

      const tagBtn = e.target.closest('.feedback-quick-tag');
      if (tagBtn) {
        const text = tagBtn.getAttribute('data-tag-text') || tagBtn.textContent.trim();
        if (this.selectedTags.has(text)) {
          this.selectedTags.delete(text);
          tagBtn.classList.remove('selected');
        } else {
          this.selectedTags.add(text);
          tagBtn.classList.add('selected');
        }
        return;
      }

      if (e.target.closest('#feedback-clear-msg-btn')) {
        const textarea = $('#feedback-message');
        if (textarea) {
          textarea.value = '';
          this.updateCharCounter(0);
          textarea.focus();
        }
        return;
      }

      if (e.target.closest('#feedback-submit-btn')) {
        await this.handleSubmit();
        return;
      }

      if (e.target.closest('#feedback-another-btn')) {
        this.resetForm();
        return;
      }

      if (e.target.closest('#feedback-copy-ref-btn')) {
        if (this.lastRefId && (await copyPortalText(this.lastRefId))) {
          toast.success({ title: 'Reference ID Copied', message: `${this.lastRefId} copied to clipboard.` });
        }
        return;
      }

      if (e.target.closest('#feedback-copy-support-email')) {
        if (await copyPortalText('timechart011@gmail.com')) {
          toast.success({ title: 'Support Email Copied', message: 'timechart011@gmail.com copied to clipboard.' });
        }
        return;
      }

      if (e.target.closest('#feedback-retry-sync-btn')) {
        await this.retryPendingVaultSubmissions(true);
        return;
      }

      if (e.target.closest('#feedback-clear-vault-btn')) {
        try {
          localStorage.removeItem(VAULT_STORAGE_KEY);
          this.renderVaultHistory();
          toast.info({ title: 'History Cleared', message: 'Local browser submission history has been cleared.' });
        } catch (_) {}
      }
    });
  }

  updateRatingUI(val) {
    document.querySelectorAll('#feedback-portal-root .feedback-star-btn').forEach((btn) => {
      const bVal = parseInt(btn.getAttribute('data-star-val'), 10);
      btn.classList.toggle('active', bVal <= val);
    });
    const label = $('#feedback-rating-label');
    if (label) {
      label.textContent = RATING_DESCRIPTIONS[val] || '';
    }
  }

  syncCategoryUI(category) {
    document.querySelectorAll('#feedback-portal-root .feedback-cat-pill').forEach((pill) => {
      pill.classList.toggle('active', (pill.getAttribute('data-category') || '') === category);
    });
    const textarea = $('#feedback-message');
    if (textarea) {
      textarea.placeholder = CATEGORY_PLACEHOLDERS[category] || 'Share your feedback...';
    }
  }

  updateCharCounter(len) {
    const counter = $('#feedback-char-counter');
    if (!counter) return;
    counter.textContent = `${len} / 1000`;
    counter.style.color = len > 900 ? '#EF4444' : '';
  }

  resetForm() {
    const formView = $('#feedback-form-view');
    const successView = $('#feedback-success-view');
    const subjectInput = $('#feedback-subject');
    const messageInput = $('#feedback-message');

    if (formView && successView) {
      formView.hidden = false;
      formView.style.display = 'block';
      successView.hidden = true;
      successView.style.display = 'none';
    }
    if (subjectInput) subjectInput.value = '';
    if (messageInput) messageInput.value = '';
    this.updateCharCounter(0);
    this.selectedRating = 5;
    this.updateRatingUI(5);
    this.selectedTags.clear();
    document.querySelectorAll('#feedback-portal-root .feedback-quick-tag').forEach((tag) => {
      tag.classList.remove('selected');
    });
  }

  autoFillIdentity() {
    const emailInput = $('#feedback-user-email');
    const nameInput = $('#feedback-user-name');
    const session = loadStoredSession();
    const sessUser = session?.user || null;

    if (nameInput && !nameInput.value && sessUser?.user_metadata?.full_name) {
      nameInput.value = sessUser.user_metadata.full_name;
    }

    if (emailInput && !emailInput.value) {
      const savedEmail = localStorage.getItem(APP_CONFIG.storageKeys.userEmail);
      const savedUserId = localStorage.getItem(APP_CONFIG.storageKeys.userId);
      if (sessUser?.email) {
        emailInput.value = sessUser.email;
      } else if (savedEmail) {
        emailInput.value = savedEmail;
      } else if (savedUserId && savedUserId.includes('@')) {
        emailInput.value = savedUserId;
      }
    }
  }

  async updateCloudBadge() {
    const chip = $('#feedback-cloud-chip');
    if (!chip) return;
    if (!APP_CONFIG.supabase.url && typeof APP_CONFIG.loadEnv === 'function') {
      await APP_CONFIG.loadEnv();
    }
    const configured = Boolean(APP_CONFIG.supabase.url && APP_CONFIG.supabase.anonKey);
    if (configured) {
      chip.innerHTML = `<span class="pulse-dot text-emerald" style="width:6px; height:6px; margin-right:6px;"></span>Supabase Cloud Connected`;
    } else {
      chip.innerHTML = `Offline Vault Backup Mode`;
    }
  }

  updateTelemetryBadge() {
    const badge = $('#feedback-telemetry-text');
    if (!badge) return;
    const browser = this.detectBrowser();
    const os = this.detectOS();
    const theme = document.documentElement.getAttribute('data-theme') || 'dark';
    const resolution = `${window.innerWidth}x${window.innerHeight}`;
    badge.textContent = `Client: ${browser} on ${os} • Viewport: ${resolution} • Theme: ${theme} • App v${APP_CONFIG.version}`;
  }

  detectBrowser() {
    const ua = navigator.userAgent;
    if (ua.includes('Firefox')) return 'Firefox';
    if (ua.includes('SamsungBrowser')) return 'Samsung Browser';
    if (ua.includes('Opera') || ua.includes('OPR')) return 'Opera';
    if (ua.includes('Edge') || ua.includes('Edg')) return 'Edge';
    if (ua.includes('Chrome')) return 'Chrome';
    if (ua.includes('Safari')) return 'Safari';
    return 'Web Browser';
  }

  detectOS() {
    const ua = navigator.userAgent;
    if (ua.includes('Win')) return 'Windows';
    if (ua.includes('Mac')) return 'macOS';
    if (ua.includes('Android')) return 'Android';
    if (ua.includes('iPhone') || ua.includes('iPad')) return 'iOS';
    if (ua.includes('Linux')) return 'Linux';
    return 'Desktop/Mobile';
  }

  async handleSubmit() {
    if (this.isSubmitting) return;

    const messageInput = $('#feedback-message');
    const subjectInput = $('#feedback-subject');
    const moduleSelect = $('#feedback-module-select');
    const nameInput = $('#feedback-user-name');
    const emailInput = $('#feedback-user-email');
    const submitBtn = $('#feedback-submit-btn');

    const message = (messageInput ? messageInput.value : '').trim();
    const subject = (subjectInput ? subjectInput.value : '').trim();
    const moduleArea = (moduleSelect ? moduleSelect.value : 'General App').trim();
    const name = (nameInput ? nameInput.value : '').trim() || 'Anonymous Explorer';
    const email = (emailInput ? emailInput.value : '').trim();

    if (!message || message.length < 3) {
      toast.warning({
        title: 'Message Required',
        message: 'Please write at least a few words so our team can understand your feedback.',
        duration: 3500,
      });
      if (messageInput) messageInput.focus();
      return;
    }

    this.isSubmitting = true;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = `
        <svg class="animate-spin" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <circle cx="12" cy="12" r="10" stroke-opacity="0.25"></circle>
          <path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor"></path>
        </svg>
        <span>Transmitting to Cloud...</span>
      `;
    }

    const tagsArray = Array.from(this.selectedTags);
    const feedbackRefId = `TC-FB-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const timestamp = new Date().toISOString();

    const richDescription = [
      `[Source: TIME_CHART_WEB_PORTAL]`,
      `[Ref: ${feedbackRefId}]`,
      name ? `User: ${name}` : null,
      email ? `Email: ${email}` : null,
      `Category: ${this.selectedCategory}`,
      moduleArea ? `Module: ${moduleArea}` : null,
      `Rating: ${this.selectedRating}/5`,
      tagsArray.length ? `Tags: ${tagsArray.join(', ')}` : null,
      subject ? `Subject: ${subject}` : null,
      `Client: ${this.detectBrowser()} on ${this.detectOS()} (${window.innerWidth}x${window.innerHeight})`,
      `Timestamp: ${timestamp}`,
      `----------------------------------------`,
      message,
    ].filter(Boolean).join('\n');

    const session = loadStoredSession();
    const storedUserId = session?.user?.id || localStorage.getItem(APP_CONFIG.storageKeys.userId) || null;

    const record = {
      id: feedbackRefId,
      user_id: storedUserId,
      category: this.selectedCategory,
      module: moduleArea,
      subject,
      rating: this.selectedRating,
      description: richDescription,
      preview: subject ? `${subject} — ${message}` : message,
      name,
      email,
      tags: tagsArray,
      created_at: timestamp,
      status: 'pending_sync',
    };

    this.saveToLocalVault(record);

    if (!APP_CONFIG.supabase.url && typeof APP_CONFIG.loadEnv === 'function') {
      await APP_CONFIG.loadEnv();
    }

    let syncedToCloud = false;
    try {
      if (APP_CONFIG.supabase.url && APP_CONFIG.supabase.anonKey) {
        syncedToCloud = await this.postFeedbackToCloud(
          this.selectedCategory,
          this.selectedRating,
          richDescription
        );
        if (syncedToCloud) {
          this.markVaultRecordSynced(feedbackRefId);
        }
      }
    } catch (err) {
      console.warn('[Feedback] Cloud sync deferred to local vault:', err);
    }

    this.isSubmitting = false;
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = `
        <span>Send Feedback to Cloud</span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <line x1="22" y1="2" x2="11" y2="13"></line>
          <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
        </svg>
      `;
    }

    this.lastRefId = feedbackRefId;
    this.renderVaultHistory();
    this.showSuccessView(feedbackRefId, syncedToCloud);

    const notifyToast = syncedToCloud ? toast.success.bind(toast) : toast.info.bind(toast);
    notifyToast({
      title: 'Feedback Received!',
      message: syncedToCloud ? 'Synced directly to Supabase Cloud.' : 'Saved safely in your browser vault.',
      duration: 3500,
    });
  }

  showSuccessView(refId, isCloudLive) {
    const formView = $('#feedback-form-view');
    const successView = $('#feedback-success-view');
    const refContainer = $('#feedback-ref-id');
    const statusPill = $('#feedback-status-pill');

    if (refContainer) refContainer.textContent = refId;

    if (statusPill) {
      if (isCloudLive) {
        statusPill.innerHTML = `
          <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:#10B981; margin-right:6px;"></span>
          <span>Delivered directly to Supabase Cloud</span>
        `;
        statusPill.style.color = '#10B981';
      } else {
        statusPill.innerHTML = `
          <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:#0284C7; margin-right:6px;"></span>
          <span>Saved in Local Vault &bull; Queued for Sync</span>
        `;
        statusPill.style.color = '#0284C7';
      }
    }

    if (formView && successView) {
      formView.hidden = true;
      formView.style.display = 'none';
      successView.hidden = false;
      successView.style.display = 'flex';
    }
  }

  getVault() {
    try {
      const raw = localStorage.getItem(VAULT_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  saveToLocalVault(record) {
    try {
      const vault = this.getVault();
      vault.unshift(record);
      if (vault.length > 20) vault.length = 20;
      localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(vault));
    } catch (_) {}
  }

  markVaultRecordSynced(refId) {
    try {
      const vault = this.getVault();
      const target = vault.find((r) => r.id === refId);
      if (target) {
        target.status = 'synced';
        localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(vault));
      }
    } catch (_) {}
  }

  renderVaultHistory() {
    const list = $('#feedback-history-list');
    const countBadge = $('#feedback-vault-count');
    const toolbar = $('#feedback-vault-toolbar');
    const retryBtn = $('#feedback-retry-sync-btn');
    if (!list) return;

    const vault = this.getVault();
    if (countBadge) {
      countBadge.textContent = `${vault.length} saved`;
    }

    const pendingCount = vault.filter((r) => r.status === 'pending_sync').length;
    if (toolbar) {
      toolbar.hidden = vault.length === 0;
    }
    if (retryBtn) {
      retryBtn.hidden = pendingCount === 0;
      if (pendingCount > 0) {
        retryBtn.textContent = `Retry Pending Sync (${pendingCount})`;
      }
    }

    if (!vault.length) {
      list.innerHTML = `<div class="feedback-history-empty">No feedback submitted from this browser yet. Your sent ideas and bug reports will appear here with sync receipts.</div>`;
      return;
    }

    list.innerHTML = vault.slice(0, 8).map((item) => {
      const isSynced = item.status === 'synced';
      const stars = '★'.repeat(Math.max(1, Math.min(5, Number(item.rating) || 5)));
      const preview = item.preview || (item.description ? item.description.split('----------------------------------------').pop().trim() : '');
      const moduleBadge = item.module ? ` &bull; ${escapeHtml(item.module)}` : '';
      return `
        <div class="feedback-history-item">
          <div class="feedback-history-top">
            <span class="feedback-history-cat">${escapeHtml(item.category || 'Feedback')}${moduleBadge}</span>
            <span class="feedback-history-stars" aria-label="${Number(item.rating) || 5} stars">${stars}</span>
          </div>
          <p class="feedback-history-msg">${escapeHtml(preview)}</p>
          <div class="feedback-history-meta">
            <span><code>${escapeHtml(item.id)}</code> &bull; ${escapeHtml(formatFeedbackDate(item.created_at))}</span>
            <span class="feedback-sync-pill ${isSynced ? 'is-synced' : 'is-pending'}">
              ${isSynced ? 'Cloud Synced' : 'Pending Sync'}
            </span>
          </div>
        </div>
      `;
    }).join('');
  }

  async postFeedbackToCloud(category, rating, description) {
    if (!APP_CONFIG.supabase.url || !APP_CONFIG.supabase.anonKey) return false;
    const activeSession = await ensureFreshSession();
    const bearer = activeSession?.access_token || APP_CONFIG.supabase.anonKey;

    try {
      const rpcResp = await fetch(`${APP_CONFIG.supabase.url}/rest/v1/rpc/submit_web_feedback`, {
        method: 'POST',
        headers: {
          apikey: APP_CONFIG.supabase.anonKey,
          Authorization: `Bearer ${bearer}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          p_category: category || 'General Feedback',
          p_rating: Number(rating) || 5,
          p_description: description || '',
        }),
      });
      if (rpcResp.ok) return true;

      // Clean fallback if authenticated and RPC route returned 404
      if (rpcResp.status === 404 && activeSession?.access_token && activeSession?.user?.id) {
        const directResp = await fetch(`${APP_CONFIG.supabase.url}/rest/v1/app_feedback`, {
          method: 'POST',
          headers: {
            apikey: APP_CONFIG.supabase.anonKey,
            Authorization: `Bearer ${activeSession.access_token}`,
            'Content-Type': 'application/json',
            Prefer: 'return=minimal',
          },
          body: JSON.stringify({
            category: category || 'General Feedback',
            rating: Number(rating) || 5,
            description: description || '',
            user_id: activeSession.user.id,
          }),
        });
        return directResp.ok;
      }

      const errText = await rpcResp.text().catch(() => '');
      console.warn('[Feedback] Cloud RPC rejected submission:', rpcResp.status, errText);
    } catch (err) {
      console.warn('[Feedback] Network error transmitting feedback:', err);
    }
    return false;
  }

  async retryPendingVaultSubmissions(manualTrigger = false) {
    if (this.isRetryingVault) return;
    this.isRetryingVault = true;
    try {
      const vault = this.getVault();
      const pending = vault.filter((r) => r.status === 'pending_sync');
      if (!pending.length) {
        if (manualTrigger) {
          toast.info({ title: 'Up to Date', message: 'No pending offline submissions left to sync.', duration: 2500 });
        }
        return;
      }

      if (!APP_CONFIG.supabase.url && typeof APP_CONFIG.loadEnv === 'function') {
        await APP_CONFIG.loadEnv();
      }
      if (!APP_CONFIG.supabase.url || !APP_CONFIG.supabase.anonKey) {
        if (manualTrigger) {
          toast.warning({
            title: 'Cloud Sync Unavailable',
            message: 'Public Supabase config is not active on this host.',
            duration: 3000,
          });
        }
        return;
      }

      let syncedCount = 0;
      for (const item of pending) {
        const ok = await this.postFeedbackToCloud(
          item.category,
          item.rating,
          item.description
        );
        if (ok) {
          item.status = 'synced';
          syncedCount += 1;
        }
      }

      localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(vault));
      this.renderVaultHistory();

      if (manualTrigger) {
        const notify = syncedCount > 0 ? toast.success.bind(toast) : toast.warning.bind(toast);
        notify({
          title: syncedCount > 0 ? 'Synced to Cloud' : 'Sync Pending',
          message: syncedCount > 0
            ? `${syncedCount} queued submission(s) synced.`
            : 'Unable to reach Supabase right now. Retained safely in local vault.',
          duration: 3000,
        });
      }
    } catch (_) {
      // Preserve queued records silently for next automatic retry
    } finally {
      this.isRetryingVault = false;
    }
  }
}

export const feedbackController = new FeedbackController();
