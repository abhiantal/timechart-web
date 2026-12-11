/**
 * NextGen Utils - DOM Manipulation Helpers
 * Ergonomic, lightweight wrappers for standard DOM APIs.
 */

/**
 * Select a single element matching selector.
 */
export const $ = (selector, context = document) => {
  return context.querySelector(selector);
};

/**
 * Select all elements matching selector as an Array.
 */
export const $$ = (selector, context = document) => {
  return Array.from(context.querySelectorAll(selector));
};

/**
 * Add an event listener to element(s).
 */
export const on = (targets, event, handler, options = {}) => {
  const elements = Array.isArray(targets) || targets instanceof NodeList ? targets : [targets];
  elements.forEach(el => {
    if (el && el.addEventListener) {
      el.addEventListener(event, handler, options);
    }
  });
};

/**
 * Class manipulation helpers.
 */
export const addClass = (el, ...classes) => el && el.classList.add(...classes);
export const removeClass = (el, ...classes) => el && el.classList.remove(...classes);

/**
 * Escapes HTML special characters to prevent markup injection in template literals.
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
