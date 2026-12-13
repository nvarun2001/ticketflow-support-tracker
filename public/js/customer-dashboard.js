import { api } from './api.js';
import { requireAuth } from './auth.js';
import {
  refreshIcons,
  renderAppShell,
  renderEmptyState,
  renderErrorState,
  renderPagination,
  renderTableSkeleton
} from './components.js';
import {
  debounce,
  escapeHtml,
  formatDate,
  getQueryParam,
  getTimeGreeting,
  renderCategoryBadge,
  renderPriorityBadge,
  renderStatusBadge
} from './utils.js';

const state = {
  search: getQueryParam('search') || '',
  status: getQueryParam('status') || '',
  priority: getQueryParam('priority') || '',
  category: getQueryParam('category') || '',
  sort: 'newest',
  page: 1,
  limit: 10
};

function renderSummaryCards(stats) {
  const cards = [
    { label: 'Total Tickets', value: stats.total, icon: 'layers', tone: 'slate', status: '' },
    { label: 'Active Tickets', value: stats.active, icon: 'activity', tone: 'blue', status: 'Open,In Progress,Awaiting Customer' },
    { label: 'Awaiting Customer', value: stats.awaitingCustomer, icon: 'clock', tone: 'violet', status: 'Awaiting Customer' },
    { label: 'Resolved Tickets', value: stats.resolved, icon: 'check-circle-2', tone: 'green', status: 'Resolved' },
    { label: 'Closed Tickets', value: stats.closed, icon: 'archive', tone: 'slate', status: 'Closed' }
  ];

  const grid = document.getElementById('customer-stats-grid');
  grid.innerHTML = cards
    .map(
      (c) => `
      <button type="button" class="stat-card" data-stat-status="${escapeHtml(c.status)}">
        <div class="stat-card-top">
          <span class="stat-label">${escapeHtml(c.label)}</span>
          <span class="stat-icon ${c.tone}"><i data-lucide="${c.icon}" width="16" height="16"></i></span>
        </div>
        <div class="stat-value">${c.value}</div>
      </button>`
    )
    .join('');

  grid.querySelectorAll('[data-stat-status]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextStatus = btn.getAttribute('data-stat-status');
      state.status = nextStatus;
      state.page = 1;
      const statusSelect = document.getElementById('cust-status-filter');
      statusSelect.value = nextStatus.includes(',') ? '' : nextStatus;
      loadTickets();
    });
  });
}

async function loadSummary() {
  try {
    const res = await api.get('/dashboard');
    renderSummaryCards(res.data.stats);
    refreshIcons();
  } catch (err) {
    // Keep summary graceful if dashboard fetch fails
    document.getElementById('customer-stats-grid').innerHTML = '';
  }
}

function renderTicketRows(items) {
  const container = document.getElementById('cust-tickets-container');
  if (!items || items.length === 0) {
    const hasFilter = state.search || state.status || state.priority || state.category;
    container.innerHTML = renderEmptyState({
      icon: 'ticket',
      title: hasFilter ? 'No matching tickets found' : 'No support tickets yet',
      description: hasFilter
        ? 'Try clearing or adjusting your search filters.'
        : 'Your support tickets will appear here once created by our support team.',
      actionHtml: hasFilter
        ? '<button type="button" id="empty-clear-btn" class="btn btn-secondary btn-sm">Clear Filters</button>'
        : ''
    });
    document.getElementById('empty-clear-btn')?.addEventListener('click', clearFilters);
    refreshIcons();
    return;
  }

  const rowsHtml = items
    .map(
      (t) => `
      <tr class="clickable-row" data-ticket-id="${escapeHtml(t.id)}">
        <td><span class="mono cell-primary">${escapeHtml(t.ticketNumber)}</span></td>
        <td class="ticket-title-cell">
          <a href="/ticket-details.html?id=${encodeURIComponent(t.id)}" class="ticket-title-link">${escapeHtml(t.title)}</a>
        </td>
        <td>${renderStatusBadge(t.status)}</td>
        <td>${renderPriorityBadge(t.priority)}</td>
        <td>${renderCategoryBadge(t.category)}</td>
        <td>${t.assignedAgentName ? escapeHtml(t.assignedAgentName) : '<span class="text-muted">Unassigned</span>'}</td>
        <td class="text-muted text-small">${formatDate(t.updatedAt || t.createdAt)}</td>
      </tr>`
    )
    .join('');

  const mobileCardsHtml = items
    .map(
      (t) => `
      <div class="mobile-ticket-card" data-ticket-id="${escapeHtml(t.id)}">
        <div class="mobile-ticket-card-top">
          <span class="mono cell-primary">${escapeHtml(t.ticketNumber)}</span>
          ${renderStatusBadge(t.status)}
        </div>
        <div class="mobile-ticket-card-title">${escapeHtml(t.title)}</div>
        <div class="mobile-ticket-card-meta">
          ${renderPriorityBadge(t.priority)}
          ${renderCategoryBadge(t.category)}
          <span>•</span>
          <span>${formatDate(t.updatedAt || t.createdAt)}</span>
        </div>
      </div>`
    )
    .join('');

  container.innerHTML = `
    <div class="table-wrap desktop-table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Ticket ID</th>
            <th>Title</th>
            <th>Status</th>
            <th>Priority</th>
            <th>Category</th>
            <th>Assigned Agent</th>
            <th>Last Updated</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
    <div class="mobile-card-list">${mobileCardsHtml}</div>
  `;

  container.querySelectorAll('[data-ticket-id]').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('a')) return;
      const id = el.getAttribute('data-ticket-id');
      window.location.href = `/ticket-details.html?id=${encodeURIComponent(id)}`;
    });
  });

  refreshIcons();
}

async function loadTickets() {
  const container = document.getElementById('cust-tickets-container');
  const paginationBar = document.getElementById('cust-pagination-bar');
  container.innerHTML = renderTableSkeleton(5, 7);

  try {
    const res = await api.get('/tickets', {
      search: state.search,
      status: state.status,
      priority: state.priority,
      category: state.category,
      sort: state.sort,
      page: state.page,
      limit: state.limit
    });

    renderTicketRows(res.data.items);
    renderPagination(
      paginationBar,
      res.data.pagination,
      (nextPage) => {
        state.page = nextPage;
        loadTickets();
      },
      (nextLimit) => {
        state.limit = nextLimit;
        state.page = 1;
        loadTickets();
      }
    );
  } catch (err) {
    container.innerHTML = renderErrorState(err.message, 'retry-cust-tickets-btn');
    paginationBar.innerHTML = '';
    refreshIcons();
    document.getElementById('retry-cust-tickets-btn')?.addEventListener('click', loadTickets);
  }
}

function clearFilters() {
  state.search = '';
  state.status = '';
  state.priority = '';
  state.category = '';
  state.sort = 'newest';
  state.page = 1;

  document.getElementById('cust-search-input').value = '';
  document.getElementById('cust-status-filter').value = '';
  document.getElementById('cust-priority-filter').value = '';
  document.getElementById('cust-category-filter').value = '';
  document.getElementById('cust-sort-select').value = 'newest';
  loadTickets();
}

async function init() {
  const session = await requireAuth(['customer']);
  if (!session) return;

  renderAppShell({
    user: session.profile,
    activeNav: 'dashboard',
    pageTitle: 'Customer Portal',
    initialSearch: state.search
  });

  const firstName = session.profile.name.split(/\s+/)[0] || session.profile.name;
  document.getElementById('customer-greeting').textContent = `${getTimeGreeting()}, ${firstName}`;

  const searchInput = document.getElementById('cust-search-input');
  const statusSelect = document.getElementById('cust-status-filter');
  const prioritySelect = document.getElementById('cust-priority-filter');
  const categorySelect = document.getElementById('cust-category-filter');
  const sortSelect = document.getElementById('cust-sort-select');

  searchInput.value = state.search;
  statusSelect.value = state.status;
  prioritySelect.value = state.priority;
  categorySelect.value = state.category;

  searchInput.addEventListener(
    'input',
    debounce((e) => {
      state.search = e.target.value.trim();
      state.page = 1;
      loadTickets();
    }, 280)
  );

  statusSelect.addEventListener('change', (e) => {
    state.status = e.target.value;
    state.page = 1;
    loadTickets();
  });

  prioritySelect.addEventListener('change', (e) => {
    state.priority = e.target.value;
    state.page = 1;
    loadTickets();
  });

  categorySelect.addEventListener('change', (e) => {
    state.category = e.target.value;
    state.page = 1;
    loadTickets();
  });

  sortSelect.addEventListener('change', (e) => {
    state.sort = e.target.value;
    state.page = 1;
    loadTickets();
  });

  document.getElementById('cust-clear-filters-btn').addEventListener('click', clearFilters);
  document.getElementById('refresh-customer-btn').addEventListener('click', () => {
    loadSummary();
    loadTickets();
  });

  await Promise.all([loadSummary(), loadTickets()]);
}

init();
