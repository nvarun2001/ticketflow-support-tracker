import { getAdminDb } from './firebase-admin.mjs';
import { serializeTicket } from './tickets.mjs';
import { TICKET_CATEGORIES, TICKET_STATUSES } from './validation.mjs';

export async function getDashboardData(user, deps = {}) {
  const db = deps.db || getAdminDb();

  if (user.role === 'customer') {
    const snap = await db
      .collection('tickets')
      .where('customerId', '==', user.uid)
      .get();

    const tickets = snap.docs
      .map((doc) => serializeTicket(doc.id, doc.data()))
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

    let active = 0;
    let awaitingCustomer = 0;
    let resolved = 0;
    let closed = 0;

    for (const t of tickets) {
      if (t.status === 'Awaiting Customer') {
        awaitingCustomer += 1;
        active += 1;
      } else if (t.status === 'Open' || t.status === 'In Progress') {
        active += 1;
      } else if (t.status === 'Resolved') {
        resolved += 1;
      } else if (t.status === 'Closed') {
        closed += 1;
      }
    }

    return {
      role: 'customer',
      stats: {
        total: tickets.length,
        active,
        awaitingCustomer,
        resolved,
        closed
      },
      recentTickets: tickets.slice(0, 6)
    };
  }

  // Agent dashboard data
  const snap = await db.collection('tickets').orderBy('createdAt', 'desc').get();
  const tickets = snap.docs.map((doc) => serializeTicket(doc.id, doc.data()));

  const byStatus = Object.fromEntries(TICKET_STATUSES.map((s) => [s, 0]));
  const byCategory = Object.fromEntries(TICKET_CATEGORIES.map((c) => [c, 0]));

  for (const t of tickets) {
    if (byStatus[t.status] !== undefined) byStatus[t.status] += 1;
    if (byCategory[t.category] !== undefined) byCategory[t.category] += 1;
  }

  const myAssignedTickets = tickets
    .filter((t) => t.assignedAgentId === user.uid && t.status !== 'Closed')
    .slice(0, 6);

  // Derive recent activity from most recently updated tickets
  const recentActivity = [...tickets]
    .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0))
    .slice(0, 6)
    .map((t) => ({
      ticketId: t.id,
      ticketNumber: t.ticketNumber,
      title: t.title,
      status: t.status,
      priority: t.priority,
      customerName: t.customerName,
      assignedAgentName: t.assignedAgentName,
      updatedAt: t.updatedAt || t.createdAt
    }));

  return {
    role: 'agent',
    stats: {
      total: tickets.length,
      open: byStatus.Open,
      inProgress: byStatus['In Progress'],
      awaitingCustomer: byStatus['Awaiting Customer'],
      resolved: byStatus.Resolved,
      closed: byStatus.Closed
    },
    byStatus,
    byCategory,
    recentTickets: tickets.slice(0, 8),
    myAssignedTickets,
    recentActivity
  };
}
