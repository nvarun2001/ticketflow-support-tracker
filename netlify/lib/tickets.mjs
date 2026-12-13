import { FieldValue, getAdminDb } from './firebase-admin.mjs';
import { requireAgent } from './auth-middleware.mjs';
import { AppError } from './response.mjs';
import {
  ALLOWED_STATUS_TRANSITIONS,
  PRIORITY_WEIGHT,
  formatTicketNumber,
  isValidStatusTransition,
  serializeTimestamp,
  validateCommentInput,
  validateCreateTicketInput,
  validateUpdateTicketInput
} from './validation.mjs';

export const MAX_QUERY_BOUND = 1000;

export function serializeTicket(id, data) {
  return {
    id,
    ticketNumber: data.ticketNumber,
    title: data.title,
    description: data.description,
    customerId: data.customerId,
    customerName: data.customerName,
    customerEmail: data.customerEmail,
    priority: data.priority,
    status: data.status,
    category: data.category,
    assignedAgentId: data.assignedAgentId || null,
    assignedAgentName: data.assignedAgentName || null,
    createdBy: data.createdBy,
    createdByName: data.createdByName,
    createdAt: serializeTimestamp(data.createdAt),
    updatedAt: serializeTimestamp(data.updatedAt),
    resolvedAt: serializeTimestamp(data.resolvedAt),
    closedAt: serializeTimestamp(data.closedAt)
  };
}

function serializeHistoryItem(id, data) {
  return {
    id,
    oldStatus: data.oldStatus ?? null,
    newStatus: data.newStatus,
    changedBy: data.changedBy,
    changedByName: data.changedByName,
    timestamp: serializeTimestamp(data.timestamp)
  };
}

function serializeComment(id, data) {
  return {
    id,
    authorId: data.authorId,
    authorName: data.authorName,
    authorRole: data.authorRole,
    content: data.content,
    createdAt: serializeTimestamp(data.createdAt)
  };
}

function getDbAndFieldValue(deps = {}) {
  return {
    db: deps.db || getAdminDb(),
    FV: deps.FieldValue || FieldValue
  };
}

async function assertTicketAccess(db, user, ticketId) {
  if (!ticketId) {
    throw new AppError(400, 'Ticket ID is required.');
  }
  const ticketRef = db.collection('tickets').doc(ticketId);
  const ticketSnap = await ticketRef.get();
  if (!ticketSnap.exists) {
    throw new AppError(404, 'Ticket not found.');
  }
  const ticketData = ticketSnap.data();
  if (user.role !== 'agent' && ticketData.customerId !== user.uid) {
    throw new AppError(403, 'You do not have permission to access this ticket.');
  }
  return { ticketRef, ticketSnap, ticketData };
}

export async function createTicket(user, body, deps = {}) {
  requireAgent(user);
  const input = validateCreateTicketInput(body);
  const { db, FV } = getDbAndFieldValue(deps);

  const counterRef = db.collection('counters').doc('tickets');
  const customerRef = db.collection('users').doc(input.customerId);
  const agentRef = input.assignedAgentId ? db.collection('users').doc(input.assignedAgentId) : null;
  const ticketRef = db.collection('tickets').doc();
  const historyRef = ticketRef.collection('history').doc();

  const createdTicket = await db.runTransaction(async (transaction) => {
    // All reads must occur before writes in a Firestore transaction
    const counterSnap = await transaction.get(counterRef);
    const customerSnap = await transaction.get(customerRef);
    const agentSnap = agentRef ? await transaction.get(agentRef) : null;

    if (!customerSnap.exists || customerSnap.data().role !== 'customer') {
      throw new AppError(400, 'Selected customer account does not exist.');
    }

    let assignedAgentName = null;
    if (agentRef) {
      if (!agentSnap.exists || agentSnap.data().role !== 'agent') {
        throw new AppError(400, 'Selected assigned agent does not exist.');
      }
      assignedAgentName = agentSnap.data().name;
    }

    const customerData = customerSnap.data();
    const lastNumber = counterSnap.exists ? Number(counterSnap.data().lastTicketNumber || 0) : 0;
    const nextNumber = lastNumber + 1;
    const ticketNumber = formatTicketNumber(nextNumber);
    const now = FV.serverTimestamp();

    const ticketPayload = {
      ticketNumber,
      title: input.title,
      description: input.description,
      customerId: input.customerId,
      customerName: customerData.name,
      customerEmail: customerData.email,
      priority: input.priority,
      status: input.status,
      category: input.category,
      assignedAgentId: input.assignedAgentId || null,
      assignedAgentName,
      createdBy: user.uid,
      createdByName: user.name,
      createdAt: now,
      updatedAt: now,
      resolvedAt: input.status === 'Resolved' ? now : null,
      closedAt: input.status === 'Closed' ? now : null
    };

    transaction.set(counterRef, { lastTicketNumber: nextNumber }, { merge: true });
    transaction.set(ticketRef, ticketPayload);
    transaction.set(historyRef, {
      oldStatus: null,
      newStatus: input.status,
      changedBy: user.uid,
      changedByName: user.name,
      timestamp: now
    });

    const isoNow = new Date().toISOString();
    return {
      ...ticketPayload,
      id: ticketRef.id,
      createdAt: isoNow,
      updatedAt: isoNow,
      resolvedAt: input.status === 'Resolved' ? isoNow : null,
      closedAt: input.status === 'Closed' ? isoNow : null
    };
  });

  return createdTicket;
}

export async function listTickets(user, query = {}, deps = {}) {
  const { db } = getDbAndFieldValue(deps);

  let baseQuery = db.collection('tickets');
  let hasCustomerFilter = false;
  if (user.role === 'customer') {
    baseQuery = baseQuery.where('customerId', '==', user.uid);
    hasCustomerFilter = true;
  } else if (query.customerId) {
    baseQuery = baseQuery.where('customerId', '==', String(query.customerId).trim());
    hasCustomerFilter = true;
  }

  // Avoid requiring a composite index when filtering by customerId;
  // results are sorted in memory below alongside search/filters.
  const snapshot = hasCustomerFilter
    ? await baseQuery.limit(MAX_QUERY_BOUND).get()
    : await baseQuery.orderBy('createdAt', 'desc').limit(MAX_QUERY_BOUND).get();

  let tickets = snapshot.docs.map((doc) => serializeTicket(doc.id, doc.data()));

  // Apply authorized filters
  const statusFilter = query.status ? String(query.status).trim() : '';
  if (statusFilter) {
    const allowedStatuses = statusFilter.split(',').map((s) => s.trim()).filter(Boolean);
    if (allowedStatuses.length > 0) {
      tickets = tickets.filter((t) => allowedStatuses.includes(t.status));
    }
  }

  const priorityFilter = query.priority ? String(query.priority).trim() : '';
  if (priorityFilter) {
    tickets = tickets.filter((t) => t.priority === priorityFilter);
  }

  const categoryFilter = query.category ? String(query.category).trim() : '';
  if (categoryFilter) {
    tickets = tickets.filter((t) => t.category === categoryFilter);
  }

  if (user.role === 'agent' && query.assignedAgentId) {
    const agentFilter = String(query.assignedAgentId).trim();
    if (agentFilter === 'unassigned') {
      tickets = tickets.filter((t) => !t.assignedAgentId);
    } else {
      tickets = tickets.filter((t) => t.assignedAgentId === agentFilter);
    }
  }

  const search = query.search ? String(query.search).trim().toLowerCase() : '';
  if (search) {
    tickets = tickets.filter((t) => {
      return (
        (t.ticketNumber && t.ticketNumber.toLowerCase().includes(search)) ||
        (t.title && t.title.toLowerCase().includes(search)) ||
        (t.customerName && t.customerName.toLowerCase().includes(search)) ||
        (t.customerEmail && t.customerEmail.toLowerCase().includes(search))
      );
    });
  }

  // Sort
  const sort = query.sort ? String(query.sort).trim() : 'newest';
  if (sort === 'oldest') {
    tickets.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
  } else if (sort === 'priority') {
    tickets.sort((a, b) => {
      const weightDiff = (PRIORITY_WEIGHT[b.priority] || 0) - (PRIORITY_WEIGHT[a.priority] || 0);
      if (weightDiff !== 0) return weightDiff;
      return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
    });
  } else {
    tickets.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  }

  // Pagination
  const parsedPage = Number.parseInt(query.page, 10);
  const parsedLimit = Number.parseInt(query.limit, 10);
  const limit = [10, 20, 50].includes(parsedLimit) ? parsedLimit : 10;
  const total = tickets.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? Math.min(parsedPage, totalPages) : 1;
  const start = (page - 1) * limit;
  const items = tickets.slice(start, start + limit);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasNext: page < totalPages,
      hasPrev: page > 1
    },
    boundedLimit: MAX_QUERY_BOUND,
    isBoundReached: snapshot.size >= MAX_QUERY_BOUND
  };
}

export async function getTicketById(user, ticketId, deps = {}) {
  const { db } = getDbAndFieldValue(deps);
  const { ticketSnap, ticketData } = await assertTicketAccess(db, user, ticketId);
  return serializeTicket(ticketSnap.id, ticketData);
}

export async function updateTicket(user, ticketId, body, deps = {}) {
  requireAgent(user);
  if (!ticketId) {
    throw new AppError(400, 'Ticket ID is required.');
  }

  const updates = validateUpdateTicketInput(body);
  const { db, FV } = getDbAndFieldValue(deps);
  const ticketRef = db.collection('tickets').doc(ticketId);
  const agentRef =
    updates.assignedAgentId !== undefined && updates.assignedAgentId !== null
      ? db.collection('users').doc(updates.assignedAgentId)
      : null;

  const updated = await db.runTransaction(async (transaction) => {
    const ticketSnap = await transaction.get(ticketRef);
    if (!ticketSnap.exists) {
      throw new AppError(404, 'Ticket not found.');
    }

    const agentSnap = agentRef ? await transaction.get(agentRef) : null;
    const current = ticketSnap.data();

    if (updates.status !== undefined && !isValidStatusTransition(current.status, updates.status)) {
      const allowed = ALLOWED_STATUS_TRANSITIONS[current.status] || [];
      const allowedLabel = allowed.length > 0 ? allowed.join(', ') : 'none (ticket is closed)';
      throw new AppError(
        400,
        `Invalid status transition from "${current.status}" to "${updates.status}". Allowed next statuses: ${allowedLabel}.`
      );
    }

    const now = FV.serverTimestamp();
    const patch = {
      updatedAt: now
    };

    if (updates.title !== undefined) patch.title = updates.title;
    if (updates.description !== undefined) patch.description = updates.description;
    if (updates.category !== undefined) patch.category = updates.category;
    if (updates.priority !== undefined) patch.priority = updates.priority;

    if (updates.assignedAgentId !== undefined) {
      if (updates.assignedAgentId === null) {
        patch.assignedAgentId = null;
        patch.assignedAgentName = null;
      } else {
        if (!agentSnap || !agentSnap.exists || agentSnap.data().role !== 'agent') {
          throw new AppError(400, 'Selected assigned agent does not exist.');
        }
        patch.assignedAgentId = updates.assignedAgentId;
        patch.assignedAgentName = agentSnap.data().name;
      }
    }

    const statusChanged = updates.status !== undefined && updates.status !== current.status;
    if (statusChanged) {
      patch.status = updates.status;
      if (updates.status === 'Resolved') {
        patch.resolvedAt = now;
      }
      if (updates.status === 'Closed') {
        patch.closedAt = now;
      }
      if (updates.status === 'In Progress' && current.status === 'Resolved') {
        patch.resolvedAt = null;
      }
    }

    transaction.update(ticketRef, patch);

    if (statusChanged) {
      const historyRef = ticketRef.collection('history').doc();
      transaction.set(historyRef, {
        oldStatus: current.status,
        newStatus: updates.status,
        changedBy: user.uid,
        changedByName: user.name,
        timestamp: now
      });
    }

    const merged = {
      ...current,
      ...patch
    };
    const serialized = serializeTicket(ticketSnap.id, merged);
    serialized.updatedAt = new Date().toISOString();
    if (statusChanged && updates.status === 'Resolved') {
      serialized.resolvedAt = serialized.updatedAt;
    }
    if (statusChanged && updates.status === 'Closed') {
      serialized.closedAt = serialized.updatedAt;
    }
    if (statusChanged && updates.status === 'In Progress' && current.status === 'Resolved') {
      serialized.resolvedAt = null;
    }
    return serialized;
  });

  return updated;
}

export async function getTicketHistory(user, ticketId, deps = {}) {
  const { db } = getDbAndFieldValue(deps);
  const { ticketRef } = await assertTicketAccess(db, user, ticketId);
  const snap = await ticketRef.collection('history').orderBy('timestamp', 'asc').get();
  return snap.docs.map((doc) => serializeHistoryItem(doc.id, doc.data()));
}

export async function getTicketComments(user, ticketId, deps = {}) {
  const { db } = getDbAndFieldValue(deps);
  const { ticketRef } = await assertTicketAccess(db, user, ticketId);
  const snap = await ticketRef.collection('comments').orderBy('createdAt', 'asc').get();
  return snap.docs.map((doc) => serializeComment(doc.id, doc.data()));
}

export async function addTicketComment(user, ticketId, body, deps = {}) {
  requireAgent(user);
  const { content } = validateCommentInput(body);
  const { db, FV } = getDbAndFieldValue(deps);
  const { ticketRef } = await assertTicketAccess(db, user, ticketId);

  const commentRef = ticketRef.collection('comments').doc();
  const now = FV.serverTimestamp();
  const payload = {
    authorId: user.uid,
    authorName: user.name,
    authorRole: user.role,
    content,
    createdAt: now
  };

  const batch = db.batch();
  batch.set(commentRef, payload);
  batch.update(ticketRef, { updatedAt: now });
  await batch.commit();

  return {
    id: commentRef.id,
    authorId: user.uid,
    authorName: user.name,
    authorRole: user.role,
    content,
    createdAt: new Date().toISOString()
  };
}

export async function listAgents(user, deps = {}) {
  requireAgent(user);
  const { db } = getDbAndFieldValue(deps);
  const snap = await db.collection('users').where('role', '==', 'agent').get();

  const agents = snap.docs.map((doc) => {
    const data = doc.data();
    return {
      uid: doc.id,
      name: data.name,
      email: data.email,
      role: data.role,
      createdAt: serializeTimestamp(data.createdAt)
    };
  });

  agents.sort((a, b) => a.name.localeCompare(b.name));
  return agents;
}
