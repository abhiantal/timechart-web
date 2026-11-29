/**
 * NextGen Page Controller - Unified Terms of Service & Privacy Policy
 * Manages in-tab policy filters (All / Terms / Privacy) inside #terms.
 */

export class TermsController {
  constructor() {
    this.isInitialized = false;
    this.activeFilter = 'all';
  }

  init(initialFilter = null) {
    if (initialFilter) {
      this.activeFilter = initialFilter;
    }

    if (!this.isInitialized) {
      this.isInitialized = true;

      document.addEventListener('click', (e) => {
        const filterBtn = e.target.closest('[data-legal-filter]');
        if (filterBtn) {
          e.preventDefault();
          this.activeFilter = filterBtn.getAttribute('data-legal-filter') || 'all';
          this.syncUI();
          if (filterBtn.closest('.terms-contact-card')) {
            document.querySelector('#terms-legal-root')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }
      });
    }

    this.syncUI();
  }

  syncUI() {
    const page = document.querySelector('#terms-legal-root');
    if (!page) return;

    page.querySelectorAll('[data-legal-filter]').forEach((btn) => {
      const target = btn.getAttribute('data-legal-filter');
      const isActive = target === this.activeFilter;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    });

    const termsPart = page.querySelector('#legal-part-terms');
    const privacyPart = page.querySelector('#legal-part-privacy');

    if (termsPart) {
      termsPart.hidden = this.activeFilter === 'privacy';
    }
    if (privacyPart) {
      privacyPart.hidden = this.activeFilter === 'terms';
    }
  }
}

export const termsController = new TermsController();
