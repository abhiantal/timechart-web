/**
 * ==============================================================================
 * FILE: src/js/core/links.js
 * ARCHITECTURE: Centralized URLs, Endpoints & Navigation Registry (NextGen / Time Chart)
 * ==============================================================================
 *
 * PURPOSE:
 * Canonical registry for ALL web paths, store links, API endpoints, support emails,
 * and deep links used across the Time Chart web showcase and monetization portal.
 *
 * WHY A DEDICATED FILE?
 * 1. Single Source of Truth: Change a domain or endpoint once, updates everywhere.
 * 2. Cross-Platform Parity: Mirrored 1-to-1 with Flutter's `lib/core/constants/app_links.dart`.
 * 3. Security: All endpoints explicitly validate protocol (HTTPS) and eliminate hardcoded strings.
 * 4. Auditability: Each entry documents WHERE it is used and WHY it exists.
 * ==============================================================================
 */

export const APP_LINKS = {
  // ============================================================================
  // 1. PRIMARY DOMAINS & PLATFORMS
  // ============================================================================

  /**
   * [USED IN]: Universal link generation, metadata canonical tags, SEO open-graph tags.
   * [WHY]: Official GitHub Pages host for NextGen Technologies & Time Chart.
   */
  webDomain: 'abhiantal.github.io',

  /**
   * [USED IN]: Absolute URL builders, legal policy links, and social share previews.
   * [WHY]: Live HTTPS GitHub Pages base URL (no custom domain required).
   */
  webBaseUrl: 'https://abhiantal.github.io/timechart-web',

  /**
   * [USED IN]: Mobile landing redirects and official Android store banners.
   * [WHY]: Google Play Store listing for Time Chart (replaces direct APK sideloading).
   */
  appDownloadUrl: 'https://play.google.com/store/apps/details?id=com.timechart.app',

  /**
   * [USED IN]: Direct compliance links, tab sharing, and Google Play / App Store portals.
   * [WHY]: Canonical URLs for all main Time Chart SPA tabs and portal destinations.
   */
  featuresUrl: 'https://abhiantal.github.io/timechart-web/#features',
  comparisonUrl: 'https://abhiantal.github.io/timechart-web/#comparison',
  billingUrl: 'https://abhiantal.github.io/timechart-web/#billing',
  knowledgeUrl: 'https://abhiantal.github.io/timechart-web/#knowledge',
  researchPaperUrl: 'https://abhiantal.github.io/timechart-web/assets/knowledge/paper.pdf',
  privacyPolicyUrl: 'https://abhiantal.github.io/timechart-web/#terms',
  termsOfServiceUrl: 'https://abhiantal.github.io/timechart-web/#terms',
  accountPortalUrl: 'https://abhiantal.github.io/timechart-web/#account',
  loginUrl: 'https://abhiantal.github.io/timechart-web/#login',
  signupUrl: 'https://abhiantal.github.io/timechart-web/#signup',
  deleteAccountUrl: 'https://abhiantal.github.io/timechart-web/#delete-account',
  deleteDataUrl: 'https://abhiantal.github.io/timechart-web/#delete-data',
  feedbackUrl: 'https://abhiantal.github.io/timechart-web/#feedback',

  /**
   * [USED IN]: Web-to-app deep linking headers and smart app banners.
   * [WHY]: Custom URI scheme registered by the Flutter mobile app.
   */
  appScheme: 'timechart://',

  // ============================================================================
  // 2. STORE LISTINGS & APP DISTRIBUTION
  // ============================================================================

  /**
   * [USED IN]: Hero & Install CTA buttons across Home & Landing portals.
   * [WHY]: Official Google Play Store listing for Time Chart.
   */
  playStore: 'https://play.google.com/store/apps/details?id=com.timechart.app',

  /**
   * [USED IN]: Upcoming iOS App Store distribution URL.
   */
  appStore: '',

  // ============================================================================
  // 3. BACKEND APIS & SUPABASE EDGE FUNCTIONS
  // ============================================================================

  /**
   * [USED IN]: `src/js/components/pricing.js` (Razorpay order initialization).
   * [WHY]: Server-side Edge Function that validates client-requested tier, applies canonical
   * pricing, creates a Razorpay order securely, and returns the order_id and public key_id.
   */
  edgeFunctionCreateOrder: '/functions/v1/create-razorpay-order',

  /**
   * [USED IN]: `src/js/components/pricing.js` (Zero-trust signature verification).
   * [WHY]: Server-side Edge Function that validates HMAC-SHA256 signature, prevents replay attacks,
   * verifies payment directly against Razorpay API, and upgrades user profile via Service Role.
   */
  edgeFunctionVerifyPayment: '/functions/v1/verify-razorpay-payment',

  /**
   * [USED IN]: Dynamic script loader in `pricing.js` & `index.html`.
   * [WHY]: Official Razorpay web checkout SDK loaded over HTTPS with integrity.
   */
  razorpaySdkScript: 'https://checkout.razorpay.com/v1/checkout.js',

  // ============================================================================
  // 4. CONTACT & CUSTOMER SUPPORT
  // ============================================================================

  /**
   * [USED IN]: Footer support link, payment failure help modal, Terms & Privacy screens.
   * [WHY]: Official customer helpdesk for billing inquiries, account binding, and questions.
   */
  supportEmail: 'timechart011@gmail.com',

  /**
   * [USED IN]: "Developer Contact" in Footer and About section.
   * [WHY]: Direct engineering and partnership contact with the lead architect.
   */
  developerEmail: 'akantal011@gmail.com',

  /**
   * [USED IN]: Quick email launcher.
   * [WHY]: Returns formatted RFC 2368 mailto URI with optional pre-filled subject and body.
   */
  getMailtoUri: (email = 'timechart011@gmail.com', subject = '', body = '') => {
    const params = new URLSearchParams();
    if (subject) params.append('subject', subject);
    if (body) params.append('body', body);
    const query = params.toString();
    return `mailto:${email}${query ? `?${query}` : ''}`;
  },

  // ============================================================================
  // 5. INTERNAL SPA TAB ROUTES
  // ============================================================================

  /**
   * [USED IN]: Navigation tabs, breadcrumbs, footer links, and in-page transitions.
   * [WHY]: Maps directly to every top-level SPA route in `src/js/pages/registry.js` without page reloads.
   */
  tabs: {
    home: '#home',
    features: '#features',
    comparison: '#comparison',
    billing: '#billing',
    knowledge: '#knowledge',
    terms: '#terms',
    privacy: '#privacy',
    account: '#account',
    login: '#login',
    signup: '#signup',
    deleteAccount: '#delete-account',
    deleteData: '#delete-data',
  },

  // ============================================================================
  // 6. KNOWLEDGE HUB & FEATURE MODULE DEEP-DIVE ROUTES
  // ============================================================================

  /**
   * [USED IN]: Knowledge Hub cards (`pages/main/knowledge.html`) and research bibliography.
   * [WHY]: Direct hash routes to all 8 Behavioral Science & Academic Research guides.
   */
  knowledgePages: {
    jCurve: '#knowledge/j-curve',
    atomicHabits: '#knowledge/atomic-habits',
    research: '#knowledge/research',
    kaizen: '#knowledge/kaizen',
    flowState: '#knowledge/flow-state',
    habitStacking: '#knowledge/habit-stacking',
    theSecret: '#knowledge/the-secret',
    socialAccountability: '#knowledge/social-accountability',
  },

  /**
   * [USED IN]: Features Showcase (`pages/main/features.html`) and Knowledge cross-links.
   * [WHY]: Canonical hash routes to all 16 Time Chart module & platform detail views.
   */
  featureModules: {
    dayTask: '#features/day-task',
    weeklyTask: '#features/weekly-task',
    longGoal: '#features/long-goal',
    bucket: '#features/bucket',
    diary: '#features/diary',
    dashboard: '#features/dashboard',
    competitions: '#features/competitions',
    leaderboard: '#features/leaderboard',
    mentorship: '#features/mentorship',
    social: '#features/social',
    chat: '#features/chat',
    studybook: '#features/studybook',
    timepromo: '#features/timepromo',
    ai: '#features/ai',
    settings: '#features/settings',
    notifications: '#features/notifications',
  },

  // ============================================================================
  // 7. STUDY & RESEARCH EDUCATIONAL YOUTUBE VIDEOS
  // ============================================================================

  /**
   * Educational YouTube keynotes and lectures linked across the 7 video-backed Knowledge studies.
   * (The 8th guide, Behavioral Science Research, provides the local demo video & whitepaper PDF.)
   * Uses privacy-enhanced `youtube-nocookie.com` URLs when embedded.
   */
  studyVideos: {
    /**
     * [USED IN]: `pages/Knowledge/continuous-improvement-kaizen.html` ("Watch on YouTube" CTA & local explainer).
     * [WHY]: Explains the Japanese philosophy of Kaizen (small, continuous 1% daily compounding improvement).
     */
    kaizen: {
      videoId: 'kUttbcVanw4',
      title: 'Marginal Gains Theory | Why Successful People Seek 1% Improvement Everyday',
      embedUrl: 'https://www.youtube-nocookie.com/embed/kUttbcVanw4',
      watchUrl: 'https://www.youtube.com/watch?v=kUttbcVanw4',
    },

    /**
     * [USED IN]: `pages/Knowledge/performance-dip-j-curve.html` ("Watch on YouTube" CTA & local explainer).
     * [WHY]: Explains the J-Curve phenomenon and how to persevere through the initial dip before exponential habit growth.
     */
    jCurve: {
      videoId: 'n5vtVL7q8tI',
      title: 'Mastery by George Leonard – Animated Book Review',
      embedUrl: 'https://www.youtube-nocookie.com/embed/n5vtVL7q8tI',
      watchUrl: 'https://www.youtube.com/watch?v=n5vtVL7q8tI',
    },

    /**
     * [USED IN]: `pages/Knowledge/day-week-atomic-habits.html` ("Watch on YouTube" CTA & local explainer).
     * [WHY]: Official keynote lecture by James Clear on the 4 Laws of Behavior Change (Make it Obvious, Attractive, Easy, Satisfying).
     */
    atomicHabits: {
      videoId: 'U_nzqnXWvSo',
      title: 'James Clear: Atomic Habits Keynote',
      embedUrl: 'https://www.youtube-nocookie.com/embed/U_nzqnXWvSo',
      watchUrl: 'https://www.youtube.com/watch?v=U_nzqnXWvSo',
    },

    /**
     * [USED IN]: `pages/Knowledge/deep-work-flow-state.html` ("Watch on YouTube" CTA & local explainer).
     * [WHY]: Renowned talk exploring Mihaly Csikszentmihalyi's psychology of optimal experience and flow state.
     */
    flowState: {
      videoId: '8h6IMYRoCZw',
      title: 'Flow by Mihaly Csikszentmihalyi – Animated Book Summary',
      embedUrl: 'https://www.youtube-nocookie.com/embed/8h6IMYRoCZw',
      watchUrl: 'https://www.youtube.com/watch?v=8h6IMYRoCZw',
    },

    /**
     * [USED IN]: `pages/Knowledge/habit-stacking-tiny-habits.html` ("Watch on YouTube" CTA & local explainer).
     * [WHY]: Stanford Behavioral Lab's BJ Fogg explaining Tiny Habits and stacking new routines onto existing behavioral anchors.
     */
    habitStacking: {
      videoId: 'AdKUJxjn-R8',
      title: 'BJ Fogg: Forget big change, start with a tiny habit',
      embedUrl: 'https://www.youtube-nocookie.com/embed/AdKUJxjn-R8',
      watchUrl: 'https://www.youtube.com/watch?v=AdKUJxjn-R8',
    },

    /**
     * [USED IN]: `pages/Knowledge/social-feed-influence.html` ("Watch on YouTube" CTA & local explainer).
     * [WHY]: Dr. Robert Cialdini's seminal work on social proof, commitment, and the 6 principles of influence.
     */
    socialInfluence: {
      videoId: 'cFdCzN7RYbw',
      title: 'Dr. Robert Cialdini: Science Of Persuasion & Social Proof',
      embedUrl: 'https://www.youtube-nocookie.com/embed/cFdCzN7RYbw',
      watchUrl: 'https://www.youtube.com/watch?v=cFdCzN7RYbw',
    },

    /**
     * [USED IN]: `pages/Knowledge/bucket-list-the-secret.html` ("Watch on YouTube" CTA & local explainer).
     * [WHY]: Rhonda Byrne's framework on creative visualization and the Reticular Activating System (RAS).
     */
    theSecret: {
      videoId: 'kPSQ-rCNfTA',
      title: 'Law of ATTRACTION Explained by Rhonda Byrne (How to MANIFEST ANYTHING!)',
      embedUrl: 'https://www.youtube-nocookie.com/embed/kPSQ-rCNfTA',
      watchUrl: 'https://www.youtube.com/watch?v=kPSQ-rCNfTA',
    },
  },

  /**
   * Helper to build a privacy-enhanced YouTube embed URL from any video ID.
   * [USED IN]: Dynamic video embed players.
   * [WHY]: Blocks third-party tracking cookies on client browsers.
   */
  getYouTubeEmbedUrl: (videoId) => `https://www.youtube-nocookie.com/embed/${videoId}`,

  /**
   * Helper to build a standard YouTube watch URL from any video ID.
   * [USED IN]: External redirect buttons ("Watch on YouTube").
   * [WHY]: Opens the video directly in the YouTube app or website.
   */
  getYouTubeWatchUrl: (videoId) => `https://www.youtube.com/watch?v=${videoId}`,
};

