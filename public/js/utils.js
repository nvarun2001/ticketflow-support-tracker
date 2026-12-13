export const TICKET_STATUSES = [
  'Open',
  'In Progress',
  'Awaiting Customer',
  'Resolved',
  'Closed'
];

export const TICKET_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];

export const TICKET_CATEGORIES = ['Billing', 'Technical', 'Account', 'General'];

export const ALLOWED_STATUS_TRANSITIONS = {
  Open: ['In Progress'],
  'In Progress': ['Awaiting Customer', 'Resolved'],
  'Awaiting Customer': ['In Progress', 'Resolved'],
  Resolved: ['Closed', 'In Progress'],
  Closed: []
};

export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function getTimeGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function formatDate(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}

export function formatDateTime(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
}

export function formatRelativeTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const diffSeconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSeconds < 60) return 'Just now';
  if (diffSeconds < 3600) return `${Math.floor(diffSeconds / 60)}m ago`;
  if (diffSeconds < 86400) return `${Math.floor(diffSeconds / 3600)}h ago`;
  if (diffSeconds < 604800) return `${Math.floor(diffSeconds / 86400)}d ago`;
  return formatDate(isoString);
}

export function statusSlug(status = '') {
  return String(status).trim().toLowerCase().replace(/\s+/g, '-');
}

export function getStatusIconName(status) {
  switch (status) {
    case 'Open':
      return 'circle-dot';
    case 'In Progress':
      return 'loader';
    case 'Awaiting Customer':
      return 'clock';
    case 'Resolved':
      return 'check-circle-2';
    case 'Closed':
      return 'archive';
    default:
      return 'circle';
  }
}

export function getPriorityIconName(priority) {
  switch (priority) {
    case 'Urgent':
      return 'alert-octagon';
    case 'High':
      return 'arrow-up';
    case 'Medium':
      return 'minus';
    case 'Low':
      return 'arrow-down';
    default:
      return 'minus';
  }
}

export function renderStatusBadge(status) {
  const slug = statusSlug(status);
  const icon = getStatusIconName(status);
  return `<span class="badge badge-status-${escapeHtml(slug)}"><i data-lucide="${icon}"></i><span>${escapeHtml(status)}</span></span>`;
}

export function renderPriorityBadge(priority) {
  const slug = statusSlug(priority);
  const icon = getPriorityIconName(priority);
  return `<span class="badge badge-priority-${escapeHtml(slug)}"><i data-lucide="${icon}"></i><span>${escapeHtml(priority)}</span></span>`;
}

export function renderCategoryBadge(category) {
  return `<span class="badge badge-category">${escapeHtml(category)}</span>`;
}

export function debounce(fn, delayMs = 280) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delayMs);
  };
}

export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

export function getQueryParam(name) {
  const params = new URLSearchParams(window.location.search);
  return params.get(name);
}
