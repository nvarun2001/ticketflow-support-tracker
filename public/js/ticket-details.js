import { api } from './api.js';
import { requireAuth } from './auth.js';
import {
  openModal,
  refreshIcons,
  renderAppShell,
  renderEmptyState,
  renderErrorState,
  setButtonLoading,
  showConfirmDialog,
  showToast
} from './components.js';
import {
  ALLOWED_STATUS_TRANSITIONS,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  escapeHtml,
  formatDateTime,
  getInitials,
  getQueryParam,
  renderCategoryBadge,
  renderPriorityBadge,
  renderStatusBadge
} from './utils.js';

let currentUser = null;
let ticketId = null;
let currentTicket = null;
let historyItems = [];
let commentItems = [];
let agentsList = [];

function buildProgressTrackerHtml(ticket, history) {
  // Determine stages actually reached based on history + current status (never mark skipped stages as completed)
  const visitedStatuses = new Set(history.map((h) => h.newStatus));
  visitedStatuses.add(ticket.status);

  const stages = [
    { key: 'Open', label: 'Submitted' },
    { key: 'In Progress', label: 'In Progress' },
    { key: 'Awaiting Customer', label: 'Awaiting Customer' },
    { key: 'Resolved', label: 'Resolved' },
    { key: 'Closed', label: 'Closed' }
  ];

  const currentIdx = stages.findIndex((s) => s.key === ticket.status);

  return `
    <div class="progress-tracker" aria-label="Ticket Progress">
      ${stages
        .map((stage, idx) => {
          const isCurrent = stage.key === ticket.status;
          const isCompleted = !isCurrent && idx < currentIdx && visitedStatuses.has(stage.key);
          const stateClass = isCurrent ? 'is-current' : isCompleted ? 'is-completed' : '';
          const iconHtml = isCompleted
            ? '<i data-lucide="check" width="15" height="15"></i>'
            : `<span>${idx + 1}</span>`;
          return `
            <div class="progress-step ${stateClass}">
              <div class="progress-step-circle">${iconHtml}</div>
              <div class="progress-step-label">${escapeHtml(stage.label)}</div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

function renderCommentsHtml(comments) {
  if (!comments || comments.length === 0) {
    return renderEmptyState({
      icon: 'message-square',
      title: 'No comments yet',
      description:
        currentUser.role === 'agent'
          ? 'Add a customer-visible update below to communicate progress.'
          : 'Support agent updates will appear here once posted.'
    });
  }

  return `
    <div class="comments-list">
      ${comments
        .map(
          (c) => `
          <div class="comment-item">
            <div class="avatar avatar-sm ${c.authorRole === 'agent' ? 'avatar-blue' : ''}">
              ${escapeHtml(getInitials(c.authorName))}
            </div>
            <div class="comment-body">
              <div class="comment-header">
                <div style="display:flex; align-items:center; gap:8px;">
                  <span class="comment-author">${escapeHtml(c.authorName)}</span>
                  <span class="badge badge-category" style="font-size:0.6875rem; padding:2px 8px;">Support Agent</span>
                </div>
                <span class="comment-time">${formatDateTime(c.createdAt)}</span>
              </div>
              <p class="comment-text">${escapeHtml(c.content)}</p>
            </div>
          </div>`
        )
        .join('')}
    </div>
  `;
}

function renderHistoryHtml(history) {
  if (!history || history.length === 0) {
    return renderEmptyState({
      icon: 'history',
      title: 'No status history recorded',
      description: 'Status changes will be tracked chronologically here.'
    });
  }

  return `
    <div class="timeline">
      ${history
        .map((item) => {
          const transitionText = item.oldStatus
            ? `Moved from <strong>${escapeHtml(item.oldStatus)}</strong> to <strong>${escapeHtml(item.newStatus)}</strong>`
            : `Ticket created with status <strong>${escapeHtml(item.newStatus)}</strong>`;
          return `
            <div class="timeline-item">
              <div class="timeline-dot"></div>
              <div class="timeline-header">
                <span style="font-size:0.875rem;">${transitionText}</span>
                ${renderStatusBadge(item.newStatus)}
              </div>
              <div class="timeline-meta">
                By ${escapeHtml(item.changedByName || 'Support Agent')} • ${formatDateTime(item.timestamp)}
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

function openEditTicketModal() {
  const allowedNext = ALLOWED_STATUS_TRANSITIONS[currentTicket.status] || [];
  const statusOptions = [currentTicket.status, ...allowedNext];

  openModal({
    title: `Edit Ticket — ${currentTicket.ticketNumber}`,
    bodyHtml: `
      <form id="edit-ticket-modal-form" style="display:flex; flex-direction:column; gap:14px;">
        <div class="form-group">
          <label for="edit-title" class="form-label">Ticket Title</label>
          <input type="text" id="edit-title" class="form-control" value="${escapeHtml(currentTicket.title)}" maxlength="150" required />
        </div>
        <div class="form-group">
          <label for="edit-description" class="form-label">Description</label>
          <textarea id="edit-description" class="form-textarea" rows="5" maxlength="5000" required>${escapeHtml(currentTicket.description)}</textarea>
        </div>
        <div class="modal-form-grid-2">
          <div class="form-group">
            <label for="edit-status" class="form-label">Status</label>
            <select id="edit-status" class="form-select">
              ${statusOptions
                .map(
                  (s) =>
                    `<option value="${escapeHtml(s)}" ${s === currentTicket.status ? 'selected' : ''}>${escapeHtml(s)}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="edit-priority" class="form-label">Priority</label>
            <select id="edit-priority" class="form-select">
              ${TICKET_PRIORITIES.map(
                (p) =>
                  `<option value="${escapeHtml(p)}" ${p === currentTicket.priority ? 'selected' : ''}>${escapeHtml(p)}</option>`
              ).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="edit-category" class="form-label">Category</label>
            <select id="edit-category" class="form-select">
              ${TICKET_CATEGORIES.map(
                (c) =>
                  `<option value="${escapeHtml(c)}" ${c === currentTicket.category ? 'selected' : ''}>${escapeHtml(c)}</option>`
              ).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="edit-agent" class="form-label">Assigned Agent</label>
            <select id="edit-agent" class="form-select">
              <option value="">Unassigned</option>
              ${agentsList
                .map(
                  (a) =>
                    `<option value="${escapeHtml(a.uid)}" ${a.uid === currentTicket.assignedAgentId ? 'selected' : ''}>${escapeHtml(a.name)}</option>`
                )
                .join('')}
            </select>
          </div>
        </div>
        <span class="form-error" id="edit-modal-error"></span>
        <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:4px;">
          <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
          <button type="submit" id="edit-modal-save-btn" class="btn btn-primary">Save Changes</button>
        </div>
      </form>
    `,
    onMount: (modal, close) => {
      const form = modal.querySelector('#edit-ticket-modal-form');
      const saveBtn = modal.querySelector('#edit-modal-save-btn');
      const errEl = modal.querySelector('#edit-modal-error');

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        errEl.textContent = '';

        const nextStatus = modal.querySelector('#edit-status').value;
        if (nextStatus === 'Closed' && currentTicket.status !== 'Closed') {
          const confirmed = await showConfirmDialog({
            title: `Close ${currentTicket.ticketNumber}?`,
            message:
              'Closing this ticket confirms the issue is completed. Closed tickets cannot be reopened.',
            confirmLabel: 'Close Ticket',
            variant: 'danger'
          });
          if (!confirmed) return;
        }

        setButtonLoading(saveBtn, true, 'Saving...');
        try {
          await api.patch(`/tickets/${encodeURIComponent(ticketId)}`, {
            title: modal.querySelector('#edit-title').value.trim(),
            description: modal.querySelector('#edit-description').value.trim(),
            status: nextStatus,
            priority: modal.querySelector('#edit-priority').value,
            category: modal.querySelector('#edit-category').value,
            assignedAgentId: modal.querySelector('#edit-agent').value || null
          });
          close();
          showToast('Ticket updated successfully.', 'success');
          await loadTicketWorkspace();
        } catch (err) {
          errEl.textContent = err.message;
          setButtonLoading(saveBtn, false);
        }
      });
    }
  });
}

function renderTicketDetails() {
  const root = document.getElementById('ticket-details-root');
  const isAgent = currentUser.role === 'agent';
  const backUrl = isAgent ? '/tickets.html' : '/customer-dashboard.html';
  const backLabel = isAgent ? 'Back to Tickets' : 'Back to My Tickets';

  const allowedNext = ALLOWED_STATUS_TRANSITIONS[currentTicket.status] || [];
  const statusSelectOptions = [currentTicket.status, ...allowedNext];

  const agentSidebarControlsHtml = isAgent
    ? `
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Quick Agent Updates</h3>
            <p class="card-subtitle">Update workflow state or assignment</p>
          </div>
        </div>
        <div class="card-body" style="display:flex; flex-direction:column; gap:12px;">
          <div class="form-group">
            <label for="quick-status-select" class="form-label">Status</label>
            <select id="quick-status-select" class="form-select" ${allowedNext.length === 0 ? 'disabled' : ''}>
              ${statusSelectOptions
                .map(
                  (s) =>
                    `<option value="${escapeHtml(s)}" ${s === currentTicket.status ? 'selected' : ''}>${escapeHtml(s)}</option>`
                )
                .join('')}
            </select>
          </div>

          <div class="form-group">
            <label for="quick-priority-select" class="form-label">Priority</label>
            <select id="quick-priority-select" class="form-select">
              ${TICKET_PRIORITIES.map(
                (p) =>
                  `<option value="${escapeHtml(p)}" ${p === currentTicket.priority ? 'selected' : ''}>${escapeHtml(p)}</option>`
              ).join('')}
            </select>
          </div>

          <div class="form-group">
            <label for="quick-category-select" class="form-label">Category</label>
            <select id="quick-category-select" class="form-select">
              ${TICKET_CATEGORIES.map(
                (c) =>
                  `<option value="${escapeHtml(c)}" ${c === currentTicket.category ? 'selected' : ''}>${escapeHtml(c)}</option>`
              ).join('')}
            </select>
          </div>

          <div class="form-group">
            <label for="quick-agent-select" class="form-label">Assigned Agent</label>
            <select id="quick-agent-select" class="form-select">
              <option value="">Unassigned</option>
              ${agentsList
                .map(
                  (a) =>
                    `<option value="${escapeHtml(a.uid)}" ${a.uid === currentTicket.assignedAgentId ? 'selected' : ''}>${escapeHtml(a.name)}</option>`
                )
                .join('')}
            </select>
          </div>

          <button type="button" id="quick-save-btn" class="btn btn-primary btn-block">Save Ticket Changes</button>
        </div>
      </div>`
    : '';

  const addCommentHtml = isAgent
    ? `
      <form id="add-comment-form" style="margin-top:16px; padding-top:16px; border-top:1px solid var(--border); display:flex; flex-direction:column; gap:10px;">
        <div class="form-group">
          <label for="comment-content" class="form-label">Add Customer-Visible Comment</label>
          <textarea id="comment-content" class="form-textarea" rows="3" placeholder="Write an update visible to the customer..." maxlength="2000" required></textarea>
          <span class="form-error" id="comment-error"></span>
        </div>
        <div style="display:flex; justify-content:flex-end;">
          <button type="submit" id="submit-comment-btn" class="btn btn-primary btn-sm">
            <i data-lucide="send" width="14" height="14"></i>
            <span>Post Comment</span>
          </button>
        </div>
      </form>`
    : '';

  root.innerHTML = `
    <div class="page-header">
      <div style="min-width:0; flex:1;">
        <a href="${backUrl}" class="btn btn-ghost btn-sm" style="padding-left:0; margin-bottom:6px;">
          <i data-lucide="arrow-left" width="15" height="15"></i>
          <span>${backLabel}</span>
        </a>
        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:6px;">
          <span class="mono badge badge-category" style="font-weight:600;">${escapeHtml(currentTicket.ticketNumber)}</span>
          ${renderStatusBadge(currentTicket.status)}
          ${renderPriorityBadge(currentTicket.priority)}
          ${renderCategoryBadge(currentTicket.category)}
        </div>
        <h2 class="page-heading">${escapeHtml(currentTicket.title)}</h2>
      </div>
      ${
        isAgent
          ? `<div class="page-actions">
               <button type="button" id="open-edit-modal-btn" class="btn btn-primary btn-sm">
                 <i data-lucide="pencil" width="14" height="14"></i>
                 <span>Edit Ticket</span>
               </button>
             </div>`
          : ''
      }
    </div>

    <!-- Ticket Progress Stepper -->
    <section class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Ticket Progress</h3>
          <p class="card-subtitle">Live resolution stage based on recorded ticket history</p>
        </div>
      </div>
      <div class="card-body">
        ${buildProgressTrackerHtml(currentTicket, historyItems)}
      </div>
    </section>

    <div class="ticket-details-grid">
      <!-- Left Column: Description, Comments, History -->
      <div style="display:flex; flex-direction:column; gap:20px;">
        <section class="card">
          <div class="card-header">
            <h3 class="card-title">Description</h3>
          </div>
          <div class="card-body">
            <div class="ticket-description-box">${escapeHtml(currentTicket.description)}</div>
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Customer-Visible Comments (${commentItems.length})</h3>
              <p class="card-subtitle">Updates shared between support agents and the customer</p>
            </div>
          </div>
          <div class="card-body">
            ${renderCommentsHtml(commentItems)}
            ${addCommentHtml}
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Status History</h3>
              <p class="card-subtitle">Complete audit trail of status transitions</p>
            </div>
          </div>
          <div class="card-body">
            ${renderHistoryHtml(historyItems)}
          </div>
        </section>
      </div>

      <!-- Right Column: Ticket Metadata & Quick Agent Controls -->
      <div style="display:flex; flex-direction:column; gap:20px;">
        ${agentSidebarControlsHtml}

        <section class="card">
          <div class="card-header">
            <h3 class="card-title">Ticket Details</h3>
          </div>
          <div class="card-body">
            <div class="ticket-meta-list">
              <div class="ticket-meta-item">
                <span class="ticket-meta-label">Customer</span>
                <span class="ticket-meta-value">${escapeHtml(currentTicket.customerName)}</span>
                <span class="cell-secondary">${escapeHtml(currentTicket.customerEmail)}</span>
              </div>
              <div class="ticket-meta-item">
                <span class="ticket-meta-label">Assigned Agent</span>
                <span class="ticket-meta-value">${
                  currentTicket.assignedAgentName
                    ? escapeHtml(currentTicket.assignedAgentName)
                    : '<span class="text-muted">Unassigned</span>'
                }</span>
              </div>
              <div class="ticket-meta-item">
                <span class="ticket-meta-label">Status</span>
                <div>${renderStatusBadge(currentTicket.status)}</div>
              </div>
              <div class="ticket-meta-item">
                <span class="ticket-meta-label">Priority</span>
                <div>${renderPriorityBadge(currentTicket.priority)}</div>
              </div>
              <div class="ticket-meta-item">
                <span class="ticket-meta-label">Category</span>
                <div>${renderCategoryBadge(currentTicket.category)}</div>
              </div>
              <div class="ticket-meta-item">
                <span class="ticket-meta-label">Created Date</span>
                <span class="ticket-meta-value">${formatDateTime(currentTicket.createdAt)}</span>
              </div>
              <div class="ticket-meta-item">
                <span class="ticket-meta-label">Last Updated</span>
                <span class="ticket-meta-value">${formatDateTime(currentTicket.updatedAt)}</span>
              </div>
              <div class="ticket-meta-item">
                <span class="ticket-meta-label">Created By</span>
                <span class="ticket-meta-value">${escapeHtml(currentTicket.createdByName || 'Support Agent')}</span>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  `;

  if (isAgent) {
    document.getElementById('open-edit-modal-btn')?.addEventListener('click', openEditTicketModal);

    document.getElementById('quick-save-btn')?.addEventListener('click', async () => {
      const btn = document.getElementById('quick-save-btn');
      const nextStatus = document.getElementById('quick-status-select').value;
      const nextPriority = document.getElementById('quick-priority-select').value;
      const nextCategory = document.getElementById('quick-category-select').value;
      const nextAgent = document.getElementById('quick-agent-select').value || null;

      if (nextStatus === 'Closed' && currentTicket.status !== 'Closed') {
        const confirmed = await showConfirmDialog({
          title: `Close ${currentTicket.ticketNumber}?`,
          message: 'Closing this ticket marks it as completed and prevents further status changes.',
          confirmLabel: 'Close Ticket',
          variant: 'danger'
        });
        if (!confirmed) return;
      }

      setButtonLoading(btn, true, 'Saving...');
      try {
        await api.patch(`/tickets/${encodeURIComponent(ticketId)}`, {
          status: nextStatus,
          priority: nextPriority,
          category: nextCategory,
          assignedAgentId: nextAgent
        });
        showToast('Ticket updated successfully.', 'success');
        await loadTicketWorkspace();
      } catch (err) {
        showToast(err.message, 'error');
        setButtonLoading(btn, false);
      }
    });

    const commentForm = document.getElementById('add-comment-form');
    commentForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('comment-content');
      const errEl = document.getElementById('comment-error');
      const btn = document.getElementById('submit-comment-btn');
      errEl.textContent = '';

      const content = input.value.trim();
      if (!content) {
        errEl.textContent = 'Please enter a comment before posting.';
        return;
      }

      setButtonLoading(btn, true, 'Posting...');
      try {
        await api.post(`/tickets/${encodeURIComponent(ticketId)}/comments`, { content });
        showToast('Comment added.', 'success');
        await loadTicketWorkspace();
      } catch (err) {
        errEl.textContent = err.message;
        setButtonLoading(btn, false);
      }
    });
  }

  refreshIcons();
}

async function loadTicketWorkspace() {
  const root = document.getElementById('ticket-details-root');
  if (!ticketId) {
    root.innerHTML = renderEmptyState({
      icon: 'file-question',
      title: 'No ticket selected',
      description: 'Please select a ticket from the ticket list.',
      actionHtml: `<a href="${currentUser.role === 'agent' ? '/tickets.html' : '/customer-dashboard.html'}" class="btn btn-primary btn-sm">Go to Tickets</a>`
    });
    refreshIcons();
    return;
  }

  try {
    const requests = [
      api.get(`/tickets/${encodeURIComponent(ticketId)}`),
      api.get(`/tickets/${encodeURIComponent(ticketId)}/history`),
      api.get(`/tickets/${encodeURIComponent(ticketId)}/comments`)
    ];
    if (currentUser.role === 'agent') {
      requests.push(api.get('/agents'));
    }

    const results = await Promise.all(requests);
    currentTicket = results[0].data.ticket;
    historyItems = results[1].data.history || [];
    commentItems = results[2].data.comments || [];
    agentsList = currentUser.role === 'agent' ? results[3].data.agents || [] : [];

    document.title = `${currentTicket.ticketNumber} — TicketFlow`;
    renderTicketDetails();
  } catch (err) {
    root.innerHTML = renderErrorState(err.message, 'retry-ticket-detail-btn');
    refreshIcons();
    document.getElementById('retry-ticket-detail-btn')?.addEventListener('click', loadTicketWorkspace);
  }
}

async function init() {
  const session = await requireAuth(['agent', 'customer']);
  if (!session) return;
  currentUser = session.profile;
  ticketId = getQueryParam('id');

  renderAppShell({
    user: currentUser,
    activeNav: 'tickets',
    pageTitle: 'Ticket Details'
  });

  await loadTicketWorkspace();
}

init();
