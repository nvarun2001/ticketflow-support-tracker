import { api } from './api.js';
import { requireAuth } from './auth.js';
import {
  refreshIcons,
  renderAppShell,
  renderEmptyState,
  renderErrorState,
  renderTableSkeleton
} from './components.js';
import {
  escapeHtml,
  formatDate,
  formatRelativeTime,
  getTimeGreeting,
  renderCategoryBadge,
  renderPriorityBadge,
  renderStatusBadge
} from './utils.js';

let statusChart = null;
let categoryChart = null;

function renderStatsCards(stats) {
  const cards = [
    {
      label: 'Total Tickets',
      value: stats.total,
      icon: 'layers',
      tone: 'slate',
      href: '/tickets.html'
    },
    {
      label: 'Open Tickets',
      value: stats.open,
      icon: 'circle-dot',
      tone: 'blue',
      href: '/tickets.html?status=Open'
    },
    {
      label: 'In Progress',
      value: stats.inProgress,
      icon: 'loader',
      tone: 'amber',
      href: '/tickets.html?status=In%20Progress'
    },
    {
      label: 'Awaiting Customer',
      value: stats.awaitingCustomer,
      icon: 'clock',
      tone: 'violet',
      href: '/tickets.html?status=Awaiting%20Customer'
    },
    {
      label: 'Resolved',
      value: stats.resolved,
      icon: 'check-circle-2',
      tone: 'green',
      href: '/tickets.html?status=Resolved'
    },
    {
      label: 'Closed',
      value: stats.closed,
      icon: 'archive',
      tone: 'slate',
      href: '/tickets.html?status=Closed'
    }
  ];

  const grid = document.getElementById('stats-grid');
  grid.innerHTML = cards
    .map(
      (c) => `
      <a href="${c.href}" class="stat-card">
        <div class="stat-card-top">
          <span class="stat-label">${escapeHtml(c.label)}</span>
          <span class="stat-icon ${c.tone}"><i data-lucide="${c.icon}" width="16" height="16"></i></span>
        </div>
        <div class="stat-value">${c.value}</div>
      </a>`
    )
    .join('');
}

function renderRecentTickets(tickets) {
  const container = document.getElementById('recent-tickets-container');
  if (!tickets || tickets.length === 0) {
    container.innerHTML = renderEmptyState({
      icon: 'ticket',
      title: 'No support tickets yet',
      description: 'Create your first support ticket to start tracking customer requests.',
      actionHtml: '<a href="/create-ticket.html" class="btn btn-primary btn-sm">Create Ticket</a>'
    });
    return;
  }

  const rowsHtml = tickets
    .map(
      (t) => `
      <tr class="clickable-row" data-ticket-id="${escapeHtml(t.id)}">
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
      </tr>`
    )
    .join('');

  const mobileCardsHtml = tickets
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
          <span>${escapeHtml(t.customerName)}</span>
          <span>•</span>
          <span>${formatDate(t.createdAt)}</span>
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
            <th>Customer</th>
            <th>Priority</th>
            <th>Status</th>
            <th>Category</th>
            <th>Assigned Agent</th>
            <th>Created</th>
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
}

function renderCharts(byStatus, byCategory) {
  if (!window.Chart) return;

  const statusWrap = document.getElementById('status-chart-wrap');
  const categoryWrap = document.getElementById('category-chart-wrap');
  const statusTotal = Object.values(byStatus).reduce((sum, n) => sum + n, 0);
  const categoryTotal = Object.values(byCategory).reduce((sum, n) => sum + n, 0);

  if (statusChart) {
    statusChart.destroy();
    statusChart = null;
  }
  if (categoryChart) {
    categoryChart.destroy();
    categoryChart = null;
  }

  if (statusTotal === 0) {
    statusWrap.innerHTML = renderEmptyState({
      icon: 'pie-chart',
      title: 'No status data yet',
      description: 'Status distribution appears once tickets are created.'
    });
  } else {
    statusWrap.innerHTML = '<canvas id="status-chart"></canvas>';
    const ctx = document.getElementById('status-chart').getContext('2d');
    statusChart = new window.Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: Object.keys(byStatus),
        datasets: [
          {
            data: Object.values(byStatus),
            backgroundColor: ['#315EFB', '#D97706', '#7C3AED', '#15803D', '#64748B'],
            borderWidth: 2,
            borderColor: '#FFFFFF'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '64%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: { boxWidth: 12, padding: 14, color: '#475569', font: { size: 12 } }
          }
        }
      }
    });
  }

  if (categoryTotal === 0) {
    categoryWrap.innerHTML = renderEmptyState({
      icon: 'bar-chart-2',
      title: 'No category data yet',
      description: 'Category distribution appears once tickets are created.'
    });
  } else {
    categoryWrap.innerHTML = '<canvas id="category-chart"></canvas>';
    const ctx = document.getElementById('category-chart').getContext('2d');
    categoryChart = new window.Chart(ctx, {
      type: 'bar',
      data: {
        labels: Object.keys(byCategory),
        datasets: [
          {
            label: 'Tickets',
            data: Object.values(byCategory),
            backgroundColor: '#172B4D',
            borderRadius: 6,
            maxBarThickness: 42
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: {
            beginAtZero: true,
            ticks: { precision: 0, color: '#64748B' },
            grid: { color: '#F1F5F9' }
          },
          x: {
            ticks: { color: '#475569' },
            grid: { display: false }
          }
        }
      }
    });
  }
}

function renderMyAssigned(tickets) {
  const container = document.getElementById('my-assigned-container');
  if (!tickets || tickets.length === 0) {
    container.innerHTML = renderEmptyState({
      icon: 'user-check',
      title: 'No active assigned tickets',
      description: 'Tickets assigned to you will appear here for quick access.'
    });
    return;
  }

  container.innerHTML = `
    <div class="compact-list">
      ${tickets
        .map(
          (t) => `
          <a href="/ticket-details.html?id=${encodeURIComponent(t.id)}" class="compact-list-item">
            <div style="min-width:0;">
              <div class="cell-primary" style="display:flex; align-items:center; gap:8px;">
                <span class="mono text-small">${escapeHtml(t.ticketNumber)}</span>
                <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(t.title)}</span>
              </div>
              <div class="cell-secondary">${escapeHtml(t.customerName)} • ${formatRelativeTime(t.updatedAt || t.createdAt)}</div>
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
}

function renderRecentActivity(activity) {
  const container = document.getElementById('recent-activity-container');
  if (!activity || activity.length === 0) {
    container.innerHTML = renderEmptyState({
      icon: 'activity',
      title: 'No recent activity',
      description: 'Ticket activity will appear as your team responds and updates issues.'
    });
    return;
  }

  container.innerHTML = `
    <div class="compact-list">
      ${activity
        .map(
          (item) => `
          <a href="/ticket-details.html?id=${encodeURIComponent(item.ticketId)}" class="compact-list-item">
            <div style="min-width:0;">
              <div class="cell-primary" style="display:flex; align-items:center; gap:8px;">
                <span class="mono text-small">${escapeHtml(item.ticketNumber)}</span>
                <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(item.title)}</span>
              </div>
              <div class="cell-secondary">
                Customer: ${escapeHtml(item.customerName)} • Updated ${formatRelativeTime(item.updatedAt)}
              </div>
            </div>
            <div style="flex-shrink:0;">
              ${renderStatusBadge(item.status)}
            </div>
          </a>`
        )
        .join('')}
    </div>
  `;
}

async function loadDashboard() {
  const recentContainer = document.getElementById('recent-tickets-container');
  recentContainer.innerHTML = renderTableSkeleton(5, 8);

  try {
    const res = await api.get('/dashboard');
    const data = res.data;

    renderStatsCards(data.stats);
    renderRecentTickets(data.recentTickets);
    renderCharts(data.byStatus, data.byCategory);
    renderMyAssigned(data.myAssignedTickets);
    renderRecentActivity(data.recentActivity);
    refreshIcons();
  } catch (err) {
    recentContainer.innerHTML = renderErrorState(err.message, 'retry-dashboard-btn');
    refreshIcons();
    document.getElementById('retry-dashboard-btn')?.addEventListener('click', loadDashboard);
  }
}

async function init() {
  const session = await requireAuth(['agent']);
  if (!session) return;

  renderAppShell({
    user: session.profile,
    activeNav: 'dashboard',
    pageTitle: 'Dashboard'
  });

  const firstName = session.profile.name.split(/\s+/)[0] || session.profile.name;
  document.getElementById('greeting-heading').textContent = `${getTimeGreeting()}, ${firstName}`;

  document.getElementById('refresh-dashboard-btn')?.addEventListener('click', loadDashboard);
  await loadDashboard();
}

init();
