/**
 * NextGen Page Registry
 * Maps application tabs, routes, and individual module & feature detail screens.
 */

export const PAGE_PATHS = {
  home: './pages/main/home.html',
  features: './pages/main/features.html',
  comparison: './pages/main/comparison.html',
  billing: './pages/main/billing.html',
  knowledge: './pages/main/knowledge.html',
  study: './pages/main/knowledge.html',
  terms: './pages/main/terms.html',
  privacy: './pages/main/terms.html',
  account: './pages/main/account.html',
  login: './pages/main/account.html',
  signup: './pages/main/account.html',
  'delete-account': './pages/main/delete-account.html',

  // 8 Knowledge / Study Deep-Dive Pages
  'knowledge/bucket-list-the-secret': './pages/Knowledge/bucket-list-the-secret.html',
  'knowledge/day-week-atomic-habits': './pages/Knowledge/day-week-atomic-habits.html',
  'knowledge/deep-work-flow-state': './pages/Knowledge/deep-work-flow-state.html',
  'knowledge/social-feed-influence': './pages/Knowledge/social-feed-influence.html',
  'knowledge/habit-stacking-tiny-habits': './pages/Knowledge/habit-stacking-tiny-habits.html',
  'knowledge/continuous-improvement-kaizen': './pages/Knowledge/continuous-improvement-kaizen.html',
  'knowledge/performance-dip-j-curve': './pages/Knowledge/performance-dip-j-curve.html',
  'knowledge/behavioral-science-research': './pages/Knowledge/behavioral-science-research.html',

  // 16 Module Knowledge Pages (Video Walkthrough + Problem & Solution)
  'knowledge/day-task': './pages/Knowledge/modules/day-task.html',
  'knowledge/weekly-task': './pages/Knowledge/modules/weekly-task.html',
  'knowledge/long-goal': './pages/Knowledge/modules/long-goal.html',
  'knowledge/bucket': './pages/Knowledge/modules/bucket.html',
  'knowledge/diary': './pages/Knowledge/modules/diary.html',
  'knowledge/studybook': './pages/Knowledge/modules/studybook.html',
  'knowledge/timepromo': './pages/Knowledge/modules/timepromo.html',
  'knowledge/dashboard': './pages/Knowledge/modules/dashboard.html',
  'knowledge/competitions': './pages/Knowledge/modules/competitions.html',
  'knowledge/leaderboard': './pages/Knowledge/modules/leaderboard.html',
  'knowledge/mentorship': './pages/Knowledge/modules/mentorship.html',
  'knowledge/social': './pages/Knowledge/modules/social.html',
  'knowledge/chat': './pages/Knowledge/modules/chat.html',
  'knowledge/ai': './pages/Knowledge/modules/ai.html',
  'knowledge/notifications': './pages/Knowledge/modules/notifications.html',
  'knowledge/settings': './pages/Knowledge/modules/settings.html',

  // Backward-compatible short aliases
  'knowledge/the-secret': './pages/Knowledge/bucket-list-the-secret.html',
  'knowledge/atomic-habits': './pages/Knowledge/day-week-atomic-habits.html',
  'knowledge/flow-state': './pages/Knowledge/deep-work-flow-state.html',
  'knowledge/social-accountability': './pages/Knowledge/social-feed-influence.html',
  'knowledge/habit-stacking': './pages/Knowledge/habit-stacking-tiny-habits.html',
  'knowledge/tiny-habits': './pages/Knowledge/habit-stacking-tiny-habits.html',
  'knowledge/kaizen': './pages/Knowledge/continuous-improvement-kaizen.html',
  'knowledge/j-curve': './pages/Knowledge/performance-dip-j-curve.html',
  'knowledge/research': './pages/Knowledge/behavioral-science-research.html',

  // Backward-compatible study/ aliases
  'study/the-secret': './pages/Knowledge/bucket-list-the-secret.html',
  'study/atomic-habits': './pages/Knowledge/day-week-atomic-habits.html',
  'study/flow-state': './pages/Knowledge/deep-work-flow-state.html',
  'study/social-accountability': './pages/Knowledge/social-feed-influence.html',
  'study/habit-stacking': './pages/Knowledge/habit-stacking-tiny-habits.html',
  'study/tiny-habits': './pages/Knowledge/habit-stacking-tiny-habits.html',
  'study/kaizen': './pages/Knowledge/continuous-improvement-kaizen.html',
  'study/j-curve': './pages/Knowledge/performance-dip-j-curve.html',
  'study/research': './pages/Knowledge/behavioral-science-research.html',

  // 13 Core Action Modules
  'features/day-task': './pages/modules/day-task.html',
  'features/weekly-task': './pages/modules/weekly-task.html',
  'features/long-goal': './pages/modules/long-goal.html',
  'features/bucket': './pages/modules/bucket.html',
  'features/diary': './pages/modules/diary.html',
  'features/dashboard': './pages/modules/dashboard.html',
  'features/competitions': './pages/modules/competitions.html',
  'features/leaderboard': './pages/modules/leaderboard.html',
  'features/mentorship': './pages/modules/mentorship.html',
  'features/social': './pages/modules/social.html',
  'features/chat': './pages/modules/chat.html',
  'features/studybook': './pages/modules/studybook.html',
  'features/timepromo': './pages/modules/timepromo.html',

  // 3 Platform & System Features
  'features/ai': './pages/modules/ai.html',
  'features/settings': './pages/modules/settings.html',
  'features/notifications': './pages/modules/notifications.html'
};

export const PAGE_TITLES = {
  home: 'NextGen Technologies — Intelligent Ecosystem & Time Chart',
  features: 'Modules & Features (16 Modules) — Time Chart',
  comparison: 'Time Chart vs Industry — Comparison & Architecture',
  billing: 'Subscriptions & Monetization — Time Chart',
  knowledge: 'Knowledge & Research Hub — NextGen Technologies',
  study: 'Knowledge & Research Hub — NextGen Technologies',
  terms: 'Terms & Privacy Policy — Time Chart by NextGen Technologies',
  privacy: 'Terms & Privacy Policy — Time Chart by NextGen Technologies',
  account: 'Account Portal (Log In / Sign Up) — Time Chart by NextGen Technologies',
  login: 'Log In — Time Chart by NextGen Technologies',
  signup: 'Sign Up — Time Chart by NextGen Technologies',
  'delete-account': 'Delete Account & Data — Time Chart by NextGen Technologies',

  // 8 Knowledge / Study Deep-Dive Titles
  'knowledge/j-curve': 'The J-Curve Effect — Time Chart Research',
  'knowledge/atomic-habits': 'Atomic Habits Framework — Time Chart Research',
  'knowledge/research': 'App Research & Data — Time Chart Research',
  'knowledge/kaizen': 'Kaizen & The 1% Rule — Time Chart Research',
  'knowledge/flow-state': 'Flow State Architecture — Time Chart Research',
  'knowledge/habit-stacking': 'Habit Stacking & Anchoring — Time Chart Research',
  'knowledge/tiny-habits': 'Habit Stacking & Anchoring — Time Chart Research',
  'knowledge/the-secret': 'The Secret & Visualization — Time Chart Research',
  'knowledge/social-accountability': 'Social Proof & Public Accountability — Time Chart Research',
  'knowledge/bucket-list-the-secret': 'The Secret & Visualization — Time Chart Research',
  'knowledge/day-week-atomic-habits': 'Atomic Habits Framework — Time Chart Research',
  'knowledge/deep-work-flow-state': 'Flow State Architecture — Time Chart Research',
  'knowledge/social-feed-influence': 'Social Proof & Public Accountability — Time Chart Research',
  'knowledge/habit-stacking-tiny-habits': 'Habit Stacking & Anchoring — Time Chart Research',
  'knowledge/continuous-improvement-kaizen': 'Kaizen & The 1% Rule — Time Chart Research',
  'knowledge/performance-dip-j-curve': 'The J-Curve Effect — Time Chart Research',
  'knowledge/behavioral-science-research': 'Behavioral Science Research — Time Chart Research',

  // 16 Module Knowledge Titles
  'knowledge/day-task': 'Day Task Knowledge & Video Guide — Time Chart',
  'knowledge/weekly-task': 'Weekly Task Knowledge & Video Guide — Time Chart',
  'knowledge/long-goal': 'Long-Term Goals Knowledge & Video Guide — Time Chart',
  'knowledge/bucket': 'Bucket List Knowledge & Video Guide — Time Chart',
  'knowledge/diary': 'Personal Diary Knowledge & Video Guide — Time Chart',
  'knowledge/studybook': 'StudyBook Knowledge & Video Guide — Time Chart',
  'knowledge/timepromo': 'TimePromo Focus Knowledge & Video Guide — Time Chart',
  'knowledge/dashboard': 'Analytics Dashboard Knowledge & Video Guide — Time Chart',
  'knowledge/competitions': 'Competitions Knowledge & Video Guide — Time Chart',
  'knowledge/leaderboard': 'Leaderboard Knowledge & Video Guide — Time Chart',
  'knowledge/mentorship': 'Mentorship Knowledge & Video Guide — Time Chart',
  'knowledge/social': 'Social Feed Knowledge & Video Guide — Time Chart',
  'knowledge/chat': 'Messaging & Groups Knowledge & Video Guide — Time Chart',
  'knowledge/ai': 'AI Mentor Knowledge & Video Guide — Time Chart',
  'knowledge/notifications': 'Smart Alarms & Reminders Knowledge & Video Guide — Time Chart',
  'knowledge/settings': 'Settings & Sync Knowledge & Video Guide — Time Chart',

  'study/j-curve': 'The J-Curve Effect — Time Chart Research',
  'study/atomic-habits': 'Atomic Habits Framework — Time Chart Research',
  'study/research': 'App Research & Data — Time Chart Research',
  'study/kaizen': 'Kaizen & The 1% Rule — Time Chart Research',
  'study/flow-state': 'Flow State Architecture — Time Chart Research',
  'study/habit-stacking': 'Habit Stacking & Anchoring — Time Chart Research',
  'study/tiny-habits': 'Habit Stacking & Anchoring — Time Chart Research',
  'study/the-secret': 'The Secret & Visualization — Time Chart Research',
  'study/social-accountability': 'Social Proof & Public Accountability — Time Chart Research',

  // 13 Module Detail Titles
  'features/day-task': 'Day Task Module — Time Chart',
  'features/weekly-task': 'Weekly Task Module — Time Chart',
  'features/long-goal': 'Long Goal Module — Time Chart',
  'features/bucket': 'Bucket List Module — Time Chart',
  'features/diary': 'Personal Diary Module — Time Chart',
  'features/dashboard': 'Analytics Dashboard Module — Time Chart',
  'features/competitions': 'Competitions Module — Time Chart',
  'features/leaderboard': 'Leaderboard Module — Time Chart',
  'features/mentorship': 'Mentorship Module — Time Chart',
  'features/social': 'Social Feed Module — Time Chart',
  'features/chat': 'Task-Connected Chat Module — Time Chart',
  'features/studybook': 'StudyBook Academic Canvas Module — Time Chart',
  'features/timepromo': 'TimePromo & Alarms Module — Time Chart',

  // 3 Platform Feature Titles
  'features/ai': 'Nova AI Copilot — Time Chart Feature',
  'features/settings': 'Settings & Sovereignty — Time Chart Feature',
  'features/notifications': 'Smart Notifications & Focus Guard — Time Chart Feature'
};

export const MODULE_NAMES = {
  'day-task': 'Day Task',
  'weekly-task': 'Weekly Task',
  'long-goal': 'Long Goal',
  'bucket': 'Bucket List',
  'diary': 'Personal Diary',
  'dashboard': 'Analytics Dashboard',
  'competitions': 'Competitions',
  'leaderboard': 'Leaderboard',
  'mentorship': 'Mentorship',
  'social': 'Social Feed',
  'chat': 'Chat',
  'studybook': 'StudyBook & Notes',
  'timepromo': 'TimePromo & Alarms',
  'ai': 'Nova AI',
  'settings': 'Settings',
  'notifications': 'Notifications'
};

