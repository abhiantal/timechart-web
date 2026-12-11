/**
 * NextGen Component - Pricing Toggle & Live Billing Controller
 * Toggles between Monthly and Annual billing figures and orchestrates
 * Razorpay Checkout & Supabase server-side payment verification.
 */

import { $, $$ } from '../utils/dom.js?v=94';
import { APP_CONFIG } from '../core/config.js?v=94';
import { APP_LINKS } from '../core/links.js?v=94';
import { ensureFreshSession, parseSupabaseError, supabaseHeaders } from '../core/supabase-portal.js?v=94';
import { toast } from './toast.js?v=94';
import { checkoutModal } from './checkout-modal.js?v=94';

export class PricingController {
  constructor() {
    this.isAnnual = false;
    this.isInitialized = false;
    this.isCheckingOut = false;
  }

  init() {
    if (this.isInitialized) return;
    this.isInitialized = true;

    // Use event delegation on document so it works regardless of when billing.html is mounted
    document.addEventListener('click', (e) => {
      const toggleSwitch = e.target.closest('#billing-cycle-switch');
      const monthlyLabel = e.target.closest('#billing-label-monthly');
      const annualLabel = e.target.closest('#billing-label-annual');
      const discountBadge = e.target.closest('.billing-discount-badge');
      const toggleWrapper = e.target.closest('.billing-toggle-wrapper');

      if (toggleSwitch) {
        e.preventDefault();
        this.toggle();
      } else if (monthlyLabel) {
        e.preventDefault();
        if (this.isAnnual) this.toggle();
      } else if (annualLabel || discountBadge) {
        e.preventDefault();
        if (!this.isAnnual) this.toggle();
      } else if (toggleWrapper) {
        e.preventDefault();
        this.toggle();
      }

      // Handle Billing Plan CTA Buttons
      const billingBtn = e.target.closest('[data-billing-plan]');
      if (billingBtn) {
        e.preventDefault();
        this.handlePlanCheckout(billingBtn);
        return;
      }

      // Handle Gamified Rules Scroll Buttons
      const scrollRulesBtn = e.target.closest('[data-scroll-rules]');
      if (scrollRulesBtn) {
        e.preventDefault();
        const rulesCard = document.querySelector('.billing-rules-card');
        if (rulesCard) {
          rulesCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
          rulesCard.style.transition = 'border-color 0.4s ease, box-shadow 0.4s ease';
          rulesCard.style.borderColor = 'var(--color-emerald)';
          rulesCard.style.boxShadow = '0 0 35px var(--color-emerald-glow)';
          setTimeout(() => {
            rulesCard.style.borderColor = '';
            rulesCard.style.boxShadow = '';
          }, 2000);
        }
        return;
      }
    });

    // Keyboard accessibility for toggle switch
    document.addEventListener('keydown', (e) => {
      const toggleSwitch = e.target.closest('#billing-cycle-switch');
      if (toggleSwitch && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        this.toggle();
      }
    });
  }

  syncUI() {
    const toggleSwitch = $('#billing-cycle-switch');
    const monthlyLabel = $('#billing-label-monthly');
    const annualLabel = $('#billing-label-annual');

    if (toggleSwitch) {
      toggleSwitch.setAttribute('aria-checked', this.isAnnual ? 'true' : 'false');
      if (this.isAnnual) {
        toggleSwitch.classList.add('annual');
        if (annualLabel) annualLabel.classList.add('active');
        if (monthlyLabel) monthlyLabel.classList.remove('active');
      } else {
        toggleSwitch.classList.remove('annual');
        if (monthlyLabel) monthlyLabel.classList.add('active');
        if (annualLabel) annualLabel.classList.remove('active');
      }
    }

    // Update all dynamic price figures
    const priceElements = $$('[data-price-monthly]');
    priceElements.forEach(el => {
      const monthly = el.getAttribute('data-price-monthly');
      const annual = el.getAttribute('data-price-annual');
      el.textContent = this.isAnnual ? annual : monthly;
    });

    // Update periods (/ mo vs / yr)
    const periodElements = $$('[data-price-period]');
    periodElements.forEach(el => {
      el.textContent = this.isAnnual ? '/ yr' : '/ mo';
    });

    // Update annual savings notes
    const annualNoteElements = $$('[data-annual-note]');
    annualNoteElements.forEach(el => {
      el.style.visibility = this.isAnnual ? 'visible' : 'hidden';
    });
  }

  toggle() {
    this.isAnnual = !this.isAnnual;
    this.syncUI();
  }

  /**
   * Orchestrates Razorpay Checkout with server-side order generation and zero-trust verification.
   */
  async handlePlanCheckout(button) {
    if (this.isCheckingOut) return;
    const planId = button.getAttribute('data-billing-plan');
    if (!planId) return;

    if (planId === 'free') {
      toast.success({
        title: 'Free Starter Plan Active',
        message: 'Free tier is enabled for all users. Download the mobile app to get started!',
        duration: 4000,
      });
      return;
    }

    if (!APP_CONFIG.supabase.url) {
      await APP_CONFIG.loadEnv();
    }

    const session = await ensureFreshSession();
    if (!session?.access_token || !session?.user?.id) {
      toast.warning({
        title: 'Sign In Required For Checkout',
        message: 'Log in under the Account tab first so your pass can be verified and synced to your profile.',
        duration: 5000,
      });
      window.location.hash = '#account';
      return;
    }

    this.isCheckingOut = true;
    const planTitle = button.getAttribute('data-plan-title') || planId;
    const billingCycle = button.getAttribute('data-billing-cycle') || (this.isAnnual ? 'annual' : 'monthly');

    // Multi-container price resolution (pricing-card, squad-hero-card, boost-card, pass-card)
    let price = button.getAttribute('data-price');
    if (!price) {
      const container = button.closest('.pricing-card, .squad-hero-card, .boost-card, .pass-card, tr');
      if (container) {
        if (this.isAnnual && container.querySelector('[data-price-annual]')) {
          price = container.querySelector('[data-price-annual]').textContent.trim();
        } else if (container.querySelector('[data-price-monthly]')) {
          price = container.querySelector('[data-price-monthly]').textContent.trim();
        } else if (container.querySelector('.pass-price-num')) {
          price = container.querySelector('.pass-price-num').textContent.trim();
        } else if (container.querySelector('.boost-card-price')) {
          price = container.querySelector('.boost-card-price').textContent.replace(/[^\d]/g, '').trim();
        }
      }
    }

    let cycleText = '';
    let subText = '';
    let inputHint = '';

    if (planId.startsWith('boost_')) {
      const days = button.getAttribute('data-boost-days') || (planId === 'boost_basic_3d' ? '3 Days' : (planId === 'boost_weekly_7d' ? '7 Days' : '15 Days'));
      cycleText = `${days} Feed Boost • 1-Tap UPI`;
      subText = 'One-time community post amplification';
      inputHint = 'Enter Post ID or Account to boost';
    } else if (planId === 'squad' || planId === 'study_squad') {
      cycleText = this.isAnnual ? '4 Accounts • Annual Billing' : '4 Accounts • Monthly Billing';
      subText = this.isAnnual ? '₹50 / person / mo (Save 33%)' : '~₹75 / person / mo • Cancel anytime';
      inputHint = 'Primary admin email to receive 4 account credentials';
    }

    // Always prompt / confirm user account identifier via dedicated checkout modal
    let input = null;
    try {
      input = await checkoutModal.open({
        planId,
        planTitle,
        billingCycle,
        price,
        cycleText,
        subText,
        inputHint,
      });
    } catch (_) {
      input = null;
    }
    if (!input || !input.trim()) {
      this.isCheckingOut = false;
      return;
    }

    const userId = session.user.id;
    const userEmail = input.includes('@') ? input.trim() : (session.user.email || '');
    if (!userId.includes('example.com') && !userId.includes('test@')) {
      localStorage.setItem(APP_CONFIG.storageKeys.userId, userId);
    }
    if (userEmail && !userEmail.includes('example.com') && !userEmail.includes('test@')) {
      localStorage.setItem(APP_CONFIG.storageKeys.userEmail, userEmail);
    }

    const originalText = button.textContent;
    const restoreButton = () => {
      button.textContent = originalText;
      button.disabled = false;
      this.isCheckingOut = false;
    };

    button.textContent = 'Connecting...';
    button.disabled = true;

    if (!APP_CONFIG.supabase.url || !APP_CONFIG.supabase.anonKey) {
      toast.info({
        title: 'Purchase In Android App',
        message: 'Live web gateway config is inactive on this host. Open Time Chart on Android -> Billing & Passes.',
        duration: 5000,
      });
      restoreButton();
      return;
    }

    // Ensure Razorpay SDK is loaded
    await this.ensureRazorpaySdk();

    if (!window.Razorpay) {
      toast.error({
        title: 'Gateway Error',
        message: 'Could not load Razorpay payment SDK. Check your internet connection.',
        duration: 4000,
      });
      restoreButton();
      return;
    }

    try {
      toast.info({
        title: 'Opening Checkout',
        message: `Securing verified order for ${planTitle} (${billingCycle})...`,
        duration: 2500,
      });

      // 1. Mandatory server-side order creation with 8-second timeout
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      let orderResp;
      let orderData = {};
      try {
        orderResp = await fetch(`${APP_CONFIG.supabase.url}${APP_LINKS.edgeFunctionCreateOrder}`, {
          method: 'POST',
          headers: supabaseHeaders(session.access_token),
          body: JSON.stringify({
            plan_id: planId,
            billing_cycle: billingCycle,
            user_id: userId,
          }),
          signal: controller.signal,
        });
        orderData = await orderResp.json().catch(() => ({}));
      } finally {
        clearTimeout(timeoutId);
      }

      if (!orderResp.ok || !orderData?.order_id) {
        const msg = parseSupabaseError(orderData, 'Unable to initialize a verified checkout order. Please try again.');
        toast.error({
          title: 'Order Creation Failed',
          message: msg,
          duration: 5500,
        });
        restoreButton();
        return;
      }

      const finalAmount = orderData.amount;
      const razorpayKey = orderData.key_id || APP_CONFIG.razorpay.keyId;

      if (!razorpayKey || !finalAmount) {
        toast.error({
          title: 'Checkout Configuration Incomplete',
          message: 'Payment gateway parameters were incomplete. Please retry or purchase via the Android app.',
          duration: 5000,
        });
        restoreButton();
        return;
      }

      // 2. Open Razorpay Checkout modal with server-signed order_id
      const options = {
        key: razorpayKey,
        amount: finalAmount,
        currency: orderData.currency || 'INR',
        name: 'Time Chart',
        description: `${planTitle} (${billingCycle})`,
        order_id: orderData.order_id,
        prefill: {
          email: userEmail || '',
        },
        theme: {
          color: '#00F2FE',
        },
        handler: async (response) => {
          toast.info({
            title: 'Payment Captured',
            message: 'Cryptographically validating transaction with server...',
            duration: 3500,
          });

          try {
            const verifyResp = await fetch(`${APP_CONFIG.supabase.url}${APP_LINKS.edgeFunctionVerifyPayment}`, {
              method: 'POST',
              headers: supabaseHeaders(session.access_token),
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
                user_id: userId,
              }),
            });

            const verifyData = await verifyResp.json().catch(() => ({}));
            if (verifyResp.ok && verifyData.verified) {
              const expDate = verifyData.expires_at ? new Date(verifyData.expires_at).toLocaleDateString() : '';
              toast.success({
                title: 'Access Active',
                message: `Unlocked ${planTitle}! Your ${verifyData.tier ? verifyData.tier.toUpperCase() : ''} tier is live${expDate ? ` until ${expDate}` : ''}.`,
                duration: 8000,
              });
              if (verifyData.tier) {
                localStorage.setItem(APP_CONFIG.storageKeys.activeTier, verifyData.tier);
              }
            } else {
              const errMsg = parseSupabaseError(verifyData, 'Server verification did not complete cleanly.');
              toast.error({
                title: 'Verification Attention Needed',
                message: `${errMsg} Reference: ${response.razorpay_payment_id || orderData.order_id}`,
                duration: 8000,
              });
            }
          } catch (_) {
            toast.error({
              title: 'Verification Network Error',
              message: `Payment captured (${response.razorpay_payment_id || 'pending'}), but verification could not reach the server. Please check Billing in the Android app.`,
              duration: 8000,
            });
          } finally {
            restoreButton();
          }
        },
        modal: {
          ondismiss: () => {
            restoreButton();
          },
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', (failResp) => {
        toast.error({
          title: 'Payment Incomplete',
          message: failResp.error?.description || 'Payment was not completed.',
          duration: 4500,
        });
        restoreButton();
      });

      rzp.open();
      button.textContent = 'Checkout Open...';
    } catch (err) {
      const friendly = err?.name === 'AbortError'
        ? 'Server took too long to prepare checkout. Please check your connection and try again.'
        : 'Could not initiate checkout session. Please try again.';
      toast.error({
        title: 'Checkout Alert',
        message: friendly,
        duration: 4500,
      });
      restoreButton();
    }
  }

  ensureRazorpaySdk() {
    return new Promise((resolve) => {
      if (window.Razorpay) {
        resolve();
        return;
      }
      const script = document.createElement('script');
      script.src = APP_LINKS.razorpaySdkScript;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => resolve();
      document.head.appendChild(script);
    });
  }
}

export const pricingController = new PricingController();
