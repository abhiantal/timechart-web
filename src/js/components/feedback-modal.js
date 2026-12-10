/**
 * NextGen Component Adapter - Legacy FeedbackModalController shim
 * Delegates cleanly to the full-screen Feedback Portal (#feedback).
 */

import { tabController } from './tabs.js?v=86';
import { feedbackController } from '../pages/feedback.js?v=88';

class FeedbackModalController {
  init() {
    feedbackController.setupGlobalHooks(() => this.open());
  }

  open() {
    tabController.navigate('feedback', true);
  }

  close() {
    tabController.navigate('home', true);
  }
}

export const feedbackModalController = new FeedbackModalController();
