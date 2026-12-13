import { getAdminDb } from './firebase-admin.mjs';
import { requireAgent } from './auth-middleware.mjs';
import { serializeTicket } from './tickets.mjs';
import { TICKET_CATEGORIES, TICKET_PRIORITIES, TICKET_STATUSES } from './validation.mjs';

const RANGE_DAYS = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
  all: null
};

export async function getAnalyticsData(user, query = {}, deps = {}) {
  requireAgent(user);
  const db = deps.db || getAdminDb();

  const rangeKey = Object.prototype.hasOwnProperty.call(RANGE_DAYS, query.range)
    ? query.range
    : '30d';
  const days = RANGE_DAYS[rangeKey];

  const snap = await db.collection('tickets').orderBy('createdAt', 'asc').get();
  const allTickets = snap.docs.map((doc) => serializeTicket(doc.id, doc.data()));

  const now = new Date();
  let cutoff = null;
  if (days !== null) {
    cutoff = new Date(now);
    cutoff.setHours(0, 0, 0, 0);
    cutoff.setDate(cutoff.getDate() - (days - 1));
  }

  const tickets = cutoff
    ? allTickets.filter((t) => t.createdAt && new Date(t.createdAt) >= cutoff)
    : allTickets;

  const byStatus = Object.fromEntries(TICKET_STATUSES.map((s) => [s, 0]));
  const byCategory = Object.fromEntries(TICKET_CATEGORIES.map((c) => [c, 0]));
  const byPriority = Object.fromEntries(TICKET_PRIORITIES.map((p) => [p, 0]));
  const agentCounts = new Map();

  for (const t of tickets) {
    if (byStatus[t.status] !== undefined) byStatus[t.status] += 1;
    if (byCategory[t.category] !== undefined) byCategory[t.category] += 1;
    if (byPriority[t.priority] !== undefined) byPriority[t.priority] += 1;

    const agentKey = t.assignedAgentId || 'unassigned';
    const existing = agentCounts.get(agentKey) || {
      agentId: t.assignedAgentId || null,
      agentName: t.assignedAgentName || 'Unassigned',
      count: 0
    };
    existing.count += 1;
    agentCounts.set(agentKey, existing);
  }

  const totalTickets = tickets.length;
  const resolvedCount = byStatus.Resolved;
  const closedCount = byStatus.Closed;
  const resolvedAndClosedCount = resolvedCount + closedCount;
  const resolutionRate =
    totalTickets > 0 ? Math.round((resolvedAndClosedCount / totalTickets) * 1000) / 10 : 0;

  // Build chronological time series
  const overTime = buildOverTimeSeries(tickets, days, cutoff, now);
  const byAgent = Array.from(agentCounts.values()).sort((a, b) => b.count - a.count);

  return {
    range: rangeKey,
    summary: {
      totalTickets,
      resolvedCount,
      closedCount,
      resolvedAndClosedCount,
      resolutionRate
    },
    byStatus,
    byCategory,
    byPriority,
    overTime,
    byAgent
  };
}

function buildOverTimeSeries(tickets, days, cutoff, now) {
  const dateCountMap = new Map();

  if (days !== null && cutoff) {
    for (let i = 0; i < days; i += 1) {
      const d = new Date(cutoff);
      d.setDate(cutoff.getDate() + i);
      const isoDate = d.toISOString().slice(0, 10);
      dateCountMap.set(isoDate, 0);
    }
  }

  for (const t of tickets) {
    if (!t.createdAt) continue;
    const isoDate = t.createdAt.slice(0, 10);
    dateCountMap.set(isoDate, (dateCountMap.get(isoDate) || 0) + 1);
  }

  const sortedDates = Array.from(dateCountMap.keys()).sort();
  return sortedDates.map((isoDate) => {
    const dt = new Date(`${isoDate}T00:00:00Z`);
    const label = dt.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC'
    });
    return {
      date: isoDate,
      label,
      count: dateCountMap.get(isoDate) || 0
    };
  });
}
