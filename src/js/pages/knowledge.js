/**
 * NextGen Time Chart - Knowledge Hub Controller
 * Handles category filtering (All / 16 Modules / 8 Cognitive Studies)
 * and live keyword filtering across Knowledge resources.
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
    let visibleModules = 0;
    let visibleResearch = 0;

    items.forEach((card) => {
      const kind = card.getAttribute('data-knowledge-kind') || '';
      const group = card.getAttribute('data-knowledge-group') || '';
      const text = (card.textContent || '').toLowerCase();

      let matchesFilter = true;
      if (this.activeFilter === 'modules') {
        matchesFilter = kind === 'module';
      } else if (this.activeFilter === 'research') {
        matchesFilter = kind === 'research';
      } else if (this.activeFilter !== 'all') {
        matchesFilter = kind === 'module' && group === this.activeFilter;
      }

      const matchesSearch = !this.searchQuery || text.includes(this.searchQuery);
      const show = matchesFilter && matchesSearch;
      card.hidden = !show;

      if (show) {
        if (kind === 'module') visibleModules += 1;
        else visibleResearch += 1;
      }
    });

    const modSection = document.getElementById('knowledge-modules-section');
    const resSection = document.getElementById('knowledge-research-section');
    if (modSection) modSection.hidden = visibleModules === 0;
    if (resSection) resSection.hidden = visibleResearch === 0;

    const emptyNotice = document.getElementById('knowledge-empty-state');
    if (emptyNotice) emptyNotice.hidden = visibleModules + visibleResearch > 0;

    const countEl = document.getElementById('knowledge-count-label');
    if (countEl) {
      const total = visibleModules + visibleResearch;
      countEl.textContent = `Showing ${total} resource${total === 1 ? '' : 's'} (${visibleModules} modules, ${visibleResearch} studies)`;
    }
  }
}

export const knowledgeController = new KnowledgeController();
