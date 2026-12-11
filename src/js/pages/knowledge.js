/**
 * NextGen Time Chart - Knowledge Hub Controller
 * Handles filtering and live search across the 8 Behavioral Science &
 * Academic Research studies in the Knowledge tab.
 */

class KnowledgeController {
  constructor() {
    this.isInitialized = false;
    this.activeFilter = 'all';
    this.searchQuery = '';
  }

  init() {
    if (!this.isInitialized) {
      this.isInitialized = true;
      this.bindEvents();
    }
    this.activeFilter = 'all';
    this.searchQuery = '';
    const searchInput = document.getElementById('knowledge-search-input');
    if (searchInput) searchInput.value = '';
    this.applyFilter();
  }

  bindEvents() {
    document.addEventListener('click', (e) => {
      const pill = e.target.closest('#knowledge-filter-bar [data-knowledge-filter]');
      if (!pill) return;
      e.preventDefault();
      this.activeFilter = pill.getAttribute('data-knowledge-filter') || 'all';
      this.applyFilter();
    });

    document.addEventListener('input', (e) => {
      if (e.target && e.target.id === 'knowledge-search-input') {
        this.searchQuery = (e.target.value || '').trim().toLowerCase();
        this.applyFilter();
      }
    });

    // Fallback handler for study images without inline onerror attributes
    document.addEventListener('error', (e) => {
      const img = e.target;
      if (img && img.tagName === 'IMG' && img.dataset.fallbackSrc) {
        const fallback = img.dataset.fallbackSrc;
        delete img.dataset.fallbackSrc;
        img.src = fallback;
      }
    }, true);
  }

  applyFilter() {
    const root = document.getElementById('knowledge-section');
    if (!root) return;

    const pills = root.querySelectorAll('#knowledge-filter-bar [data-knowledge-filter]');
    pills.forEach((btn) => {
      const f = btn.getAttribute('data-knowledge-filter');
      btn.classList.toggle('active', f === this.activeFilter);
    });

    const items = root.querySelectorAll('[data-knowledge-item]');
    let visibleCount = 0;

    items.forEach((card) => {
      const group = card.getAttribute('data-knowledge-group') || '';
      const text = (card.textContent || '').toLowerCase();

      const matchesFilter = this.activeFilter === 'all' || group === this.activeFilter;
      const matchesSearch = !this.searchQuery || text.includes(this.searchQuery);
      const show = matchesFilter && matchesSearch;
      card.hidden = !show;

      if (show) visibleCount += 1;
    });

    const resSection = document.getElementById('knowledge-research-section');
    if (resSection) resSection.hidden = visibleCount === 0;

    const emptyNotice = document.getElementById('knowledge-empty-state');
    if (emptyNotice) emptyNotice.hidden = visibleCount > 0;

    const countEl = document.getElementById('knowledge-count-label');
    if (countEl) {
      countEl.textContent = `Showing ${visibleCount} behavioral stud${visibleCount === 1 ? 'y' : 'ies'}`;
    }
  }
}

export const knowledgeController = new KnowledgeController();
