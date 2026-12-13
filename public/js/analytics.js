import { api } from './api.js';
import { requireAuth } from './auth.js';
import {
  refreshIcons,
  renderAppShell,
  renderEmptyState,
  renderErrorState
} from './components.js';
import { escapeHtml } from './utils.js';

let activeRange = '30d';
const charts = {};

function destroyChart(key) {
  if (charts[key]) {
    charts[key].destroy();
    delete charts[key];
  }
}

function renderSummary(summary) {
  const cards = [
    {
      label: 'Tickets in Range',
      value: summary.totalTickets,
      icon: 'layers',
      tone: 'blue'
    },
    {
      label: 'Resolution Rate',
      value: `${summary.resolutionRate}%`,
      icon: 'trending-up',
      tone: 'green'
    },
    {
      label: 'Resolved & Closed',
      value: summary.resolvedAndClosedCount,
      icon: 'check-circle-2',
      tone: 'green'
    },
    {
      label: 'Closed Tickets',
      value: summary.closedCount,
      icon: 'archive',
      tone: 'slate'
    }
  ];

  const grid = document.getElementById('analytics-summary-grid');
  grid.innerHTML = cards
    .map(
      (c) => `
      <div class="stat-card">
        <div class="stat-card-top">
          <span class="stat-label">${escapeHtml(c.label)}</span>
          <span class="stat-icon ${c.tone}"><i data-lucide="${c.icon}" width="16" height="16"></i></span>
        </div>
        <div class="stat-value">${escapeHtml(c.value)}</div>
      </div>`
    )
    .join('');
}

function renderBarOrDoughnut(key, wrapId, canvasId, config, isEmpty) {
  destroyChart(key);
  const wrap = document.getElementById(wrapId);
  if (isEmpty) {
    wrap.innerHTML = renderEmptyState({
      icon: 'bar-chart-3',
      title: 'No ticket data in this period',
      description: 'Try selecting a wider date range or creating tickets.'
    });
    return;
  }
  wrap.innerHTML = `<canvas id="${canvasId}"></canvas>`;
  const ctx = document.getElementById(canvasId).getContext('2d');
  charts[key] = new window.Chart(ctx, config);
}

function renderAnalyticsCharts(data) {
  if (!window.Chart) return;

  const isEmpty = data.summary.totalTickets === 0;

  // 1. Over time line chart
  renderBarOrDoughnut(
    'overTime',
    'chart-over-time-wrap',
    'chart-over-time',
    {
      type: 'line',
      data: {
        labels: data.overTime.map((d) => d.label),
        datasets: [
          {
            label: 'Tickets Created',
            data: data.overTime.map((d) => d.count),
            borderColor: '#315EFB',
            backgroundColor: 'rgba(49, 94, 251, 0.1)',
            fill: true,
            tension: 0.3,
            borderWidth: 2,
            pointRadius: 3,
            pointBackgroundColor: '#315EFB'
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
            ticks: { maxTicksLimit: 10, color: '#64748B' },
            grid: { display: false }
          }
        }
      }
    },
    isEmpty
  );

  // 2. Status doughnut
  renderBarOrDoughnut(
    'status',
    'chart-status-wrap',
    'chart-status',
    {
      type: 'doughnut',
      data: {
        labels: Object.keys(data.byStatus),
        datasets: [
          {
            data: Object.values(data.byStatus),
            backgroundColor: ['#315EFB', '#D97706', '#7C3AED', '#15803D', '#64748B'],
            borderWidth: 2,
            borderColor: '#FFFFFF'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '62%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: { boxWidth: 12, padding: 12, color: '#475569' }
          }
        }
      }
    },
    isEmpty
  );

  // 3. Category bar
  renderBarOrDoughnut(
    'category',
    'chart-category-wrap',
    'chart-category',
    {
      type: 'bar',
      data: {
        labels: Object.keys(data.byCategory),
        datasets: [
          {
            label: 'Tickets',
            data: Object.values(data.byCategory),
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
          y: { beginAtZero: true, ticks: { precision: 0, color: '#64748B' }, grid: { color: '#F1F5F9' } },
          x: { ticks: { color: '#475569' }, grid: { display: false } }
        }
      }
    },
    isEmpty
  );

  // 4. Priority bar
  renderBarOrDoughnut(
    'priority',
    'chart-priority-wrap',
    'chart-priority',
    {
      type: 'bar',
      data: {
        labels: Object.keys(data.byPriority),
        datasets: [
          {
            label: 'Tickets',
            data: Object.values(data.byPriority),
            backgroundColor: ['#94A3B8', '#315EFB', '#D97706', '#DC2626'],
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
          y: { beginAtZero: true, ticks: { precision: 0, color: '#64748B' }, grid: { color: '#F1F5F9' } },
          x: { ticks: { color: '#475569' }, grid: { display: false } }
        }
      }
    },
    isEmpty
  );

  // 5. Agent horizontal bar
  renderBarOrDoughnut(
    'agent',
    'chart-agent-wrap',
    'chart-agent',
    {
      type: 'bar',
      data: {
        labels: data.byAgent.map((a) => a.agentName),
        datasets: [
          {
            label: 'Assigned Tickets',
            data: data.byAgent.map((a) => a.count),
            backgroundColor: '#315EFB',
            borderRadius: 6,
            maxBarThickness: 28
          }
        ]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { beginAtZero: true, ticks: { precision: 0, color: '#64748B' }, grid: { color: '#F1F5F9' } },
          y: { ticks: { color: '#475569' }, grid: { display: false } }
        }
      }
    },
    isEmpty || data.byAgent.length === 0
  );
}

async function loadAnalytics() {
  const errContainer = document.getElementById('analytics-error-container');
  errContainer.innerHTML = '';

  try {
    const res = await api.get('/analytics', { range: activeRange });
    renderSummary(res.data.summary);
    renderAnalyticsCharts(res.data);
    refreshIcons();
  } catch (err) {
    errContainer.innerHTML = `<div class="card"><div class="card-body">${renderErrorState(err.message, 'retry-analytics-btn')}</div></div>`;
    refreshIcons();
    document.getElementById('retry-analytics-btn')?.addEventListener('click', loadAnalytics);
  }
}

async function init() {
  const session = await requireAuth(['agent']);
  if (!session) return;

  renderAppShell({
    user: session.profile,
    activeNav: 'analytics',
    pageTitle: 'Analytics'
  });

  document.querySelectorAll('#analytics-range-pills .range-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#analytics-range-pills .range-pill').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeRange = btn.getAttribute('data-range');
      loadAnalytics();
    });
  });

  await loadAnalytics();
}

init();
