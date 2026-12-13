import { api } from './api.js';
import { mapAuthError, requireAuth, sendPasswordReset } from './auth.js';
import {
  openModal,
  refreshIcons,
  renderAppShell,
  setButtonLoading,
  showConfirmDialog,
  showToast
} from './components.js';
import { escapeHtml, formatDate, getQueryParam, isValidEmail } from './utils.js';

let customersList = [];
let isDirty = false;
let isSubmitting = false;
let allowNavigation = false;

function markDirty() {
  isDirty = true;
}

function selectCustomer(customer) {
  document.getElementById('selected-customer-id').value = customer.uid;
  document.getElementById('customer-search-input').value = `${customer.name} (${customer.email})`;
  document.getElementById('customer-name-display').value = customer.name;
  document.getElementById('customer-email-display').value = customer.email;
  document.getElementById('err-customer').textContent = '';
  document.getElementById('customer-search-input').classList.remove('is-invalid');
  document.getElementById('customer-dropdown-list').classList.add('hidden');
  markDirty();
}

function renderCustomerOptions(filterText = '') {
  const listEl = document.getElementById('customer-dropdown-list');
  const q = filterText.trim().toLowerCase();
  const filtered = q
    ? customersList.filter(
        (c) => c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q)
      )
    : customersList;

  if (filtered.length === 0) {
    listEl.innerHTML = `<div style="padding:10px; font-size:0.8125rem; color:var(--text-secondary);">No matching customers found. Click "Add New" to create one.</div>`;
    return;
  }

  listEl.innerHTML = filtered
    .slice(0, 30)
    .map(
      (c) => `
      <button type="button" class="combobox-option" data-customer-uid="${escapeHtml(c.uid)}">
        <span class="cell-primary text-small">${escapeHtml(c.name)}</span>
        <span class="cell-secondary">${escapeHtml(c.email)}</span>
      </button>`
    )
    .join('');

  listEl.querySelectorAll('[data-customer-uid]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const uid = btn.getAttribute('data-customer-uid');
      const found = customersList.find((c) => c.uid === uid);
      if (found) selectCustomer(found);
    });
  });
}

function openAddCustomerModal() {
  openModal({
    title: 'Add New Customer',
    size: 'sm',
    bodyHtml: `
      <form id="inline-new-customer-form" style="display:flex; flex-direction:column; gap:14px;" novalidate>
        <p class="text-small text-muted">
          Creates a Firebase customer account and sends a password setup email so the customer can sign in securely.
        </p>
        <div class="form-group">
          <label for="new-cust-name" class="form-label">Customer Name <span class="required">*</span></label>
          <input type="text" id="new-cust-name" class="form-control" placeholder="e.g., Priya Nair" required />
          <span class="form-error" id="err-new-cust-name"></span>
        </div>
        <div class="form-group">
          <label for="new-cust-email" class="form-label">Email Address <span class="required">*</span></label>
          <input type="email" id="new-cust-email" class="form-control" placeholder="priya@example.com" required />
          <span class="form-error" id="err-new-cust-email"></span>
        </div>
        <span class="form-error" id="err-new-cust-general"></span>
        <div style="display:flex; justify-content:flex-end; gap:10px;">
          <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
          <button type="submit" id="create-cust-submit" class="btn btn-primary">Create Customer</button>
        </div>
      </form>
    `,
    onMount: (modal, close) => {
      const form = modal.querySelector('#inline-new-customer-form');
      const nameInput = modal.querySelector('#new-cust-name');
      const emailInput = modal.querySelector('#new-cust-email');
      const nameErr = modal.querySelector('#err-new-cust-name');
      const emailErr = modal.querySelector('#err-new-cust-email');
      const genErr = modal.querySelector('#err-new-cust-general');
      const submitBtn = modal.querySelector('#create-cust-submit');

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
          const createdCustomer = res.data.customer;

          let emailSent = true;
          try {
            await sendPasswordReset(createdCustomer.email);
          } catch (mailErr) {
            emailSent = false;
            console.warn('Password setup email warning:', mapAuthError(mailErr));
          }

          customersList.unshift(createdCustomer);
          selectCustomer(createdCustomer);
          close();
          showToast(
            emailSent
              ? `Customer "${createdCustomer.name}" created and password setup email sent.`
              : `Customer "${createdCustomer.name}" created. You can send a password reset email from the login page.`,
            'success'
          );
        } catch (err) {
          genErr.textContent = err.message;
          setButtonLoading(submitBtn, false);
        }
      });
    }
  });
}

async function loadDropdownData() {
  try {
    const [agentsRes, customersRes] = await Promise.all([
      api.get('/agents'),
      api.get('/customers')
    ]);

    const agentSelect = document.getElementById('ticket-agent');
    for (const agent of agentsRes.data.agents || []) {
      const opt = document.createElement('option');
      opt.value = agent.uid;
      opt.textContent = `${agent.name} (${agent.email})`;
      agentSelect.appendChild(opt);
    }

    customersList = customersRes.data.customers || [];
    renderCustomerOptions();

    const preselectedCustomerId = getQueryParam('customerId');
    if (preselectedCustomerId) {
      const match = customersList.find((c) => c.uid === preselectedCustomerId);
      if (match) {
        selectCustomer(match);
        isDirty = false;
      }
    }
  } catch (err) {
    showToast(err.message || 'Failed to load agents or customers.', 'error');
  }
}

function clearValidationErrors() {
  ['err-title', 'err-description', 'err-category', 'err-priority', 'err-customer'].forEach((id) => {
    document.getElementById(id).textContent = '';
  });
  ['ticket-title', 'ticket-description', 'ticket-category', 'ticket-priority', 'customer-search-input'].forEach(
    (id) => {
      document.getElementById(id).classList.remove('is-invalid');
    }
  );
  document.getElementById('form-submit-alert').classList.add('hidden');
}

async function init() {
  const session = await requireAuth(['agent']);
  if (!session) return;

  renderAppShell({
    user: session.profile,
    activeNav: 'tickets',
    pageTitle: 'Create Ticket'
  });

  document.getElementById('meta-created-by').textContent = session.profile.name;
  document.getElementById('meta-created-date').textContent = formatDate(new Date().toISOString());

  await loadDropdownData();

  const form = document.getElementById('create-ticket-form');
  const submitBtn = document.getElementById('submit-ticket-btn');
  const customerSearch = document.getElementById('customer-search-input');
  const customerListEl = document.getElementById('customer-dropdown-list');

  form.querySelectorAll('input, select, textarea').forEach((el) => {
    el.addEventListener('input', markDirty);
    el.addEventListener('change', markDirty);
  });

  customerSearch.addEventListener('focus', () => {
    renderCustomerOptions(customerSearch.value);
    customerListEl.classList.remove('hidden');
  });

  customerSearch.addEventListener('input', () => {
    document.getElementById('selected-customer-id').value = '';
    document.getElementById('customer-name-display').value = '';
    document.getElementById('customer-email-display').value = '';
    renderCustomerOptions(customerSearch.value);
    customerListEl.classList.remove('hidden');
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#customer-combobox')) {
      customerListEl.classList.add('hidden');
    }
  });

  document.getElementById('open-new-customer-btn').addEventListener('click', openAddCustomerModal);

  const handleLeave = async (targetUrl) => {
    if (!isDirty) {
      allowNavigation = true;
      window.location.href = targetUrl;
      return;
    }
    const ok = await showConfirmDialog({
      title: 'Discard unsaved ticket?',
      message: 'You have unsaved ticket details. Are you sure you want to leave this page?',
      confirmLabel: 'Discard Changes',
      cancelLabel: 'Keep Editing',
      variant: 'danger'
    });
    if (ok) {
      allowNavigation = true;
      window.location.href = targetUrl;
    }
  };

  document.getElementById('cancel-ticket-btn').addEventListener('click', () => handleLeave('/tickets.html'));
  document.getElementById('back-btn').addEventListener('click', (e) => {
    e.preventDefault();
    handleLeave('/tickets.html');
  });

  window.addEventListener('beforeunload', (e) => {
    if (isDirty && !allowNavigation) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    clearValidationErrors();

    const title = document.getElementById('ticket-title').value.trim();
    const description = document.getElementById('ticket-description').value.trim();
    const category = document.getElementById('ticket-category').value;
    const priority = document.getElementById('ticket-priority').value;
    const assignedAgentId = document.getElementById('ticket-agent').value || null;
    const status = document.getElementById('ticket-status').value;
    const customerId = document.getElementById('selected-customer-id').value;

    let invalid = false;
    if (title.length < 3 || title.length > 150) {
      document.getElementById('err-title').textContent = 'Title must be between 3 and 150 characters.';
      document.getElementById('ticket-title').classList.add('is-invalid');
      invalid = true;
    }
    if (description.length < 5 || description.length > 5000) {
      document.getElementById('err-description').textContent = 'Description must be between 5 and 5000 characters.';
      document.getElementById('ticket-description').classList.add('is-invalid');
      invalid = true;
    }
    if (!category) {
      document.getElementById('err-category').textContent = 'Please select a category.';
      document.getElementById('ticket-category').classList.add('is-invalid');
      invalid = true;
    }
    if (!priority) {
      document.getElementById('err-priority').textContent = 'Please select a priority.';
      document.getElementById('ticket-priority').classList.add('is-invalid');
      invalid = true;
    }
    if (!customerId) {
      document.getElementById('err-customer').textContent = 'Please select an existing customer or create a new one.';
      customerSearch.classList.add('is-invalid');
      invalid = true;
    }

    if (invalid) return;

    isSubmitting = true;
    setButtonLoading(submitBtn, true, 'Creating Ticket...');

    try {
      const res = await api.post('/tickets', {
        title,
        description,
        category,
        priority,
        assignedAgentId,
        status,
        customerId
      });

      allowNavigation = true;
      isDirty = false;
      showToast(`${res.data.ticket.ticketNumber} created successfully.`, 'success');
      window.location.href = `/ticket-details.html?id=${encodeURIComponent(res.data.ticket.id)}`;
    } catch (err) {
      const alertEl = document.getElementById('form-submit-alert');
      alertEl.textContent = err.message;
      alertEl.classList.remove('hidden');
      setButtonLoading(submitBtn, false);
      isSubmitting = false;
    }
  });

  refreshIcons();
}

init();
