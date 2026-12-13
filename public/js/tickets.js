import { api } from './api.js';
import { requireAuth } from './auth.js';
import {
  openModal,
  refreshIcons,
  renderAppShell,
  renderEmptyState,
  renderErrorState,
  renderPagination,
  renderTableSkeleton,
  setButtonLoading,
  showConfirmDialog,
  showToast
} from './components.js';
import {
  ALLOWED_STATUS_TRANSITIONS,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  debounce,
  escapeHtml,
  formatDate,
  getQueryParam,
  renderCategoryBadge,
  renderPriorityBadge,
  renderStatusBadge
} from './utils.js';

let currentUser = null;
let agentsList = [];

const state = {
  search: getQueryParam('search') || '',
  status: getQueryParam('status') || '',
  priority: getQueryParam('priority') || '',
  category: getQueryParam('category') || '',
  assignedAgentId: '',
  sort: 'newest',
  page: 1,
  limit: 10
};

function renderActiveFilterChips() {
  const bar = document.getElementById('active-filters-bar');
  const chips = [];

  if (state.search) chips.push({ key: 'search', label: `Search: "${state.search}"` });
  if (state.status) chips.push({ key: 'status', label: `Status: ${state.status}` });
  if (state.priority) chips.push({ key: 'priority', label: `Priority: ${state.priority}` });
  if (state.category) chips.push({ key: 'category', label: `Category: ${state.category}` });
  if (state.assignedAgentId) {
    let agentLabel = 'Unassigned';
    if (state.assignedAgentId !== 'unassigned') {
      const found = agentsList.find((a) => a.uid === state.assignedAgentId);
      agentLabel = found ? found.name : state.assignedAgentId;
    }
    chips.push({ key: 'assignedAgentId', label: `Agent: ${agentLabel}` });
  }

  if (chips.length === 0) {
    bar.classList.add('hidden');
    bar.innerHTML = '';
    return;
  }

  bar.classList.remove('hidden');
  bar.innerHTML = chips
    .map(
      (c) => `
      <span class="filter-chip">
        <span>${escapeHtml(c.label)}</span>
        <button type="button" data-remove-chip="${c.key}" aria-label="Remove ${escapeHtml(c.label)} filter">
          <i data-lucide="x" width="13" height="13"></i>
        </button>
      </span>`
    )
    .join('');

  bar.querySelectorAll('[data-remove-chip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-remove-chip');
      state[key] = '';
      state.page = 1;
      syncControlsFromState();
      loadTickets();
    });
  });

  refreshIcons();
}

function syncControlsFromState() {
  document.getElementById('tickets-search-input').value = state.search;
  document.getElementById('filter-status').value = state.status;
  document.getElementById('filter-priority').value = state.priority;
  document.getElementById('filter-category').value = state.category;
  document.getElementById('filter-agent').value = state.assignedAgentId;
  document.getElementById('sort-tickets').value = state.sort;
}

function clearAllFilters() {
  state.search = '';
  state.status = '';
  state.priority = '';
  state.category = '';
  state.assignedAgentId = '';
  state.sort = 'newest';
  state.page = 1;
  syncControlsFromState();
  loadTickets();
}

function openQuickEditModal(ticket) {
  const allowedNext = ALLOWED_STATUS_TRANSITIONS[ticket.status] || [];
  const statusOptions = [ticket.status, ...allowedNext];

  openModal({
    title: `Edit ${ticket.ticketNumber}`,
    bodyHtml: `
      <form id="quick-edit-form" style="display:flex; flex-direction:column; gap:14px;">
        <div class="form-group">
          <label for="qe-title" class="form-label">Title</label>
          <input type="text" id="qe-title" class="form-control" value="${escapeHtml(ticket.title)}" required />
        </div>
        <div class="form-group">
          <label for="qe-description" class="form-label">Description</label>
          <textarea id="qe-description" class="form-textarea" required>${escapeHtml(ticket.description)}</textarea>
        </div>
        <div class="modal-form-grid-2">
          <div class="form-group">
            <label for="qe-status" class="form-label">Status</label>
            <select id="qe-status" class="form-select">
              ${statusOptions
                .map((s) => `<option value="${escapeHtml(s)}" ${s === ticket.status ? 'selected' : ''}>${escapeHtml(s)}</option>`)
                .join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="qe-priority" class="form-label">Priority</label>
            <select id="qe-priority" class="form-select">
              ${TICKET_PRIORITIES.map(
                (p) => `<option value="${escapeHtml(p)}" ${p === ticket.priority ? 'selected' : ''}>${escapeHtml(p)}</option>`
              ).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="qe-category" class="form-label">Category</label>
            <select id="qe-category" class="form-select">
              ${TICKET_CATEGORIES.map(
                (c) => `<option value="${escapeHtml(c)}" ${c === ticket.category ? 'selected' : ''}>${escapeHtml(c)}</option>`
              ).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="qe-agent" class="form-label">Assigned Agent</label>
            <select id="qe-agent" class="form-select">
              <option value="">Unassigned</option>
              ${agentsList
                .map(
                  (a) =>
                    `<option value="${escapeHtml(a.uid)}" ${a.uid === ticket.assignedAgentId ? 'selected' : ''}>${escapeHtml(a.name)}</option>`
                )
                .join('')}
            </select>
          </div>
        </div>
        <span class="form-error" id="qe-error"></span>
        <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:4px;">
          <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
          <button type="submit" id="qe-save-btn" class="btn btn-primary">Save Changes</button>
        </div>
      </form>
    `,
    onMount: (modal, close) => {
      const form = modal.querySelector('#quick-edit-form');
      const saveBtn = modal.querySelector('#qe-save-btn');
      const errEl = modal.querySelector('#qe-error');

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        errEl.textContent = '';
        const nextStatus = modal.querySelector('#qe-status').value;

        if (nextStatus === 'Closed' && ticket.status !== 'Closed') {
          const ok = await showConfirmDialog({
            title: `Close ${ticket.ticketNumber}?`,
            message: 'Closing a ticket marks it as completed and prevents further status transitions.',
            confirmLabel: 'Close Ticket',
            variant: 'danger'
          });
          if (!ok) return;
        }

        setButtonLoading(saveBtn, true, 'Saving...');
        try {
          await api.patch(`/tickets/${encodeURIComponent(ticket.id)}`, {
            title: modal.querySelector('#qe-title').value.trim(),
            description: modal.querySelector('#qe-description').value.trim(),
            status: nextStatus,
            priority: modal.querySelector('#qe-priority').value,
            category: modal.querySelector('#qe-category').value,
            assignedAgentId: modal.querySelector('#qe-agent').value || null
          });
          close();
          showToast(`${ticket.ticketNumber} updated successfully.`, 'success');
          loadTickets();
        } catch (err) {
          errEl.textContent = err.message;
          setButtonLoading(saveBtn, false);
        }
      });
    }
  });
}

function openQuickAssignModal(ticket) {
  openModal({
    title: `Assign ${ticket.ticketNumber}`,
    size: 'sm',
    bodyHtml: `
      <form id="quick-assign-form" style="display:flex; flex-direction:column; gap:14px;">
        <div class="form-group">
          <label for="qa-agent" class="form-label">Select Support Agent</label>
          <select id="qa-agent" class="form-select">
            <option value="">Unassigned</option>
            ${agentsList
              .map(
                (a) =>
                  `<option value="${escapeHtml(a.uid)}" ${a.uid === ticket.assignedAgentId ? 'selected' : ''}>${escapeHtml(a.name)} (${escapeHtml(a.email)})</option>`
              )
              .join('')}
          </select>
        </div>
        <span class="form-error" id="qa-error"></span>
        <div style="display:flex; justify-content:flex-end; gap:10px;">
          <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
          <button type="submit" id="qa-save-btn" class="btn btn-primary">Update Assignment</button>
        </div>
      </form>
    `,
    onMount: (modal, close) => {
      const form = modal.querySelector('#quick-assign-form');
      const saveBtn = modal.querySelector('#qa-save-btn');
      const errEl = modal.querySelector('#qa-error');

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        errEl.textContent = '';
        setButtonLoading(saveBtn, true, 'Assigning...');
        try {
          await api.patch(`/tickets/${encodeURIComponent(ticket.id)}`, {
            assignedAgentId: modal.querySelector('#qa-agent').value || null
          });
          close();
          showToast(`Assignment updated for ${ticket.ticketNumber}.`, 'success');
          loadTickets();
        } catch (err) {
          errEl.textContent = err.message;
          setButtonLoading(saveBtn, false);
        }
      });
    }
  });
}

function openQuickStatusModal(ticket) {
  const allowedNext = ALLOWED_STATUS_TRANSITIONS[ticket.status] || [];
  if (allowedNext.length === 0) {
    showToast(`${ticket.ticketNumber} is already Closed.`, 'info');
    return;
  }

  openModal({
    title: `Update Status — ${ticket.ticketNumber}`,
    size: 'sm',
    bodyHtml: `
      <form id="quick-status-form" style="display:flex; flex-direction:column; gap:14px;">
        <p class="text-small text-muted">Current status: <strong>${escapeHtml(ticket.status)}</strong></p>
        <div class="form-group">
          <label for="qs-status" class="form-label">New Status</label>
          <select id="qs-status" class="form-select">
            ${allowedNext.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('')}
          </select>
        </div>
        <span class="form-error" id="qs-error"></span>
        <div style="display:flex; justify-content:flex-end; gap:10px;">
          <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
          <button type="submit" id="qs-save-btn" class="btn btn-primary">Update Status</button>
        </div>
      </form>
    `,
    onMount: (modal, close) => {
      const form = modal.querySelector('#quick-status-form');
      const saveBtn = modal.querySelector('#qs-save-btn');
      const errEl = modal.querySelector('#qs-error');

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        errEl.textContent = '';
        const nextStatus = modal.querySelector('#qs-status').value;

        if (nextStatus === 'Closed') {
          const ok = await showConfirmDialog({
            title: `Close ${ticket.ticketNumber}?`,
            message: 'Are you sure you want to close this ticket? Closed tickets cannot be reopened.',
            confirmLabel: 'Close Ticket',
            variant: 'danger'
          });
          if (!ok) return;
        }

        setButtonLoading(saveBtn, true, 'Updating...');
        try {
          await api.patch(`/tickets/${encodeURIComponent(ticket.id)}`, { status: nextStatus });
          close();
          showToast(`${ticket.ticketNumber} moved to ${nextStatus}.`, 'success');
          loadTickets();
        } catch (err) {
          errEl.textContent = err.message;
          setButtonLoading(saveBtn, false);
        }
      });
    }
  });
}

function renderTickets(items) {
  const container = document.getElementById('tickets-table-container');

  if (!items || items.length === 0) {
    const hasFilter =
      state.search || state.status || state.priority || state.category || state.assignedAgentId;
    container.innerHTML = renderEmptyState({
      icon: 'ticket',
      title: hasFilter ? 'No matching tickets found' : 'No tickets in database',
      description: hasFilter
        ? 'No tickets matched your current search or filter criteria.'
        : 'Create your first support ticket to get started.',
      actionHtml: hasFilter
        ? '<button type="button" id="empty-reset-filters-btn" class="btn btn-secondary btn-sm">Clear All Filters</button>'
        : '<a href="/create-ticket.html" class="btn btn-primary btn-sm">Create Ticket</a>'
    });
    document.getElementById('empty-reset-filters-btn')?.addEventListener('click', clearAllFilters);
    refreshIcons();
    return;
  }

  const rowsHtml = items
    .map(
      (t) => `
      <tr class="clickable-row" data-ticket-row="${escapeHtml(t.id)}">
        <td><span class="mono cell-primary">${escapeHtml(t.ticketNumber)}</span></td>
        <td class="ticket-title-cell">
          <a href="/ticket-details.html?id=${encodeURIComponent(t.id)}" class="ticket-title-link">${escapeHtml(t.title)}</a>
        </td>
        <td>
          <div class="cell-primary">${escapeHtml(t.customerName)}</div>
          <div class="cell-secondary">${escapeHtml(t.customerEmail)}</div>
        </td>
        <td>${renderPriorityBadge(t.priority)}</td>
        <td>${renderStatusBadge(t.status)}</td>
        <td>${renderCategoryBadge(t.category)}</td>
        <td>${t.assignedAgentName ? escapeHtml(t.assignedAgentName) : '<span class="text-muted">Unassigned</span>'}</td>
        <td class="text-muted text-small">${formatDate(t.createdAt)}</td>
        <td style="text-align:right;" data-no-row-nav>
          <div class="dropdown" style="display:inline-block;">
            <button type="button" class="btn-icon" data-row-menu-btn="${escapeHtml(t.id)}" aria-label="Ticket actions">
              <i data-lucide="more-vertical" width="16" height="16"></i>
            </button>
            <div class="dropdown-menu hidden" data-row-menu="${escapeHtml(t.id)}">
              <a href="/ticket-details.html?id=${encodeURIComponent(t.id)}" class="dropdown-item">
                <i data-lucide="eye"></i><span>View Details</span>
              </a>
              <button type="button" class="dropdown-item" data-action="edit" data-id="${escapeHtml(t.id)}">
                <i data-lucide="pencil"></i><span>Edit Ticket</span>
              </button>
              <button type="button" class="dropdown-item" data-action="assign" data-id="${escapeHtml(t.id)}">
                <i data-lucide="user-plus"></i><span>Change Assigned Agent</span>
              </button>
              <button type="button" class="dropdown-item" data-action="status" data-id="${escapeHtml(t.id)}">
                <i data-lucide="refresh-cw"></i><span>Update Status</span>
              </button>
            </div>
          </div>
        </td>
      </tr>`
    )
    .join('');

  const mobileCardsHtml = items
    .map(
      (t) => `
      <div class="mobile-ticket-card" data-ticket-row="${escapeHtml(t.id)}">
        <div class="mobile-ticket-card-top">
          <span class="mono cell-primary">${escapeHtml(t.ticketNumber)}</span>
          ${renderStatusBadge(t.status)}
        </div>
        <div class="mobile-ticket-card-title">${escapeHtml(t.title)}</div>
        <div class="mobile-ticket-card-meta">
          ${renderPriorityBadge(t.priority)}
          <span>${escapeHtml(t.customerName)}</span>
          <span>•</span>
          <span>${t.assignedAgentName ? escapeHtml(t.assignedAgentName) : 'Unassigned'}</span>
        </div>
        <div class="mobile-ticket-card-actions" data-no-row-nav>
          <button type="button" class="btn btn-secondary btn-sm" data-action="edit" data-id="${escapeHtml(t.id)}">Edit</button>
          <button type="button" class="btn btn-secondary btn-sm" data-action="assign" data-id="${escapeHtml(t.id)}">Assign</button>
          <button type="button" class="btn btn-secondary btn-sm" data-action="status" data-id="${escapeHtml(t.id)}">Status</button>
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
            <th>Ticket Title</th>
            <th>Customer</th>
            <th>Priority</th>
            <th>Status</th>
            <th>Category</th>
            <th>Assigned Agent</th>
            <th>Created Date</th>
            <th style="text-align:right;">Actions</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
    <div class="mobile-card-list">${mobileCardsHtml}</div>
  `;

  const ticketMap = new Map(items.map((t) => [t.id, t]));

  // Row click navigation
  container.querySelectorAll('[data-ticket-row]').forEach((row) => {
    row.addEventListener('click', (e) => {
      if (e.target.closest('[data-no-row-nav]') || e.target.closest('a')) return;
      const id = row.getAttribute('data-ticket-row');
      window.location.href = `/ticket-details.html?id=${encodeURIComponent(id)}`;
    });
  });

  // Three-dot menu toggles
  container.querySelectorAll('[data-row-menu-btn]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.getAttribute('data-row-menu-btn');
      const targetMenu = container.querySelector(`[data-row-menu="${CSS.escape(id)}"]`);
      container.querySelectorAll('[data-row-menu]').forEach((m) => {
        if (m !== targetMenu) m.classList.add('hidden');
      });
      targetMenu.classList.toggle('hidden');
    });
  });

  // Row action handlers
  container.querySelectorAll('[data-action]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      container.querySelectorAll('[data-row-menu]').forEach((m) => m.classList.add('hidden'));
      const action = btn.getAttribute('data-action');
      const ticket = ticketMap.get(btn.getAttribute('data-id'));
      if (!ticket) return;

      if (action === 'edit') openQuickEditModal(ticket);
      if (action === 'assign') openQuickAssignModal(ticket);
      if (action === 'status') openQuickStatusModal(ticket);
    });
  });

  refreshIcons();
}

document.addEventListener('click', (e) => {
  if (!e.target.closest('[data-no-row-nav]')) {
    document.querySelectorAll('[data-row-menu]').forEach((m) => m.classList.add('hidden'));
  }
});

async function loadTickets() {
  renderActiveFilterChips();
  const container = document.getElementById('tickets-table-container');
  const paginationBar = document.getElementById('tickets-pagination-bar');
  container.innerHTML = renderTableSkeleton(6, 9);

  try {
    const res = await api.get('/tickets', {
      search: state.search,
      status: state.status,
      priority: state.priority,
      category: state.category,
      assignedAgentId: state.assignedAgentId,
      sort: state.sort,
      page: state.page,
      limit: state.limit
    });

    renderTickets(res.data.items);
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
    container.innerHTML = renderErrorState(err.message, 'retry-tickets-btn');
    paginationBar.innerHTML = '';
    refreshIcons();
    document.getElementById('retry-tickets-btn')?.addEventListener('click', loadTickets);
  }
}

async function loadAgentsFilterOptions() {
  try {
    const res = await api.get('/agents');
    agentsList = res.data.agents || [];
    const select = document.getElementById('filter-agent');
    for (const agent of agentsList) {
      const opt = document.createElement('option');
      opt.value = agent.uid;
      opt.textContent = agent.name;
      select.appendChild(opt);
    }
    select.value = state.assignedAgentId;
  } catch {
    agentsList = [];
  }
}

async function init() {
  const session = await requireAuth(['agent']);
  if (!session) return;
  currentUser = session.profile;

  const isAssignedMine = getQueryParam('assigned') === 'me';
  if (isAssignedMine) {
    state.assignedAgentId = currentUser.uid;
  } else if (getQueryParam('assignedAgentId')) {
    state.assignedAgentId = getQueryParam('assignedAgentId');
  }

  renderAppShell({
    user: currentUser,
    activeNav: isAssignedMine ? 'assigned' : 'tickets',
    pageTitle: isAssignedMine ? 'My Assigned Tickets' : 'All Tickets',
    initialSearch: state.search
  });

  if (isAssignedMine) {
    document.getElementById('tickets-page-heading').textContent = 'My Assigned Tickets';
    document.getElementById('tickets-page-subheading').textContent =
      'Support tickets currently assigned to your queue.';
  }

  await loadAgentsFilterOptions();
  syncControlsFromState();

  document.getElementById('tickets-search-input').addEventListener(
    'input',
    debounce((e) => {
      state.search = e.target.value.trim();
      state.page = 1;
      loadTickets();
    }, 280)
  );

  document.getElementById('filter-status').addEventListener('change', (e) => {
    state.status = e.target.value;
    state.page = 1;
    loadTickets();
  });

  document.getElementById('filter-priority').addEventListener('change', (e) => {
    state.priority = e.target.value;
    state.page = 1;
    loadTickets();
  });

  document.getElementById('filter-category').addEventListener('change', (e) => {
    state.category = e.target.value;
    state.page = 1;
    loadTickets();
  });

  document.getElementById('filter-agent').addEventListener('change', (e) => {
    state.assignedAgentId = e.target.value;
    state.page = 1;
    loadTickets();
  });

  document.getElementById('sort-tickets').addEventListener('change', (e) => {
    state.sort = e.target.value;
    state.page = 1;
    loadTickets();
  });

  document.getElementById('clear-filters-btn').addEventListener('click', clearAllFilters);
  document.getElementById('refresh-tickets-btn').addEventListener('click', loadTickets);

  await loadTickets();
}

init();
