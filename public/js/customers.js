import { api } from './api.js';
import { mapAuthError, requireAuth, sendPasswordReset } from './auth.js';
import {
  openModal,
  refreshIcons,
  renderAppShell,
  renderEmptyState,
  renderErrorState,
  renderTableSkeleton,
  setButtonLoading,
  showToast
} from './components.js';
import {
  debounce,
  escapeHtml,
  formatDate,
  getInitials,
  isValidEmail,
  renderPriorityBadge,
  renderStatusBadge
} from './utils.js';

let searchQuery = '';

async function openCustomerDetailsModal(customerId) {
  openModal({
    title: 'Customer Details',
    bodyHtml: `
      <div id="customer-detail-modal-body">
        <div class="skeleton" style="height:24px; width:50%; margin-bottom:12px;"></div>
        <div class="skeleton" style="height:80px; width:100%;"></div>
      </div>
    `,
    onMount: async (modal) => {
      const container = modal.querySelector('#customer-detail-modal-body');
      try {
        const [detailRes, ticketsRes] = await Promise.all([
          api.get(`/customers/${encodeURIComponent(customerId)}`),
          api.get(`/customers/${encodeURIComponent(customerId)}/tickets`)
        ]);

        const customer = detailRes.data.customer;
        const tickets = ticketsRes.data.tickets || [];

        const ticketsListHtml =
          tickets.length === 0
            ? renderEmptyState({
                icon: 'ticket',
                title: 'No tickets yet',
                description: 'This customer has no support tickets on record.'
              })
            : `
              <div class="compact-list" style="border:1px solid var(--border); border-radius:var(--radius-md); overflow:hidden;">
                ${tickets
                  .map(
                    (t) => `
                    <a href="/ticket-details.html?id=${encodeURIComponent(t.id)}" class="compact-list-item">
                      <div style="min-width:0;">
                        <div class="cell-primary" style="display:flex; align-items:center; gap:8px;">
                          <span class="mono text-small">${escapeHtml(t.ticketNumber)}</span>
                          <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(t.title)}</span>
                        </div>
                        <div class="cell-secondary">${formatDate(t.createdAt)} • ${escapeHtml(t.category)}</div>
                      </div>
                      <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
                        ${renderPriorityBadge(t.priority)}
                        ${renderStatusBadge(t.status)}
                      </div>
                    </a>`
                  )
                  .join('')}
              </div>
            `;

        container.innerHTML = `
          <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:18px;">
            <div style="display:flex; align-items:center; gap:12px;">
              <div class="avatar avatar-blue">${escapeHtml(getInitials(customer.name))}</div>
              <div>
                <div style="font-weight:600; font-size:1rem;">${escapeHtml(customer.name)}</div>
                <div class="cell-secondary">${escapeHtml(customer.email)}</div>
              </div>
            </div>
            <a href="/create-ticket.html?customerId=${encodeURIComponent(customer.uid)}" class="btn btn-primary btn-sm">
              <i data-lucide="plus" width="14" height="14"></i>
              <span>Create Ticket</span>
            </a>
          </div>

          <div class="modal-stats-grid-3">
            <div class="stat-card" style="padding:12px;">
              <span class="stat-label">Total</span>
              <span class="stat-value" style="font-size:1.25rem;">${customer.totalTickets}</span>
            </div>
            <div class="stat-card" style="padding:12px;">
              <span class="stat-label">Active</span>
              <span class="stat-value" style="font-size:1.25rem;">${customer.activeTickets}</span>
            </div>
            <div class="stat-card" style="padding:12px;">
              <span class="stat-label">Resolved / Closed</span>
              <span class="stat-value" style="font-size:1.25rem;">${customer.resolvedTickets + customer.closedTickets}</span>
            </div>
          </div>

          <div style="font-size:0.8125rem; font-weight:600; color:var(--text-secondary); text-transform:uppercase; letter-spacing:0.04em; margin-bottom:8px;">
            Related Tickets (${tickets.length})
          </div>
          ${ticketsListHtml}
        `;
        refreshIcons();
      } catch (err) {
        container.innerHTML = renderErrorState(err.message);
        refreshIcons();
      }
    }
  });
}

function openAddCustomerModal() {
  openModal({
    title: 'Add New Customer',
    size: 'sm',
    bodyHtml: `
      <form id="add-customer-form" style="display:flex; flex-direction:column; gap:14px;" novalidate>
        <p class="text-small text-muted">
          Creates a Firebase Authentication account with the customer role and sends a password setup link to the customer's email address.
        </p>
        <div class="form-group">
          <label for="cust-name-input" class="form-label">Customer Name <span class="required">*</span></label>
          <input type="text" id="cust-name-input" class="form-control" placeholder="e.g., Ananya Sharma" maxlength="80" required />
          <span class="form-error" id="err-cust-name"></span>
        </div>
        <div class="form-group">
          <label for="cust-email-input" class="form-label">Email Address <span class="required">*</span></label>
          <input type="email" id="cust-email-input" class="form-control" placeholder="ananya@company.com" required />
          <span class="form-error" id="err-cust-email"></span>
        </div>
        <span class="form-error" id="err-cust-general"></span>
        <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:4px;">
          <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
          <button type="submit" id="save-customer-btn" class="btn btn-primary">Create Customer</button>
        </div>
      </form>
    `,
    onMount: (modal, close) => {
      const form = modal.querySelector('#add-customer-form');
      const nameInput = modal.querySelector('#cust-name-input');
      const emailInput = modal.querySelector('#cust-email-input');
      const nameErr = modal.querySelector('#err-cust-name');
      const emailErr = modal.querySelector('#err-cust-email');
      const genErr = modal.querySelector('#err-cust-general');
      const submitBtn = modal.querySelector('#save-customer-btn');

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        nameErr.textContent = '';
        emailErr.textContent = '';
        genErr.textContent = '';

        const name = nameInput.value.trim();
        const email = emailInput.value.trim().toLowerCase();

        if (name.length < 2) {
          nameErr.textContent = 'Name must be at least 2 characters.';
          return;
        }
        if (!isValidEmail(email)) {
          emailErr.textContent = 'Please enter a valid email address.';
          return;
        }

        setButtonLoading(submitBtn, true, 'Creating...');
        try {
          const res = await api.post('/customers', { name, email });
          const created = res.data.customer;

          let emailSent = true;
          try {
            await sendPasswordReset(created.email);
          } catch (mailErr) {
            emailSent = false;
            console.warn('Password setup email warning:', mapAuthError(mailErr));
          }

          close();
          showToast(
            emailSent
              ? `Customer "${created.name}" created and password setup email sent.`
              : `Customer "${created.name}" created. Password setup email could not be sent automatically.`,
            'success'
          );
          await loadCustomers();
        } catch (err) {
          genErr.textContent = err.message;
          setButtonLoading(submitBtn, false);
        }
      });
    }
  });
}

function renderCustomers(customers) {
  const container = document.getElementById('customers-table-container');
  const countLabel = document.getElementById('customers-count-label');
  countLabel.textContent = `${customers.length} ${customers.length === 1 ? 'customer' : 'customers'}`;

  if (!customers || customers.length === 0) {
    container.innerHTML = renderEmptyState({
      icon: 'users',
      title: searchQuery ? 'No matching customers' : 'No customers registered yet',
      description: searchQuery
        ? 'Try a different customer name or email search.'
        : 'Add your first customer account to start associating support tickets.',
      actionHtml: searchQuery
        ? '<button type="button" id="clear-cust-search-btn" class="btn btn-secondary btn-sm">Clear Search</button>'
        : '<button type="button" id="empty-add-cust-btn" class="btn btn-primary btn-sm">Add Customer</button>'
    });
    document.getElementById('clear-cust-search-btn')?.addEventListener('click', () => {
      searchQuery = '';
      document.getElementById('customer-search-input').value = '';
      loadCustomers();
    });
    document.getElementById('empty-add-cust-btn')?.addEventListener('click', openAddCustomerModal);
    refreshIcons();
    return;
  }

  const rowsHtml = customers
    .map(
      (c) => `
      <tr class="clickable-row" data-customer-id="${escapeHtml(c.uid)}">
        <td>
          <div style="display:flex; align-items:center; gap:10px;">
            <span class="avatar avatar-sm avatar-blue">${escapeHtml(getInitials(c.name))}</span>
            <span class="cell-primary">${escapeHtml(c.name)}</span>
          </div>
        </td>
        <td class="text-muted">${escapeHtml(c.email)}</td>
        <td><strong>${c.totalTickets}</strong></td>
        <td>
          <span class="badge ${c.activeTickets > 0 ? 'badge-status-open' : 'badge-status-closed'}">
            ${c.activeTickets} active
          </span>
        </td>
        <td class="text-muted text-small">${formatDate(c.createdAt)}</td>
        <td style="text-align:right;" data-no-row-click>
          <button type="button" class="btn btn-secondary btn-sm" data-view-cust="${escapeHtml(c.uid)}">
            View Tickets
          </button>
        </td>
      </tr>`
    )
    .join('');

  const mobileCardsHtml = customers
    .map(
      (c) => `
      <div class="mobile-ticket-card" data-customer-id="${escapeHtml(c.uid)}">
        <div class="mobile-ticket-card-top">
          <div style="display:flex; align-items:center; gap:10px;">
            <span class="avatar avatar-sm avatar-blue">${escapeHtml(getInitials(c.name))}</span>
            <div>
              <div class="cell-primary">${escapeHtml(c.name)}</div>
              <div class="cell-secondary">${escapeHtml(c.email)}</div>
            </div>
          </div>
          <span class="badge ${c.activeTickets > 0 ? 'badge-status-open' : 'badge-status-closed'}">
            ${c.activeTickets} active
          </span>
        </div>
        <div class="mobile-ticket-card-meta">
          <span>${c.totalTickets} total tickets</span>
          <span>•</span>
          <span>Joined ${formatDate(c.createdAt)}</span>
        </div>
        <div class="mobile-ticket-card-actions" data-no-row-click>
          <button type="button" class="btn btn-secondary btn-sm" data-view-cust="${escapeHtml(c.uid)}">View Tickets</button>
        </div>
      </div>`
    )
    .join('');

  container.innerHTML = `
    <div class="table-wrap desktop-table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Customer Name</th>
            <th>Email Address</th>
            <th>Total Tickets</th>
            <th>Active Tickets</th>
            <th>Created Date</th>
            <th style="text-align:right;">Actions</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
    <div class="mobile-card-list">${mobileCardsHtml}</div>
  `;

  container.querySelectorAll('[data-customer-id]').forEach((row) => {
    row.addEventListener('click', (e) => {
      if (e.target.closest('[data-no-row-click]')) return;
      openCustomerDetailsModal(row.getAttribute('data-customer-id'));
    });
  });

  container.querySelectorAll('[data-view-cust]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openCustomerDetailsModal(btn.getAttribute('data-view-cust'));
    });
  });

  refreshIcons();
}

async function loadCustomers() {
  const container = document.getElementById('customers-table-container');
  container.innerHTML = renderTableSkeleton(5, 6);

  try {
    const res = await api.get('/customers', { search: searchQuery });
    renderCustomers(res.data.customers || []);
  } catch (err) {
    container.innerHTML = renderErrorState(err.message, 'retry-customers-btn');
    refreshIcons();
    document.getElementById('retry-customers-btn')?.addEventListener('click', loadCustomers);
  }
}

async function init() {
  const session = await requireAuth(['agent']);
  if (!session) return;

  renderAppShell({
    user: session.profile,
    activeNav: 'customers',
    pageTitle: 'Customers'
  });

  document.getElementById('customer-search-input').addEventListener(
    'input',
    debounce((e) => {
      searchQuery = e.target.value.trim();
      loadCustomers();
    }, 280)
  );

  document.getElementById('add-customer-btn').addEventListener('click', openAddCustomerModal);
  document.getElementById('refresh-customers-btn').addEventListener('click', loadCustomers);

  await loadCustomers();
}

init();
