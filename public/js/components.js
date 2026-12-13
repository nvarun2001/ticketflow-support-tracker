import { logoutUser } from './auth.js';
import { escapeHtml, getInitials } from './utils.js';

export function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

function getToastContainer() {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'toast-container';
    container.setAttribute('aria-live', 'polite');
    document.body.appendChild(container);
  }
  return container;
}

export function showToast(message, type = 'info', title = '') {
  const container = getToastContainer();
  const icons = {
    success: 'check-circle-2',
    error: 'alert-circle',
    warning: 'alert-triangle',
    info: 'info'
  };
  const defaultTitles = {
    success: 'Success',
    error: 'Error',
    warning: 'Attention',
    info: 'Notice'
  };

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.setAttribute('role', 'status');
  toast.innerHTML = `
    <span class="toast-icon"><i data-lucide="${icons[type] || 'info'}" width="18" height="18"></i></span>
    <div class="toast-content">
      <div class="toast-title">${escapeHtml(title || defaultTitles[type] || 'Notice')}</div>
      <div class="toast-message">${escapeHtml(message)}</div>
    </div>
    <button type="button" class="toast-close" aria-label="Dismiss notification">
      <i data-lucide="x" width="15" height="15"></i>
    </button>
  `;

  const removeToast = () => {
    toast.classList.add('toast-leaving');
    setTimeout(() => toast.remove(), 180);
  };

  toast.querySelector('.toast-close').addEventListener('click', removeToast);
  container.appendChild(toast);
  refreshIcons();

  setTimeout(removeToast, 4500);
}

let activeModalCleanup = null;

export function closeModal() {
  const existing = document.getElementById('tf-active-modal');
  if (existing) {
    existing.remove();
  }
  if (activeModalCleanup) {
    activeModalCleanup();
    activeModalCleanup = null;
  }
}

export function openModal({ title, bodyHtml, footerHtml = '', size = 'md', onMount = null }) {
  closeModal();

  const backdrop = document.createElement('div');
  backdrop.id = 'tf-active-modal';
  backdrop.className = 'modal-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');

  backdrop.innerHTML = `
    <div class="modal-dialog ${size === 'sm' ? 'modal-dialog-sm' : ''}">
      <div class="modal-header">
        <h3 class="modal-title">${escapeHtml(title)}</h3>
        <button type="button" class="btn-icon" data-modal-close aria-label="Close modal">
          <i data-lucide="x" width="16" height="16"></i>
        </button>
      </div>
      <div class="modal-body">${bodyHtml}</div>
      ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
    </div>
  `;

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      closeModal();
    }
  };

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop || e.target.closest('[data-modal-close]')) {
      closeModal();
    }
  });

  document.addEventListener('keydown', onKeyDown);
  activeModalCleanup = () => document.removeEventListener('keydown', onKeyDown);

  document.body.appendChild(backdrop);
  refreshIcons();

  if (typeof onMount === 'function') {
    onMount(backdrop, closeModal);
  }

  return backdrop;
}

export function showConfirmDialog({
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'primary'
}) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      closeModal();
      resolve(val);
    };

    const btnClass = variant === 'danger' ? 'btn-danger' : 'btn-primary';
    openModal({
      title,
      size: 'sm',
      bodyHtml: `<p style="color: var(--text-secondary); font-size: 0.9375rem; line-height: 1.6;">${escapeHtml(message)}</p>`,
      footerHtml: `
        <button type="button" class="btn btn-secondary" data-confirm-cancel>${escapeHtml(cancelLabel)}</button>
        <button type="button" class="btn ${btnClass}" data-confirm-ok>${escapeHtml(confirmLabel)}</button>
      `,
      onMount: (modal) => {
        modal.querySelector('[data-confirm-cancel]').addEventListener('click', () => finish(false));
        modal.querySelector('[data-confirm-ok]').addEventListener('click', () => finish(true));
        modal.querySelector('[data-modal-close]').addEventListener('click', () => finish(false));
        modal.addEventListener('click', (e) => {
          if (e.target === modal) finish(false);
        });
      }
    });
  });
}

export function renderEmptyState({
  icon = 'inbox',
  title = 'No items found',
  description = '',
  actionHtml = ''
}) {
  return `
    <div class="empty-state">
      <div class="empty-state-icon">
        <i data-lucide="${escapeHtml(icon)}" width="22" height="22"></i>
      </div>
      <div class="empty-state-title">${escapeHtml(title)}</div>
      ${description ? `<p class="empty-state-desc">${escapeHtml(description)}</p>` : ''}
      ${actionHtml ? `<div style="margin-top: 8px;">${actionHtml}</div>` : ''}
    </div>
  `;
}

export function renderErrorState(message, retryId = 'retry-btn') {
  return `
    <div class="empty-state">
      <div class="empty-state-icon" style="background: var(--error-bg); color: var(--error);">
        <i data-lucide="alert-triangle" width="22" height="22"></i>
      </div>
      <div class="empty-state-title">Unable to load data</div>
      <p class="empty-state-desc">${escapeHtml(message || 'An unexpected error occurred.')}</p>
      <button type="button" id="${escapeHtml(retryId)}" class="btn btn-secondary btn-sm" style="margin-top: 8px;">
        <i data-lucide="refresh-cw" width="14" height="14"></i>
        <span>Try Again</span>
      </button>
    </div>
  `;
}

export function renderTableSkeleton(rows = 5, cols = 6) {
  const rowHtml = Array.from({ length: rows })
    .map(
      () => `
      <tr>
        ${Array.from({ length: cols })
          .map(() => `<td><div class="skeleton" style="height: 16px; width: 85%;"></div></td>`)
          .join('')}
      </tr>`
    )
    .join('');

  return `<table class="data-table"><tbody>${rowHtml}</tbody></table>`;
}

export function renderPagination(container, pagination, onPageChange, onLimitChange) {
  if (!container) return;
  const { page, limit, total, totalPages, hasNext, hasPrev } = pagination;
  const start = total === 0 ? 0 : (page - 1) * limit + 1;
  const end = Math.min(page * limit, total);

  container.innerHTML = `
    <div class="pagination-info">
      Showing <strong>${start}–${end}</strong> of <strong>${total}</strong> matching ${total === 1 ? 'ticket' : 'tickets'}
    </div>
    <div class="pagination-controls">
      <label class="text-small text-muted" style="display: inline-flex; align-items: center; gap: 6px;">
        Rows:
        <select class="pagination-select" data-page-limit aria-label="Tickets per page">
          <option value="10" ${limit === 10 ? 'selected' : ''}>10</option>
          <option value="20" ${limit === 20 ? 'selected' : ''}>20</option>
          <option value="50" ${limit === 50 ? 'selected' : ''}>50</option>
        </select>
      </label>
      <span class="text-small text-muted">Page ${page} of ${totalPages}</span>
      <div style="display: inline-flex; gap: 6px;">
        <button type="button" class="btn btn-secondary btn-sm" data-page-prev ${!hasPrev ? 'disabled' : ''}>
          <i data-lucide="chevron-left" width="14" height="14"></i>
          <span>Previous</span>
        </button>
        <button type="button" class="btn btn-secondary btn-sm" data-page-next ${!hasNext ? 'disabled' : ''}>
          <span>Next</span>
          <i data-lucide="chevron-right" width="14" height="14"></i>
        </button>
      </div>
    </div>
  `;

  container.querySelector('[data-page-prev]')?.addEventListener('click', () => {
    if (hasPrev) onPageChange(page - 1);
  });
  container.querySelector('[data-page-next]')?.addEventListener('click', () => {
    if (hasNext) onPageChange(page + 1);
  });
  container.querySelector('[data-page-limit]')?.addEventListener('change', (e) => {
    onLimitChange(Number.parseInt(e.target.value, 10));
  });

  refreshIcons();
}

function getNavItemsForRole(role) {
  if (role === 'agent') {
    return [
      { id: 'dashboard', label: 'Dashboard', href: '/agent-dashboard.html', icon: 'layout-dashboard' },
      { id: 'tickets', label: 'All Tickets', href: '/tickets.html', icon: 'ticket' },
      { id: 'assigned', label: 'My Assigned Tickets', href: '/tickets.html?assigned=me', icon: 'user-check' },
      { id: 'customers', label: 'Customers', href: '/customers.html', icon: 'users' },
      { id: 'analytics', label: 'Analytics', href: '/analytics.html', icon: 'bar-chart-3' },
      { id: 'profile', label: 'Profile', href: '/profile.html', icon: 'user-cog' }
    ];
  }
  return [
    { id: 'dashboard', label: 'Dashboard', href: '/customer-dashboard.html', icon: 'layout-dashboard' },
    { id: 'tickets', label: 'My Tickets', href: '/customer-dashboard.html#tickets-section', icon: 'ticket' },
    { id: 'profile', label: 'Profile', href: '/profile.html', icon: 'user-cog' }
  ];
}

export function renderAppShell({
  user,
  activeNav = 'dashboard',
  pageTitle = 'Dashboard',
  initialSearch = ''
}) {
  const shell = document.getElementById('app-shell');
  if (!shell) return;

  const navItems = getNavItemsForRole(user.role);
  const initials = getInitials(user.name);
  const roleLabel = user.role === 'agent' ? 'Support Agent' : 'Customer';
  const createBtnHtml =
    user.role === 'agent'
      ? `<a href="/create-ticket.html" class="btn btn-primary btn-sm topbar-create-btn">
           <i data-lucide="plus" width="15" height="15"></i>
           <span>Create Ticket</span>
         </a>`
      : '';

  const searchActionTarget =
    user.role === 'agent' ? '/tickets.html' : '/customer-dashboard.html';

  const navHtml = navItems
    .map(
      (item) => `
      <a href="${item.href}" class="nav-item ${activeNav === item.id ? 'active' : ''}" data-nav-id="${item.id}">
        <i data-lucide="${item.icon}"></i>
        <span class="nav-label">${escapeHtml(item.label)}</span>
      </a>`
    )
    .join('');

  const pageMain = document.getElementById('page-main');
  const existingMainNodes = pageMain ? Array.from(pageMain.childNodes) : [];

  shell.innerHTML = `
    <div class="sidebar-backdrop" id="sidebar-backdrop"></div>
    <aside class="sidebar" aria-label="Main Navigation">
      <div class="sidebar-header">
        <img src="/assets/logo.svg" alt="TicketFlow Logo" class="sidebar-logo" />
        <div class="sidebar-brand">
          <span class="sidebar-brand-title">TicketFlow</span>
          <span class="sidebar-brand-sub">Support Management</span>
        </div>
      </div>

      <nav class="sidebar-nav">
        ${navHtml}
        <div class="nav-divider"></div>
        <button type="button" class="nav-item" id="sidebar-logout-btn">
          <i data-lucide="log-out"></i>
          <span class="nav-label">Logout</span>
        </button>
      </nav>

      <div class="sidebar-footer">
        <div class="avatar">${escapeHtml(initials)}</div>
        <div class="sidebar-user-meta">
          <div class="sidebar-user-name" id="shell-sidebar-name">${escapeHtml(user.name)}</div>
          <div class="sidebar-user-role">${escapeHtml(roleLabel)}</div>
        </div>
      </div>
    </aside>

    <div class="main-area">
      <header class="topbar">
        <div class="topbar-left">
          <button type="button" class="btn-icon" id="sidebar-toggle-btn" aria-label="Toggle navigation menu">
            <i data-lucide="panel-left" width="18" height="18"></i>
          </button>
          <h1 class="topbar-title">${escapeHtml(pageTitle)}</h1>
        </div>

        <div class="topbar-right">
          <form class="global-search-form" id="global-search-form" action="${searchActionTarget}">
            <i data-lucide="search"></i>
            <input
              type="search"
              id="global-search-input"
              class="global-search-input"
              placeholder="Search tickets by ID or title..."
              value="${escapeHtml(initialSearch)}"
              aria-label="Global ticket search"
            />
          </form>

          ${createBtnHtml}

          <div class="dropdown" id="profile-dropdown">
            <button type="button" class="dropdown-trigger" id="profile-dropdown-btn" aria-expanded="false" aria-haspopup="true">
              <span class="avatar avatar-sm">${escapeHtml(initials)}</span>
              <span class="dropdown-user-name text-small" style="font-weight: 500;">${escapeHtml(user.name)}</span>
              <i data-lucide="chevron-down" width="14" height="14" style="color: var(--text-secondary);"></i>
            </button>

            <div class="dropdown-menu hidden" id="profile-dropdown-menu" role="menu">
              <div class="dropdown-header">
                <div class="cell-primary text-small">${escapeHtml(user.name)}</div>
                <div class="cell-secondary">${escapeHtml(user.email)}</div>
              </div>
              <a href="/profile.html" class="dropdown-item" role="menuitem">
                <i data-lucide="user-cog"></i>
                <span>My Profile</span>
              </a>
              <button type="button" class="dropdown-item danger" id="topbar-logout-btn" role="menuitem">
                <i data-lucide="log-out"></i>
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      <main class="page-content page-animate" id="page-main"></main>
    </div>
  `;

  const mountedMain = document.getElementById('page-main');
  for (const node of existingMainNodes) {
    mountedMain.appendChild(node);
  }

  // Sidebar collapse & mobile drawer toggle
  const toggleBtn = document.getElementById('sidebar-toggle-btn');
  const backdrop = document.getElementById('sidebar-backdrop');
  toggleBtn?.addEventListener('click', () => {
    if (window.innerWidth <= 1024) {
      shell.classList.toggle('mobile-sidebar-open');
    } else {
      shell.classList.toggle('sidebar-collapsed');
    }
  });
  backdrop?.addEventListener('click', () => {
    shell.classList.remove('mobile-sidebar-open');
  });

  // Global search submission
  const globalSearchForm = document.getElementById('global-search-form');
  globalSearchForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = document.getElementById('global-search-input').value.trim();
    const target = user.role === 'agent' ? '/tickets.html' : '/customer-dashboard.html';
    const url = q ? `${target}?search=${encodeURIComponent(q)}` : target;
    window.location.href = url;
  });

  // Profile dropdown toggle
  const dropdownBtn = document.getElementById('profile-dropdown-btn');
  const dropdownMenu = document.getElementById('profile-dropdown-menu');
  dropdownBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const isHidden = dropdownMenu.classList.toggle('hidden');
    dropdownBtn.setAttribute('aria-expanded', String(!isHidden));
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#profile-dropdown') && !dropdownMenu.classList.contains('hidden')) {
      dropdownMenu.classList.add('hidden');
      dropdownBtn?.setAttribute('aria-expanded', 'false');
    }
  });

  // Logout actions
  const handleLogout = async () => {
    const confirmed = await showConfirmDialog({
      title: 'Sign out of TicketFlow?',
      message: 'You will need to sign in again to access your support workspace.',
      confirmLabel: 'Sign Out',
      cancelLabel: 'Stay Signed In'
    });
    if (confirmed) {
      await logoutUser(true);
    }
  };
  document.getElementById('sidebar-logout-btn')?.addEventListener('click', handleLogout);
  document.getElementById('topbar-logout-btn')?.addEventListener('click', handleLogout);

  refreshIcons();
}

export function setButtonLoading(btn, loading, loadingText = 'Processing...') {
  if (!btn) return;
  if (loading) {
    btn.dataset.originalHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner" aria-hidden="true"></span><span>${escapeHtml(loadingText)}</span>`;
  } else {
    btn.disabled = false;
    if (btn.dataset.originalHtml) {
      btn.innerHTML = btn.dataset.originalHtml;
      delete btn.dataset.originalHtml;
      refreshIcons();
    }
  }
}
