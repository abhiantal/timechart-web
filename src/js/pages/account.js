/**
 * NextGen Page Controller - Unified Account, Onboarding & Profile Portal
 * Orchestrates Log In, 3-Step Sign Up + Profile Onboarding, Live Username Checks,
 * Supabase Storage Avatar Upload, Complete Member Profile Showcase, Profile Editing,
 * Clear App Data, and Permanent Account Deletion.
 */

import { APP_CONFIG } from '../core/config.js?v=81';
import { toast } from '../components/toast.js?v=75';

const SESSION_STORAGE_KEY = 'nexgen_supabase_session';
const DRAFT_PREFIX = 'nexgen_pending_onboarding_';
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

const AFFILIATION_LABELS = {
  organization: 'Company / School',
  student: 'Student',
  freelance: 'Freelancer',
  creator: 'Solo Creator',
  individual: 'Independent / Personal',
};

const TIER_LABELS = {
  free: 'Free Core',
  pro: 'Pro (Achiever)',
  ultimate: 'Ultimate (Elite)',
  creator_vip: 'Creator & Mentor VIP',
  study_squad: 'Squad Family Pack',
  elite: 'Ultimate (Elite)',
  vip: 'Creator & Mentor VIP',
};

const BADGE_LABELS = {
  none: '',
  bronze: 'Bronze Pro',
  gold_crown: 'Gold Crown',
  verified_check: 'Verified VIP',
};

function isSafeHttpUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url.trim());
}

function getBrowserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch (_) {
    return 'UTC';
  }
}

function getInitials(name, username) {
  const source = (name || username || 'TC').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function sanitizeUsername(raw) {
  return (raw || '').trim().replace(/[^a-zA-Z0-9_]/g, '').toLowerCase();
}

async function copyToClipboard(text) {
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
    area.style.left = '-99999px';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch (_) {
    return false;
  }
}

export class AccountController {
  constructor() {
    this.isInitialized = false;
    this.guestMode = 'login';
    this.signupStep = 1;
    this.memberTab = 'profile';
    this.postLoginMode = null;
    this.allowOnboardingBypassForDelete = false;
    this.session = null;
    this.profile = null;
    this.referralInfo = null;
    this.isBusy = false;
    this.recoveryPending = false;
    this.lastDeletionReceipt = null;
    this.pendingAlert = null;
    this.editInitializedForUserId = null;
    this.onboardInitializedForUserId = null;

    this.affiliation = {
      signup: 'organization',
      onboard: 'organization',
      edit: 'organization',
    };

    this.avatarFiles = {
      signup: null,
      onboard: null,
      edit: null,
    };

    this.editRemoveAvatarRequested = false;
    this.usernameTimers = {};
    this.restoreSession();
  }

  /**
   * Parses Supabase Auth callback parameters from URL hash (#access_token=...&type=...).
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
      this.guestMode = 'login';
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
      this.memberTab = authType === 'recovery' ? 'profile' : this.postLoginMode || 'profile';
      this.fetchCurrentUser().catch(() => {});
      return true;
    }

    return false;
  }

  init(initialMode = null) {
    if (initialMode === 'login' || initialMode === 'signup' || initialMode === 'delete') {
      this.guestMode = initialMode;
      if (initialMode === 'delete') {
        this.memberTab = 'security';
        this.allowOnboardingBypassForDelete = true;
      } else {
        this.allowOnboardingBypassForDelete = false;
        this.memberTab = 'profile';
      }
    } else {
      this.allowOnboardingBypassForDelete = false;
    }

    if (!this.isInitialized) {
      this.isInitialized = true;
      this.bindDelegatedEvents();
    }

    // Auto-fill ?ref= code if present in query string
    try {
      const refCode = new URLSearchParams(window.location.search).get('ref');
      if (refCode) {
        const cleanRef = refCode.trim().toUpperCase();
        const sRef = document.getElementById('signup-referral-code');
        const oRef = document.getElementById('onboard-referral-code');
        if (sRef && !sRef.value) sRef.value = cleanRef;
        if (oRef && !oRef.value) oRef.value = cleanRef;
      }
    } catch (_) {}

    // Initialize browser timezone defaults once
    const sTz = document.getElementById('signup-timezone');
    if (sTz && !sTz.value) sTz.value = getBrowserTimezone();

    this.ensureConfigLoaded()
      .then(async (ok) => {
        if (!ok) return;
        if (this.session?.access_token && !this.session.user) {
          await this.fetchCurrentUser();
        } else if (this.session?.user?.id) {
          await this.fetchProfile();
          await this.fetchReferralInfo();
        }
      })
      .finally(() => {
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
    this.referralInfo = null;
    this.recoveryPending = false;
    this.allowOnboardingBypassForDelete = false;
    this.editInitializedForUserId = null;
    this.onboardInitializedForUserId = null;
    this.avatarFiles = { signup: null, onboard: null, edit: null };
    try {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
      localStorage.removeItem(APP_CONFIG.storageKeys.userId);
      localStorage.removeItem(APP_CONFIG.storageKeys.userEmail);
    } catch (_) {}
  }

  savePendingOnboardingDraft(email, draft) {
    if (!email) return;
    try {
      localStorage.setItem(`${DRAFT_PREFIX}${email.toLowerCase()}`, JSON.stringify(draft));
    } catch (_) {}
  }

  loadPendingOnboardingDraft(email) {
    if (!email) return null;
    try {
      const raw = localStorage.getItem(`${DRAFT_PREFIX}${email.toLowerCase()}`);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  clearPendingOnboardingDraft(email) {
    if (!email) return;
    try {
      localStorage.removeItem(`${DRAFT_PREFIX}${email.toLowerCase()}`);
    } catch (_) {}
  }

  isOnboardingComplete() {
    return Boolean(this.profile && this.profile.onboarding_completed === true);
  }

  bindDelegatedEvents() {
    document.addEventListener('click', (e) => {
      const portal = document.getElementById('account-portal-root');
      if (!portal) return;

      // Guest mode pills
      const modeBtn = e.target.closest('[data-account-mode]');
      if (modeBtn && portal.contains(modeBtn)) {
        e.preventDefault();
        this.guestMode = modeBtn.getAttribute('data-account-mode') || 'login';
        this.hideAlert();
        this.syncUI();
        return;
      }

      // Sign-up wizard step pills
      const stepNav = e.target.closest('[data-signup-step-nav]');
      if (stepNav && portal.contains(stepNav)) {
        e.preventDefault();
        const targetStep = parseInt(stepNav.getAttribute('data-signup-step-nav') || '1', 10);
        if (targetStep < this.signupStep || this.validateSignupStep(this.signupStep)) {
          this.signupStep = targetStep;
          this.syncSignupWizardUI();
        }
        return;
      }

      if (e.target.closest('#signup-next-1-btn')) {
        e.preventDefault();
        if (this.validateSignupStep(1)) {
          this.hideAlert();
          this.signupStep = 2;
          this.syncSignupWizardUI();
        }
        return;
      }

      if (e.target.closest('#signup-prev-2-btn')) {
        e.preventDefault();
        this.hideAlert();
        this.signupStep = 1;
        this.syncSignupWizardUI();
        return;
      }

      if (e.target.closest('#signup-next-2-btn')) {
        e.preventDefault();
        if (this.validateSignupStep(2)) {
          this.hideAlert();
          this.signupStep = 3;
          this.syncSignupWizardUI();
        }
        return;
      }

      if (e.target.closest('#signup-prev-3-btn')) {
        e.preventDefault();
        this.hideAlert();
        this.signupStep = 2;
        this.syncSignupWizardUI();
        return;
      }

      // Member dashboard tabs
      const memberTabBtn = e.target.closest('[data-member-tab]');
      if (memberTabBtn && portal.contains(memberTabBtn)) {
        e.preventDefault();
        this.memberTab = memberTabBtn.getAttribute('data-member-tab') || 'profile';
        if (this.memberTab === 'security') {
          this.allowOnboardingBypassForDelete = true;
        }
        this.hideAlert();
        this.syncUI();
        return;
      }

      // Affiliation chips (signup / onboard / edit)
      const affChip = e.target.closest('[data-aff-value]');
      if (affChip && portal.contains(affChip)) {
        e.preventDefault();
        const target = affChip.getAttribute('data-aff-target');
        const value = affChip.getAttribute('data-aff-value');
        if (target && value) {
          this.affiliation[target] = value;
          this.syncAffiliationUI(target);
        }
        return;
      }

      // Password eye toggles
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
        if (resetBox) resetBox.hidden = !resetBox.hidden;
        return;
      }

      if (e.target.closest('#account-goto-login-for-delete-btn')) {
        e.preventDefault();
        this.postLoginMode = 'delete';
        this.guestMode = 'login';
        this.hideAlert();
        this.syncUI();
        document.getElementById('account-login-email')?.focus();
        return;
      }

      if (e.target.closest('#onboard-delete-shortcut-btn')) {
        e.preventDefault();
        this.allowOnboardingBypassForDelete = true;
        this.memberTab = 'security';
        this.hideAlert();
        this.syncUI();
        return;
      }

      if (e.target.closest('#profile-edit-quick-btn')) {
        e.preventDefault();
        this.memberTab = 'edit';
        this.hideAlert();
        this.syncUI();
        return;
      }

      if (e.target.closest('#edit-profile-cancel-btn')) {
        e.preventDefault();
        this.memberTab = 'profile';
        this.hideAlert();
        this.syncUI();
        return;
      }

      if (e.target.closest('#account-signout-btn') || e.target.closest('#onboard-signout-btn')) {
        e.preventDefault();
        this.handleSignOut();
        return;
      }

      if (e.target.closest('#onboard-check-username-btn')) {
        e.preventDefault();
        this.checkUsernameAvailability('onboard');
        return;
      }

      if (e.target.closest('#edit-check-username-btn')) {
        e.preventDefault();
        this.checkUsernameAvailability('edit');
        return;
      }

      if (e.target.closest('#signup-avatar-clear-btn')) {
        e.preventDefault();
        this.clearAvatarSelection('signup');
        return;
      }

      if (e.target.closest('#onboard-avatar-clear-btn')) {
        e.preventDefault();
        this.clearAvatarSelection('onboard');
        return;
      }

      if (e.target.closest('#edit-avatar-clear-btn')) {
        e.preventDefault();
        this.editRemoveAvatarRequested = true;
        this.clearAvatarSelection('edit', { forceBlank: true });
        return;
      }

      if (e.target.closest('#profile-copy-username-btn')) {
        e.preventDefault();
        const uname = this.profile?.username ? `@${this.profile.username}` : '';
        copyToClipboard(uname).then((ok) => {
          if (ok) toast.show({ title: 'Copied', message: `${uname} copied to clipboard.`, duration: 2200 });
        });
        return;
      }

      if (e.target.closest('#profile-copy-userid-btn')) {
        e.preventDefault();
        const uid = this.session?.user?.id || '';
        copyToClipboard(uid).then((ok) => {
          if (ok) toast.show({ title: 'Copied', message: 'User ID copied to clipboard.', duration: 2200 });
        });
        return;
      }

      if (e.target.closest('#profile-copy-referral-btn')) {
        e.preventDefault();
        const link = this.referralInfo?.referral_link || '';
        copyToClipboard(link).then((ok) => {
          if (ok) toast.show({ title: 'Copied Referral Link', message: 'Your invite link is ready to share.', duration: 2500 });
        });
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

    document.addEventListener('change', (e) => {
      const target = e.target;
      if (!target || !document.getElementById('account-portal-root')) return;

      if (target.id === 'signup-avatar-file') {
        this.handleAvatarFileSelected('signup', target.files?.[0] || null);
      } else if (target.id === 'onboard-avatar-file') {
        this.handleAvatarFileSelected('onboard', target.files?.[0] || null);
      } else if (target.id === 'edit-avatar-file') {
        this.editRemoveAvatarRequested = false;
        this.handleAvatarFileSelected('edit', target.files?.[0] || null);
      }
    });

    document.addEventListener('input', (e) => {
      const target = e.target;
      if (!target || !document.getElementById('account-portal-root')) return;

      if (target.id === 'signup-about') {
        const counter = document.getElementById('signup-about-count');
        if (counter) counter.textContent = `${target.value.length} / 500`;
      } else if (target.id === 'onboard-about') {
        const counter = document.getElementById('onboard-about-count');
        if (counter) counter.textContent = `${target.value.length} / 500`;
      } else if (target.id === 'edit-about') {
        const counter = document.getElementById('edit-about-count');
        if (counter) counter.textContent = `${target.value.length} / 500`;
      } else if (target.id === 'onboard-username') {
        this.scheduleUsernameCheck('onboard');
      } else if (target.id === 'edit-username') {
        this.scheduleUsernameCheck('edit');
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
        if (this.signupStep < 3) {
          if (this.validateSignupStep(this.signupStep)) {
            this.hideAlert();
            this.signupStep += 1;
            this.syncSignupWizardUI();
          }
          return;
        }
        this.handleSignUp();
      } else if (form.id === 'account-onboarding-form') {
        e.preventDefault();
        this.handleSaveProfile('onboard');
      } else if (form.id === 'account-edit-form') {
        e.preventDefault();
        this.handleSaveProfile('edit');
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

  validateSignupStep(step) {
    if (step === 1) {
      const fullName = (document.getElementById('account-signup-name')?.value || '').trim();
      const username = sanitizeUsername(document.getElementById('account-signup-username')?.value || '');
      const email = (document.getElementById('account-signup-email')?.value || '').trim();
      const password = document.getElementById('account-signup-password')?.value || '';
      const confirm = document.getElementById('account-signup-confirm')?.value || '';
      const agreed = Boolean(document.getElementById('account-signup-terms')?.checked);

      if (!fullName || fullName.length < 2) {
        this.showAlert('error', 'Please enter your full name.');
        return false;
      }
      if (username.length < 3 || username.length > 30) {
        this.showAlert('error', 'Username must be 3–30 characters using letters, numbers, or underscores.');
        return false;
      }
      if (!email || !email.includes('@')) {
        this.showAlert('error', 'Please enter a valid email address.');
        return false;
      }
      if (password.length < 6) {
        this.showAlert('error', 'Password must be at least 6 characters long.');
        return false;
      }
      if (password !== confirm) {
        this.showAlert('error', 'Passwords do not match.');
        return false;
      }
      if (!agreed) {
        this.showAlert('error', 'Please confirm you are 13+ and agree to the Terms of Service & Privacy Policy.');
        return false;
      }
      const fallbackEl = document.getElementById('signup-avatar-preview-fallback');
      if (fallbackEl) fallbackEl.textContent = getInitials(fullName, username);
      return true;
    }

    if (step === 2) {
      const address = (document.getElementById('signup-address')?.value || '').trim();
      const aff = this.affiliation.signup;
      const orgName = (document.getElementById('signup-org-name')?.value || '').trim();
      const orgRole = (document.getElementById('signup-org-role')?.value || '').trim();

      if (!address) {
        this.showAlert('error', 'Please enter your city or location to complete onboarding.');
        return false;
      }
      if ((aff === 'organization' || aff === 'student') && !orgName) {
        this.showAlert('error', aff === 'student' ? 'Please enter your school or university name.' : 'Please enter your organization name.');
        return false;
      }
      if (aff !== 'individual' && !orgRole) {
        this.showAlert('error', 'Please enter your role, title, or primary focus.');
        return false;
      }
      return true;
    }

    if (step === 3) {
      const about = (document.getElementById('signup-about')?.value || '').trim();
      if (!about) {
        this.showAlert('error', 'Please write a short bio in About Me to complete your profile onboarding.');
        return false;
      }
      return true;
    }

    return true;
  }

  syncSignupWizardUI() {
    const badge = document.getElementById('signup-step-badge');
    if (badge) badge.textContent = `Step ${this.signupStep} of 3`;

    document.querySelectorAll('[data-signup-step-nav]').forEach((btn) => {
      const s = parseInt(btn.getAttribute('data-signup-step-nav') || '1', 10);
      btn.classList.toggle('active', s === this.signupStep);
      btn.classList.toggle('is-complete', s < this.signupStep);
    });

    [1, 2, 3].forEach((n) => {
      const pane = document.getElementById(`signup-step-${n}`);
      if (pane) pane.hidden = n !== this.signupStep;
    });

    this.syncAffiliationUI('signup');
  }

  syncAffiliationUI(prefix) {
    const current = this.affiliation[prefix] || 'organization';
    const group = document.getElementById(`${prefix}-affiliation-group`);
    if (group) {
      group.querySelectorAll('[data-aff-value]').forEach((btn) => {
        btn.classList.toggle('active', btn.getAttribute('data-aff-value') === current);
      });
    }

    const orgFieldsWrap = document.getElementById(`${prefix}-org-fields`);
    const nameLabel = document.getElementById(`${prefix}-org-name-label`);
    const locLabel = document.getElementById(`${prefix}-org-location-label`);
    const roleLabel = document.getElementById(`${prefix}-org-role-label`);

    if (orgFieldsWrap) {
      orgFieldsWrap.hidden = current === 'individual';
    }

    if (current === 'student') {
      if (nameLabel) nameLabel.textContent = 'University / School *';
      if (locLabel) locLabel.textContent = 'Campus / City Location';
      if (roleLabel) roleLabel.textContent = 'Field of Study / Academic Role *';
    } else if (current === 'freelance') {
      if (nameLabel) nameLabel.textContent = 'Studio / Agency Name (Optional)';
      if (locLabel) locLabel.textContent = 'Base Location / Remote';
      if (roleLabel) roleLabel.textContent = 'Professional Role / Specialty *';
    } else if (current === 'creator') {
      if (nameLabel) nameLabel.textContent = 'Project / Brand Name (Optional)';
      if (locLabel) locLabel.textContent = 'Base Location (Optional)';
      if (roleLabel) roleLabel.textContent = 'Creator Role / Focus *';
    } else if (current === 'individual') {
      if (roleLabel) roleLabel.textContent = 'Headline or Primary Focus (Optional)';
    } else {
      if (nameLabel) nameLabel.textContent = 'Organization Name *';
      if (locLabel) locLabel.textContent = 'Organization Location';
      if (roleLabel) roleLabel.textContent = 'Your Role / Job Title *';
    }
  }

  handleAvatarFileSelected(prefix, file) {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      this.showAlert('error', 'Please choose a PNG, JPG, or WEBP image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      this.showAlert('error', 'Avatar image must be 5 MB or smaller.');
      return;
    }
    this.avatarFiles[prefix] = file;

    const img = document.getElementById(`${prefix}-avatar-preview-img`);
    const fallback = document.getElementById(`${prefix}-avatar-preview-fallback`);
    const clearBtn = document.getElementById(`${prefix}-avatar-clear-btn`);
    const reader = new FileReader();
    reader.onload = () => {
      if (img && typeof reader.result === 'string') {
        img.src = reader.result;
        img.hidden = false;
      }
      if (fallback) fallback.hidden = true;
      if (clearBtn) clearBtn.hidden = false;
    };
    reader.readAsDataURL(file);
  }

  clearAvatarSelection(prefix, { forceBlank = false } = {}) {
    this.avatarFiles[prefix] = null;
    const input = document.getElementById(`${prefix}-avatar-file`);
    if (input) input.value = '';

    const img = document.getElementById(`${prefix}-avatar-preview-img`);
    const fallback = document.getElementById(`${prefix}-avatar-preview-fallback`);
    const clearBtn = document.getElementById(`${prefix}-avatar-clear-btn`);

    const existingUrl = !forceBlank && prefix !== 'signup' ? this.profile?.profile_url : null;
    if (img) {
      if (isSafeHttpUrl(existingUrl)) {
        img.src = existingUrl;
        img.hidden = false;
        if (fallback) fallback.hidden = true;
        if (clearBtn) clearBtn.hidden = false;
      } else {
        img.removeAttribute('src');
        img.hidden = true;
        if (fallback) fallback.hidden = false;
        if (clearBtn) clearBtn.hidden = prefix !== 'edit';
      }
    }
  }

  scheduleUsernameCheck(prefix) {
    clearTimeout(this.usernameTimers[prefix]);
    this.usernameTimers[prefix] = setTimeout(() => {
      this.checkUsernameAvailability(prefix);
    }, 380);
  }

  async checkUsernameAvailability(prefix) {
    const input = document.getElementById(`${prefix}-username`);
    const feedback = document.getElementById(`${prefix}-username-feedback`);
    const suggestionsBox = document.getElementById(`${prefix}-username-suggestions`);
    if (!input || !feedback) return true;

    const username = sanitizeUsername(input.value);
    if (username !== input.value) {
      input.value = username;
    }

    if (username.length < 3 || username.length > 30 || !/^[a-zA-Z0-9_]{3,30}$/.test(username)) {
      feedback.textContent = 'Username must be 3–30 letters, numbers, or underscores.';
      feedback.style.color = 'var(--color-rose)';
      if (suggestionsBox) suggestionsBox.hidden = true;
      return false;
    }

    if (this.profile?.username && username.toLowerCase() === this.profile.username.toLowerCase()) {
      feedback.textContent = 'Current username';
      feedback.style.color = 'var(--color-emerald)';
      if (suggestionsBox) suggestionsBox.hidden = true;
      return true;
    }

    if (!this.session?.access_token || !(await this.ensureConfigLoaded())) {
      feedback.textContent = 'Valid username format';
      feedback.style.color = 'var(--color-emerald)';
      return true;
    }

    feedback.textContent = 'Checking availability...';
    feedback.style.color = 'var(--text-muted)';

    try {
      const resp = await fetch(`${APP_CONFIG.supabase.url}/rest/v1/rpc/check_username_available`, {
        method: 'POST',
        headers: this.getSupabaseHeaders(this.session.access_token),
        body: JSON.stringify({
          p_username: username,
          p_exclude_user_id: this.session.user?.id || null,
        }),
      });
      if (!resp.ok) {
        feedback.textContent = '';
        return true;
      }
      const available = await resp.json();
      if (available === true) {
        feedback.textContent = `@${username} is available`;
        feedback.style.color = 'var(--color-emerald)';
        if (suggestionsBox) suggestionsBox.hidden = true;
        return true;
      }

      feedback.textContent = `@${username} is already taken. Try a suggestion:`;
      feedback.style.color = 'var(--color-rose)';
      await this.loadUsernameSuggestions(prefix, username);
      return false;
    } catch (_) {
      feedback.textContent = '';
      return true;
    }
  }

  async loadUsernameSuggestions(prefix, base) {
    const box = document.getElementById(`${prefix}-username-suggestions`);
    const displayName = (document.getElementById(`${prefix}-display-name`)?.value || '').trim();
    if (!box || !this.session?.access_token) return;

    try {
      const resp = await fetch(`${APP_CONFIG.supabase.url}/rest/v1/rpc/suggest_usernames`, {
        method: 'POST',
        headers: this.getSupabaseHeaders(this.session.access_token),
        body: JSON.stringify({
          p_base: base || 'user',
          p_display_name: displayName || null,
          p_limit: 4,
        }),
      });
      if (!resp.ok) return;
      const list = await resp.json();
      box.innerHTML = '';
      if (!Array.isArray(list) || !list.length) {
        box.hidden = true;
        return;
      }
      list.forEach((candidate) => {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'account-suggestion-pill';
        pill.textContent = `@${candidate}`;
        pill.addEventListener('click', () => {
          const input = document.getElementById(`${prefix}-username`);
          if (input) {
            input.value = candidate;
            this.checkUsernameAvailability(prefix);
          }
        });
        box.appendChild(pill);
      });
      box.hidden = false;
    } catch (_) {}
  }

  syncUI() {
    const root = document.getElementById('account-portal-root');
    if (!root) return;

    const configBanner = document.getElementById('account-config-banner');
    const isConfigured = Boolean(APP_CONFIG.supabase.url && APP_CONFIG.supabase.anonKey);
    if (configBanner) configBanner.hidden = isConfigured;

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

    const isSignedIn = Boolean(this.session?.access_token);
    const guestShell = document.getElementById('account-guest-shell');
    const authShell = document.getElementById('account-auth-shell');
    const guide = document.getElementById('account-deletion-guide');

    if (guestShell) guestShell.hidden = isSignedIn;
    if (authShell) authShell.hidden = !isSignedIn;

    if (!isSignedIn) {
      this.syncGuestUI();
      if (guide) guide.hidden = false;
      return;
    }

    // Signed-in state
    const mustCompleteOnboarding =
      Boolean(this.profile) &&
      this.profile.onboarding_completed !== true &&
      !this.allowOnboardingBypassForDelete;

    const onboardGate = document.getElementById('account-onboarding-gate');
    const memberDash = document.getElementById('account-member-dashboard');
    if (onboardGate) onboardGate.hidden = !mustCompleteOnboarding;
    if (memberDash) memberDash.hidden = mustCompleteOnboarding;

    if (mustCompleteOnboarding) {
      this.populateOnboardingForm();
      if (guide) guide.hidden = false;
      return;
    }

    // Populate Member Dashboard
    const recoveryCard = document.getElementById('account-recovery-card');
    if (recoveryCard) recoveryCard.hidden = !this.recoveryPending;

    root.querySelectorAll('[data-member-tab]').forEach((tab) => {
      const selected = tab.getAttribute('data-member-tab') === this.memberTab;
      tab.classList.toggle('active', selected);
      tab.setAttribute('aria-selected', String(selected));
    });

    const paneProfile = document.getElementById('member-pane-profile');
    const paneEdit = document.getElementById('member-pane-edit');
    const paneSecurity = document.getElementById('member-pane-security');
    if (paneProfile) paneProfile.hidden = this.memberTab !== 'profile';
    if (paneEdit) paneEdit.hidden = this.memberTab !== 'edit';
    if (paneSecurity) paneSecurity.hidden = this.memberTab !== 'security';
    if (guide) guide.hidden = this.memberTab !== 'security';

    this.renderProfileShowcase();
    if (this.memberTab === 'edit') {
      this.populateEditForm();
    }
  }

  syncGuestUI() {
    const root = document.getElementById('account-portal-root');
    if (!root) return;

    root.querySelectorAll('[data-account-mode]').forEach((tab) => {
      if (!tab.classList.contains('terms-filter-pill')) return;
      const isSelected = tab.getAttribute('data-account-mode') === this.guestMode;
      tab.classList.toggle('active', isSelected);
      tab.setAttribute('aria-selected', String(isSelected));
    });

    const loginPanel = document.getElementById('account-panel-login');
    const signupPanel = document.getElementById('account-panel-signup');
    const deletePanel = document.getElementById('account-panel-delete');
    if (loginPanel) loginPanel.hidden = this.guestMode !== 'login';
    if (signupPanel) signupPanel.hidden = this.guestMode !== 'signup';
    if (deletePanel) deletePanel.hidden = this.guestMode !== 'delete';

    if (this.guestMode === 'signup') {
      this.syncSignupWizardUI();
    }
  }

  populateOnboardingForm() {
    const user = this.session?.user || {};
    const profile = this.profile || {};
    const emailPill = document.getElementById('onboard-email-pill');
    if (emailPill) emailPill.textContent = user.email || profile.email || 'Member';

    const uid = user.id || profile.user_id || '';
    if (this.onboardInitializedForUserId === uid) {
      this.syncAffiliationUI('onboard');
      return;
    }
    this.onboardInitializedForUserId = uid;

    const draft = this.loadPendingOnboardingDraft(user.email || profile.email);
    const org = (typeof profile.organization === 'object' && profile.organization) ? profile.organization : {};

    const displayName = draft?.display_name || profile.display_name || user.user_metadata?.full_name || '';
    const username = draft?.username || profile.username || '';
    const address = draft?.address || profile.address || '';
    const timezone = draft?.timezone || profile.timezone || getBrowserTimezone();
    const aff = draft?.affiliation_type || org.affiliation_type || 'organization';
    const orgName = draft?.org_name ?? org.name ?? '';
    const orgLoc = draft?.org_location ?? org.location ?? '';
    const orgRole = draft?.org_role ?? org.your_role ?? '';
    const about = draft?.about ?? profile.about ?? '';
    const isPublic = draft?.is_profile_public ?? profile.is_profile_public ?? true;
    const openChat = draft?.open_to_chat ?? profile.open_to_chat ?? true;
    const refCode = draft?.referral_code || '';

    const setVal = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.value = v || '';
    };
    setVal('onboard-display-name', displayName);
    setVal('onboard-username', username);
    setVal('onboard-address', address);
    setVal('onboard-timezone', timezone);
    setVal('onboard-org-name', orgName);
    setVal('onboard-org-location', orgLoc);
    setVal('onboard-org-role', orgRole);
    setVal('onboard-about', about);
    if (refCode) setVal('onboard-referral-code', refCode);

    const aboutCounter = document.getElementById('onboard-about-count');
    if (aboutCounter) aboutCounter.textContent = `${(about || '').length} / 500`;

    const pubToggle = document.getElementById('onboard-public-toggle');
    const chatToggle = document.getElementById('onboard-chat-toggle');
    if (pubToggle) pubToggle.checked = Boolean(isPublic);
    if (chatToggle) chatToggle.checked = Boolean(openChat);

    this.affiliation.onboard = aff;
    this.syncAffiliationUI('onboard');

    const img = document.getElementById('onboard-avatar-preview-img');
    const fallback = document.getElementById('onboard-avatar-preview-fallback');
    if (fallback) fallback.textContent = getInitials(displayName, username);
    if (img) {
      if (isSafeHttpUrl(profile.profile_url)) {
        img.src = profile.profile_url;
        img.hidden = false;
        if (fallback) fallback.hidden = true;
      } else {
        img.hidden = true;
        if (fallback) fallback.hidden = false;
      }
    }
  }

  populateEditForm() {
    const profile = this.profile || {};
    const uid = profile.user_id || this.session?.user?.id || '';
    if (this.editInitializedForUserId === uid) {
      this.syncAffiliationUI('edit');
      return;
    }
    this.editInitializedForUserId = uid;
    this.editRemoveAvatarRequested = false;

    const org = (typeof profile.organization === 'object' && profile.organization) ? profile.organization : {};
    const setVal = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.value = v || '';
    };

    setVal('edit-display-name', profile.display_name || '');
    setVal('edit-username', profile.username || '');
    setVal('edit-address', profile.address || '');
    setVal('edit-timezone', profile.timezone || getBrowserTimezone());
    setVal('edit-org-name', org.name || '');
    setVal('edit-org-location', org.location || '');
    setVal('edit-org-role', org.your_role || '');
    setVal('edit-about', profile.about || '');

    const aboutCounter = document.getElementById('edit-about-count');
    if (aboutCounter) aboutCounter.textContent = `${(profile.about || '').length} / 500`;

    const pubToggle = document.getElementById('edit-public-toggle');
    const chatToggle = document.getElementById('edit-chat-toggle');
    if (pubToggle) pubToggle.checked = profile.is_profile_public !== false;
    if (chatToggle) chatToggle.checked = profile.open_to_chat !== false;

    this.affiliation.edit = org.affiliation_type || 'organization';
    this.syncAffiliationUI('edit');

    const img = document.getElementById('edit-avatar-preview-img');
    const fallback = document.getElementById('edit-avatar-preview-fallback');
    if (fallback) fallback.textContent = getInitials(profile.display_name, profile.username);
    if (img) {
      if (isSafeHttpUrl(profile.profile_url)) {
        img.src = profile.profile_url;
        img.hidden = false;
        if (fallback) fallback.hidden = true;
      } else {
        img.hidden = true;
        if (fallback) fallback.hidden = false;
      }
    }
  }

  renderProfileShowcase() {
    const user = this.session?.user || {};
    const profile = this.profile || {};
    const org = (typeof profile.organization === 'object' && profile.organization) ? profile.organization : {};
    const stats = (typeof profile.social_stats === 'object' && profile.social_stats) ? profile.social_stats : {};

    const displayName = profile.display_name || user.user_metadata?.full_name || 'Time Chart Member';
    const username = profile.username || user.user_metadata?.username || (user.email ? user.email.split('@')[0] : 'member');
    const email = profile.email || user.email || '—';
    const tierKey = (profile.subscription_tier || 'free').toLowerCase();
    const tierLabel = TIER_LABELS[tierKey] || tierKey.toUpperCase();
    const badgeKey = (profile.badge_type || 'none').toLowerCase();
    const badgeLabel = BADGE_LABELS[badgeKey] || (badgeKey !== 'none' ? badgeKey.replace(/_/g, ' ') : '');
    const affKey = org.affiliation_type || 'individual';
    const affLabel = AFFILIATION_LABELS[affKey] || affKey;

    const setText = (id, value) => {
      const el = document.getElementById(id);
      if (el) el.textContent = value;
    };

    // Avatar
    const img = document.getElementById('profile-view-avatar-img');
    const fallback = document.getElementById('profile-view-avatar-fallback');
    if (fallback) fallback.textContent = getInitials(displayName, username);
    if (img) {
      img.onerror = () => {
        img.hidden = true;
        if (fallback) fallback.hidden = false;
      };
      if (isSafeHttpUrl(profile.profile_url)) {
        img.src = profile.profile_url;
        img.hidden = false;
        if (fallback) fallback.hidden = true;
      } else {
        img.removeAttribute('src');
        img.hidden = true;
        if (fallback) fallback.hidden = false;
      }
    }

    setText('profile-view-name', displayName);
    setText('profile-view-username', `@${username}`);
    setText('profile-view-email', email);
    setText('profile-view-tier-badge', tierLabel.toUpperCase());

    const badgePill = document.getElementById('profile-view-badge-pill');
    if (badgePill) {
      badgePill.hidden = !badgeLabel;
      if (badgeLabel) badgePill.textContent = badgeLabel;
    }

    const onboardBadge = document.getElementById('profile-view-onboarding-badge');
    if (onboardBadge) {
      const done = profile.onboarding_completed === true;
      onboardBadge.textContent = done ? 'Profile Complete' : 'Setup Pending';
      onboardBadge.className = `badge ${done ? 'badge-emerald' : 'badge-amber'}`;
    }

    setText('profile-view-affiliation-pill', affLabel);
    setText('profile-view-visibility-pill', profile.is_profile_public === false ? 'Private Profile' : 'Public Profile');
    setText('profile-view-chat-pill', profile.open_to_chat === false ? 'DMs Disabled' : 'Open to Chat');

    // KPI Stats
    setText('profile-stat-score', Number(profile.score || 0).toLocaleString());
    setText('profile-stat-rank', profile.global_rank && profile.global_rank > 0 ? `#${profile.global_rank}` : 'Unranked');
    setText('profile-stat-followers', `${Number(stats.followers_count || 0)} / ${Number(stats.following_count || 0)}`);
    setText('profile-stat-activity', `${Number(stats.posts_count || 0)} / ${Number(stats.competitions_count || 0)}`);

    // Detail Cards
    setText('profile-view-about', profile.about && profile.about.trim() ? profile.about : 'No bio added yet — click Edit Profile to introduce yourself.');
    setText('profile-view-address', profile.address || 'Not set');
    setText('profile-view-timezone', profile.timezone || getBrowserTimezone());
    setText('profile-view-userid', profile.user_id || user.id || '—');

    setText('profile-view-org-type-badge', affLabel);
    setText('profile-view-aff-mode', affLabel);
    setText('profile-view-org-name', org.name || (affKey === 'individual' ? 'Independent' : 'Not set'));
    setText('profile-view-org-role', org.your_role || 'Not set');
    setText('profile-view-org-location', org.location || 'Not set');

    setText('profile-view-tier-detail', tierLabel);
    setText('profile-view-sub-status', (profile.subscription_status || 'active').toUpperCase());
    setText(
      'profile-view-sub-expiry',
      profile.subscription_expires_at ? formatDate(profile.subscription_expires_at) : tierKey === 'free' ? 'Free Plan (No Expiry)' : 'Lifetime / Active'
    );

    const refCodeEl = document.getElementById('profile-view-referral-code');
    const copyRefBtn = document.getElementById('profile-copy-referral-btn');
    if (this.referralInfo?.referral_code) {
      if (refCodeEl) refCodeEl.textContent = this.referralInfo.referral_code;
      if (copyRefBtn) copyRefBtn.hidden = false;
      setText('profile-view-referral-count', String(this.referralInfo.total_referrals ?? 0));
    } else {
      if (refCodeEl) refCodeEl.textContent = 'Unavailable';
      if (copyRefBtn) copyRefBtn.hidden = true;
    }

    setText('profile-view-onboarding-status', profile.onboarding_completed === true ? 'Completed' : 'Pending');
    setText('profile-view-communities-count', String(Array.isArray(profile.promoted_community_ids) ? profile.promoted_community_ids.length : 0));
    setText('profile-view-created-at', formatDate(profile.created_at));
    setText('profile-view-last-login', formatDate(profile.last_login || user.last_sign_in_at));
    setText('profile-view-updated-at', formatDate(profile.updated_at));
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
    await this.fetchReferralInfo();
    this.syncUI();
    return user;
  }

  async fetchProfile() {
    if (!this.session?.access_token || !this.session?.user?.id || !(await this.ensureConfigLoaded())) return null;
    try {
      const uid = encodeURIComponent(this.session.user.id);
      const resp = await fetch(
        `${APP_CONFIG.supabase.url}/rest/v1/user_profiles?user_id=eq.${uid}&select=*&limit=1`,
        { headers: this.getSupabaseHeaders(this.session.access_token) }
      );
      if (resp.ok) {
        const rows = await resp.json();
        this.profile = Array.isArray(rows) && rows.length ? rows[0] : null;
      }
    } catch (_) {}
    return this.profile;
  }

  async fetchReferralInfo() {
    if (!this.session?.access_token || !(await this.ensureConfigLoaded())) return null;
    try {
      const resp = await fetch(`${APP_CONFIG.supabase.url}/rest/v1/rpc/fn_get_referral_info`, {
        method: 'POST',
        headers: this.getSupabaseHeaders(this.session.access_token),
        body: '{}',
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data && data.success) {
          this.referralInfo = data;
        }
      }
    } catch (_) {}
    return this.referralInfo;
  }

  async uploadAvatarFile(file) {
    if (!file || !this.session?.user?.id || !this.session?.access_token) return null;
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const uid = this.session.user.id;
    const storagePath = `${uid}/general/user-avatars/avatar_${Date.now()}.${ext}`;

    const resp = await fetch(`${APP_CONFIG.supabase.url}/storage/v1/object/user-avatars/${storagePath}`, {
      method: 'POST',
      headers: {
        'apikey': APP_CONFIG.supabase.anonKey,
        'Authorization': `Bearer ${this.session.access_token}`,
        'Content-Type': file.type || 'image/jpeg',
        'x-upsert': 'true',
      },
      body: file,
    });
    if (!resp.ok) {
      const msg = await this.parseAuthError(resp, 'Avatar upload failed.');
      throw new Error(msg);
    }
    return `${APP_CONFIG.supabase.url}/storage/v1/object/public/user-avatars/${storagePath}`;
  }

  async applyReferralCodeIfProvided(rawCode) {
    const code = (rawCode || '').trim().toUpperCase();
    if (!code || code.length < 4 || !this.session?.access_token) return;
    try {
      const resp = await fetch(`${APP_CONFIG.supabase.url}/rest/v1/rpc/fn_apply_referral_code`, {
        method: 'POST',
        headers: this.getSupabaseHeaders(this.session.access_token),
        body: JSON.stringify({ p_referral_code: code }),
      });
      if (resp.ok) {
        const res = await resp.json();
        if (res && res.success === false && res.error) {
          toast.show({ title: 'Referral Notice', message: res.error, duration: 3500 });
        }
      }
    } catch (_) {}
  }

  async patchProfile(patchData) {
    const uid = encodeURIComponent(this.session.user.id);
    const resp = await fetch(`${APP_CONFIG.supabase.url}/rest/v1/user_profiles?user_id=eq.${uid}`, {
      method: 'PATCH',
      headers: {
        ...this.getSupabaseHeaders(this.session.access_token),
        'Prefer': 'return=representation',
      },
      body: JSON.stringify(patchData),
    });
    if (!resp.ok) {
      const msg = await this.parseAuthError(resp, 'Unable to update your profile.');
      throw new Error(msg);
    }
    const rows = await resp.json();
    if (Array.isArray(rows) && rows.length) {
      this.profile = rows[0];
    } else {
      await this.fetchProfile();
    }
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

      // Record web login timestamp cleanly (non-protected column)
      this.patchProfile({ last_login: new Date().toISOString() }).catch(() => {});
      await this.fetchProfile();
      await this.fetchReferralInfo();

      this.memberTab = this.postLoginMode === 'delete' ? 'security' : 'profile';
      this.allowOnboardingBypassForDelete = this.postLoginMode === 'delete';
      this.postLoginMode = null;

      toast.show({
        title: 'Signed In',
        message: `Welcome back, ${this.profile?.display_name || data.user?.email || 'Member'}.`,
        duration: 3000,
      });

      if (this.profile && this.profile.onboarding_completed !== true && !this.allowOnboardingBypassForDelete) {
        this.showAlert('warning', 'Please finish your required Time Chart profile onboarding below.');
      } else {
        this.hideAlert();
      }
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
    if (!this.validateSignupStep(1) || !this.validateSignupStep(2) || !this.validateSignupStep(3)) {
      return;
    }
    if (!(await this.ensureConfigLoaded())) {
      this.showAlert('warning', 'Supabase web configuration is not active on this host yet. Please sign up inside the Time Chart Android app.');
      return;
    }

    const fullName = (document.getElementById('account-signup-name')?.value || '').trim();
    const username = sanitizeUsername(document.getElementById('account-signup-username')?.value || '');
    const email = (document.getElementById('account-signup-email')?.value || '').trim();
    const password = document.getElementById('account-signup-password')?.value || '';
    const address = (document.getElementById('signup-address')?.value || '').trim();
    const timezone = (document.getElementById('signup-timezone')?.value || '').trim() || getBrowserTimezone();
    const aff = this.affiliation.signup || 'organization';
    const isInd = aff === 'individual';
    const orgName = isInd ? null : (document.getElementById('signup-org-name')?.value || '').trim() || null;
    const orgLocation = isInd ? null : (document.getElementById('signup-org-location')?.value || '').trim() || null;
    const orgRole = (document.getElementById('signup-org-role')?.value || '').trim() || null;
    const about = (document.getElementById('signup-about')?.value || '').trim();
    const isPublic = Boolean(document.getElementById('signup-public-toggle')?.checked);
    const openToChat = Boolean(document.getElementById('signup-chat-toggle')?.checked);
    const referralCode = (document.getElementById('signup-referral-code')?.value || '').trim().toUpperCase();

    this.isBusy = true;
    this.lastDeletionReceipt = null;
    this.hideAlert();
    this.setButtonBusy('account-signup-submit-btn', true, 'Creating Account & Profile...', 'Create Account & Complete Profile');

    try {
      const redirectTo = `${window.location.origin}${window.location.pathname}`;
      const resp = await fetch(`${APP_CONFIG.supabase.url}/auth/v1/signup`, {
        method: 'POST',
        headers: this.getSupabaseHeaders(),
        body: JSON.stringify({
          email,
          password,
          options: { emailRedirectTo: redirectTo },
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

      // Case A: Instant session returned -> complete onboarding immediately on user_profiles!
      if (data.access_token && data.user) {
        this.saveSession({
          access_token: data.access_token,
          refresh_token: data.refresh_token,
          user: data.user,
        });

        let avatarUrl = null;
        if (this.avatarFiles.signup) {
          try {
            avatarUrl = await this.uploadAvatarFile(this.avatarFiles.signup);
          } catch (uploadErr) {
            toast.show({ title: 'Avatar Notice', message: uploadErr.message, duration: 3500 });
          }
        }

        // Check desired username; if trigger renamed it due to collision, let onboarding wizard finish handle selection
        let desiredUsername = username;
        let usernameOkay = true;
        try {
          const checkResp = await fetch(`${APP_CONFIG.supabase.url}/rest/v1/rpc/check_username_available`, {
            method: 'POST',
            headers: this.getSupabaseHeaders(data.access_token),
            body: JSON.stringify({ p_username: username, p_exclude_user_id: data.user.id }),
          });
          if (checkResp.ok) {
            usernameOkay = (await checkResp.json()) === true;
          }
        } catch (_) {}

        const patchPayload = {
          display_name: fullName,
          address,
          timezone,
          organization: {
            affiliation_type: aff,
            name: orgName,
            location: orgLocation,
            your_role: orgRole,
          },
          about,
          is_profile_public: isPublic,
          open_to_chat: openToChat,
          last_login: new Date().toISOString(),
          onboarding_completed: usernameOkay,
        };
        if (usernameOkay) patchPayload.username = desiredUsername;
        if (avatarUrl) patchPayload.profile_url = avatarUrl;

        await this.patchProfile(patchPayload);
        await this.applyReferralCodeIfProvided(referralCode);
        await this.fetchReferralInfo();
        this.clearPendingOnboardingDraft(email);
        this.avatarFiles.signup = null;
        this.signupStep = 1;

        if (!usernameOkay) {
          this.allowOnboardingBypassForDelete = false;
          this.showAlert('warning', `Your account is created, but @${username} was already taken. Pick an available username below to finish onboarding.`);
        } else {
          this.memberTab = 'profile';
          toast.show({
            title: 'Welcome to Time Chart!',
            message: 'Account created and profile onboarding completed.',
            duration: 3800,
          });
          this.showAlert('success', 'Your Time Chart account and complete profile are live and synced across web & mobile.');
        }
      } else {
        // Case B: Email verification enabled -> save non-sensitive onboarding draft for auto-prefill on confirm/login
        this.savePendingOnboardingDraft(email, {
          display_name: fullName,
          username,
          address,
          timezone,
          affiliation_type: aff,
          org_name: orgName,
          org_location: orgLocation,
          org_role: orgRole,
          about,
          is_profile_public: isPublic,
          open_to_chat: openToChat,
          referral_code: referralCode,
        });
        this.signupStep = 1;
        this.guestMode = 'login';
        this.showAlert(
          'success',
          `Verification email sent to ${email}. Confirm your inbox link (or log in once verified) and your onboarding details will be ready to finalize your profile!`
        );
      }
    } catch (err) {
      this.showAlert('error', err?.message || 'Error completing sign-up and profile onboarding. Please try again.');
    } finally {
      this.isBusy = false;
      this.setButtonBusy('account-signup-submit-btn', false, 'Creating Account & Profile...', 'Create Account & Complete Profile');
      this.syncUI();
    }
  }

  async handleSaveProfile(mode) {
    if (this.isBusy || !this.session?.access_token || !this.session?.user?.id) return;

    const prefix = mode === 'onboard' ? 'onboard' : 'edit';
    const displayName = (document.getElementById(`${prefix}-display-name`)?.value || '').trim();
    const username = sanitizeUsername(document.getElementById(`${prefix}-username`)?.value || '');
    const address = (document.getElementById(`${prefix}-address`)?.value || '').trim();
    const timezone = (document.getElementById(`${prefix}-timezone`)?.value || '').trim() || getBrowserTimezone();
    const aff = this.affiliation[prefix] || 'organization';
    const isInd = aff === 'individual';
    const orgName = isInd ? null : (document.getElementById(`${prefix}-org-name`)?.value || '').trim() || null;
    const orgLocation = isInd ? null : (document.getElementById(`${prefix}-org-location`)?.value || '').trim() || null;
    const orgRole = (document.getElementById(`${prefix}-org-role`)?.value || '').trim() || null;
    const about = (document.getElementById(`${prefix}-about`)?.value || '').trim();
    const isPublic = Boolean(document.getElementById(`${prefix}-public-toggle`)?.checked);
    const openToChat = Boolean(document.getElementById(`${prefix}-chat-toggle`)?.checked);

    if (!displayName || displayName.length < 2) {
      this.showAlert('error', 'Display Name cannot be empty.');
      return;
    }
    if (username.length < 3 || username.length > 30) {
      this.showAlert('error', 'Username must be 3–30 letters, numbers, or underscores.');
      return;
    }
    if (mode === 'onboard') {
      if (!address) {
        this.showAlert('error', 'Please enter your location to complete onboarding.');
        return;
      }
      if ((aff === 'organization' || aff === 'student') && !orgName) {
        this.showAlert('error', aff === 'student' ? 'Please enter your university or school name.' : 'Please enter your organization name.');
        return;
      }
      if (aff !== 'individual' && !orgRole) {
        this.showAlert('error', 'Please enter your role or primary focus.');
        return;
      }
      if (!about) {
        this.showAlert('error', 'Please enter a short bio in About Me.');
        return;
      }
    }

    const usernameAvailable = await this.checkUsernameAvailability(prefix);
    if (!usernameAvailable) {
      this.showAlert('error', `Username @${username} is unavailable. Please choose another or click one of the suggestions.`);
      return;
    }

    const btnId = mode === 'onboard' ? 'onboard-submit-btn' : 'edit-profile-submit-btn';
    const idleLabel = mode === 'onboard' ? 'Complete Onboarding & Open Profile' : 'Save Profile Changes';
    const busyLabel = mode === 'onboard' ? 'Completing Onboarding...' : 'Saving Changes...';

    this.isBusy = true;
    this.hideAlert();
    this.setButtonBusy(btnId, true, busyLabel, idleLabel);

    try {
      let profileUrlPatch;
      if (this.avatarFiles[prefix]) {
        profileUrlPatch = await this.uploadAvatarFile(this.avatarFiles[prefix]);
        this.avatarFiles[prefix] = null;
      } else if (prefix === 'edit' && this.editRemoveAvatarRequested) {
        profileUrlPatch = null;
      }

      const payload = {
        username,
        display_name: displayName,
        address: address || null,
        timezone,
        organization: {
          affiliation_type: aff,
          name: orgName,
          location: orgLocation,
          your_role: orgRole,
        },
        about: about || null,
        is_profile_public: isPublic,
        open_to_chat: openToChat,
        onboarding_completed: true,
      };
      if (profileUrlPatch !== undefined) {
        payload.profile_url = profileUrlPatch;
      }

      await this.patchProfile(payload);

      if (mode === 'onboard') {
        const refCode = (document.getElementById('onboard-referral-code')?.value || '').trim();
        await this.applyReferralCodeIfProvided(refCode);
        this.clearPendingOnboardingDraft(this.session.user?.email || this.profile?.email);
      }

      await this.fetchReferralInfo();
      this.editRemoveAvatarRequested = false;
      this.editInitializedForUserId = null;
      this.onboardInitializedForUserId = null;
      this.allowOnboardingBypassForDelete = false;
      this.memberTab = 'profile';

      toast.show({
        title: mode === 'onboard' ? 'Onboarding Complete!' : 'Profile Saved',
        message: 'Your Time Chart profile has been updated.',
        duration: 3200,
      });
      this.showAlert('success', mode === 'onboard' ? 'Profile onboarding completed! Welcome to your Time Chart profile.' : 'Profile changes saved and synchronized.');
    } catch (err) {
      this.showAlert('error', err?.message || 'Unable to save profile changes right now.');
    } finally {
      this.isBusy = false;
      this.setButtonBusy(btnId, false, busyLabel, idleLabel);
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
    this.guestMode = 'login';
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
    } catch (_) {}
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
      this.guestMode = 'delete';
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
