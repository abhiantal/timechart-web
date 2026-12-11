/**
 * NextGen Master Script
 * Entry point orchestrating core modules, components, tabs, and animations.
 */

import { APP_CONFIG } from './core/config.js?v=94';
import { themeEngine } from './core/theme.js?v=94';
import { navbarController } from './components/navbar.js?v=94';
import { tabController } from './components/tabs.js?v=94';
import { pricingController } from './components/pricing.js?v=94';
import { homeController } from './pages/home.js?v=94';
import { featureVideoController } from './components/features-video.js?v=94';
import { feedbackController } from './pages/feedback.js?v=94';
import { scrollReveal } from './utils/animation.js?v=94';
import { $$ } from './utils/dom.js?v=94';

// Expose on window for runtime and inline interaction
window.featureVideoController = featureVideoController;
window.feedbackController = feedbackController;

class NextGenApp {
  constructor() {
    this.config = APP_CONFIG;
  }

  init() {
    // 0. Kick off non-blocking environment config load immediately
    this.config.loadEnv();

    // 1. Initialize Theme System
    themeEngine.init();

    // 2. Initialize Navigation and Drawer
    navbarController.init();

    // 3. Initialize Tab Router (Home, Features, Comparison, Billing, Knowledge, Terms, Account, Delete)
    tabController.init();

    // 4. Initialize Home Page Controller (Mockup, APK Download, Contacts)
    homeController.init();

    // 5. Initialize Billing Pricing Toggle
    pricingController.init();

    // 6. Initialize Full-Screen Feedback Portal Hooks & Pending Cloud Sync
    feedbackController.setupGlobalHooks(() => tabController.navigate('feedback', true));
    feedbackController.retryPendingVaultSubmissions(false);

    // 7. Initialize Feature Card Video Controller (Hover Preview & Theater Mode)
    featureVideoController.init();

    // 8. Initialize Scroll Reveal Animations
    scrollReveal.init();

    // 9. Initialize Number Counters
    this.initNumberCounters();

    // 10. Signal interactive readiness & Console Branding
    window.__NEXGEN_APP_READY__ = true;
    this.printBranding();
  }

  initNumberCounters() {
    const counters = $$('[data-counter-target]');
    if (!counters.length) return;

    const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      counters.forEach((el) => {
        const target = parseInt(el.getAttribute('data-counter-target'), 10);
        const suffix = el.getAttribute('data-counter-suffix') || '';
        const prefix = el.getAttribute('data-counter-prefix') || '';
        if (!Number.isNaN(target)) {
          el.textContent = `${prefix}${target.toLocaleString()}${suffix}`;
        }
      });
      return;
    }

    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const el = entry.target;
          const target = parseInt(el.getAttribute('data-counter-target'), 10);
          const suffix = el.getAttribute('data-counter-suffix') || '';
          const prefix = el.getAttribute('data-counter-prefix') || '';
          const duration = 1600;
          const stepTime = 20;
          const totalSteps = duration / stepTime;
          const increment = target / totalSteps;
          let current = 0;

          const timer = setInterval(() => {
            current += increment;
            if (current >= target) {
              current = target;
              clearInterval(timer);
            }
            el.textContent = `${prefix}${Math.floor(current).toLocaleString()}${suffix}`;
          }, stepTime);

          observer.unobserve(el);
        }
      });
    }, { threshold: 0.2 });

    counters.forEach(counter => observer.observe(counter));
  }

  printBranding() {
    console.log(
      `%c⚡ NextGen Web Framework v${this.config.version} %c Multi-Tab Architecture Ready`,
      'background: #0284C7; color: #fff; font-weight: bold; padding: 4px 8px; border-radius: 4px;',
      'color: #00F2FE; font-weight: 500;'
    );
  }
}

// Bootstrap on DOM ready
document.addEventListener('DOMContentLoaded', () => {
  const app = new NextGenApp();
  app.init();
  window.__NEXGEN_APP__ = app;
});
