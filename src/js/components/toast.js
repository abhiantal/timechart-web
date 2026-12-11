/**
 * NextGen Component - Toast Notification System
 * Non-intrusive feedback notifications.
 */

import { $ } from '../utils/dom.js?v=94';

const TOAST_ICONS = {
  success: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>`,
  error: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>`,
  warning: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`,
  info: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`,
};

class ToastManager {
  constructor() {
    this.container = null;
  }

  ensureContainer() {
    if (!this.container) {
      this.container = $('.toast-container');
      if (!this.container) {
        this.container = document.createElement('div');
        this.container.className = 'toast-container';
        this.container.setAttribute('aria-live', 'polite');
        document.body.appendChild(this.container);
      }
    }
    return this.container;
  }

  info(opts) {
    return this.show({ ...(opts || {}), type: 'info' });
  }

  success(opts) {
    return this.show({ ...(opts || {}), type: 'success' });
  }

  warning(opts) {
    return this.show({ ...(opts || {}), type: 'warning' });
  }

  error(opts) {
    return this.show({ ...(opts || {}), type: 'error' });
  }

  show({ title = 'Notification', message = '', duration = 4000, type = 'info' }) {
    const variant = TOAST_ICONS[type] ? type : 'info';
    const safeTitle = String(title ?? 'Notification');
    const safeMessage = String(message ?? '');
    const container = this.ensureContainer();

    // Prevent rapid tap spamming of identical toast notifications
    const duplicate = Array.from(container.children).find(
      (node) => node.dataset.toastKey === `${variant}::${safeTitle}::${safeMessage}`
    );
    if (duplicate) {
      duplicate.remove();
    }

    while (container.children.length >= 2) {
      container.removeChild(container.firstElementChild);
    }

    const toast = document.createElement('div');
    toast.className = `toast toast-${variant}`;
    toast.setAttribute('role', variant === 'error' ? 'alert' : 'status');
    toast.dataset.toastKey = `${variant}::${safeTitle}::${safeMessage}`;
    toast.innerHTML = `
      <div class="toast-icon">${TOAST_ICONS[variant]}</div>
      <div class="toast-content">
        <div class="toast-title"></div>
        <div class="toast-message"></div>
      </div>
      <button type="button" class="toast-close" aria-label="Dismiss">&times;</button>
    `;

    // Always set user/server strings via textContent to block XSS
    const titleEl = toast.querySelector('.toast-title');
    const msgEl = toast.querySelector('.toast-message');
    if (titleEl) titleEl.textContent = safeTitle;
    if (msgEl) msgEl.textContent = safeMessage;

    const closeBtn = toast.querySelector('.toast-close');
    const dismiss = () => {
      toast.classList.add('toast-hiding');
      setTimeout(() => {
        if (toast.parentNode) {
          toast.parentNode.removeChild(toast);
        }
      }, 300);
    };

    closeBtn.addEventListener('click', dismiss);
    container.appendChild(toast);

    if (duration > 0) {
      setTimeout(dismiss, duration);
    }

    return toast;
  }
}

export const toast = new ToastManager();
