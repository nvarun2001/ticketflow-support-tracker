import { AppError } from './response.mjs';

export const VALID_ROLES = ['agent', 'customer'];

export const TICKET_STATUSES = [
  'Open',
  'In Progress',
  'Awaiting Customer',
  'Resolved',
  'Closed'
];

export const TICKET_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];

export const TICKET_CATEGORIES = ['Billing', 'Technical', 'Account', 'General'];

export const PRIORITY_WEIGHT = {
  Urgent: 4,
  High: 3,
  Medium: 2,
  Low: 1
};

export const ALLOWED_STATUS_TRANSITIONS = {
  Open: ['In Progress'],
  'In Progress': ['Awaiting Customer', 'Resolved'],
  'Awaiting Customer': ['In Progress', 'Resolved'],
  Resolved: ['Closed', 'In Progress'],
  Closed: []
};

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function cleanString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

export function isValidEmail(email) {
  return typeof email === 'string' && EMAIL_REGEX.test(email.trim());
}

export function serializeTimestamp(value) {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value.toDate === 'function') {
    return value.toDate().toISOString();
  }
  if (typeof value._seconds === 'number') {
    return new Date(value._seconds * 1000).toISOString();
  }
  if (typeof value.seconds === 'number') {
    return new Date(value.seconds * 1000).toISOString();
  }
  return null;
}

export function isValidStatusTransition(currentStatus, nextStatus) {
  if (currentStatus === nextStatus) return true;
  const allowed = ALLOWED_STATUS_TRANSITIONS[currentStatus] || [];
  return allowed.includes(nextStatus);
}

export function validateCreateTicketInput(body = {}) {
  const title = cleanString(body.title);
  const description = cleanString(body.description);
  const category = cleanString(body.category);
  const priority = cleanString(body.priority);
  const status = cleanString(body.status) || 'Open';
  const customerId = cleanString(body.customerId);
  const assignedAgentId = cleanString(body.assignedAgentId) || null;

  if (!title || title.length < 3 || title.length > 150) {
    throw new AppError(400, 'Ticket title must be between 3 and 150 characters.');
  }
  if (!description || description.length < 5 || description.length > 5000) {
    throw new AppError(400, 'Ticket description must be between 5 and 5000 characters.');
  }
  if (!TICKET_CATEGORIES.includes(category)) {
    throw new AppError(400, `Invalid category. Allowed: ${TICKET_CATEGORIES.join(', ')}.`);
  }
  if (!TICKET_PRIORITIES.includes(priority)) {
    throw new AppError(400, `Invalid priority. Allowed: ${TICKET_PRIORITIES.join(', ')}.`);
  }
  if (!TICKET_STATUSES.includes(status)) {
    throw new AppError(400, `Invalid status. Allowed: ${TICKET_STATUSES.join(', ')}.`);
  }
  if (!customerId) {
    throw new AppError(400, 'A valid customer must be selected.');
  }

  return {
    title,
    description,
    category,
    priority,
    status,
    customerId,
    assignedAgentId
  };
}

export function validateUpdateTicketInput(body = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'Invalid request payload.');
  }

  const allowedKeys = ['title', 'description', 'category', 'priority', 'status', 'assignedAgentId'];
  const updates = {};

  for (const key of Object.keys(body)) {
    if (!allowedKeys.includes(key)) {
      throw new AppError(400, `Field "${key}" cannot be updated.`);
    }
  }

  if (body.title !== undefined) {
    const title = cleanString(body.title);
    if (!title || title.length < 3 || title.length > 150) {
      throw new AppError(400, 'Ticket title must be between 3 and 150 characters.');
    }
    updates.title = title;
  }

  if (body.description !== undefined) {
    const description = cleanString(body.description);
    if (!description || description.length < 5 || description.length > 5000) {
      throw new AppError(400, 'Ticket description must be between 5 and 5000 characters.');
    }
    updates.description = description;
  }

  if (body.category !== undefined) {
    const category = cleanString(body.category);
    if (!TICKET_CATEGORIES.includes(category)) {
      throw new AppError(400, `Invalid category. Allowed: ${TICKET_CATEGORIES.join(', ')}.`);
    }
    updates.category = category;
  }

  if (body.priority !== undefined) {
    const priority = cleanString(body.priority);
    if (!TICKET_PRIORITIES.includes(priority)) {
      throw new AppError(400, `Invalid priority. Allowed: ${TICKET_PRIORITIES.join(', ')}.`);
    }
    updates.priority = priority;
  }

  if (body.status !== undefined) {
    const status = cleanString(body.status);
    if (!TICKET_STATUSES.includes(status)) {
      throw new AppError(400, `Invalid status. Allowed: ${TICKET_STATUSES.join(', ')}.`);
    }
    updates.status = status;
  }

  if (body.assignedAgentId !== undefined) {
    updates.assignedAgentId = body.assignedAgentId === null ? null : cleanString(body.assignedAgentId) || null;
  }

  if (Object.keys(updates).length === 0) {
    throw new AppError(400, 'No valid fields provided for update.');
  }

  return updates;
}

export function validateCommentInput(body = {}) {
  const content = cleanString(body.content);
  if (!content || content.length < 1 || content.length > 2000) {
    throw new AppError(400, 'Comment must be between 1 and 2000 characters.');
  }
  return { content };
}

export function validateCreateCustomerInput(body = {}) {
  const name = cleanString(body.name);
  const email = cleanString(body.email).toLowerCase();

  if (!name || name.length < 2 || name.length > 80) {
    throw new AppError(400, 'Customer name must be between 2 and 80 characters.');
  }
  if (!isValidEmail(email)) {
    throw new AppError(400, 'Please enter a valid customer email address.');
  }

  return { name, email };
}

export function validateProfileUpdateInput(body = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'Invalid request payload.');
  }

  const keys = Object.keys(body);
  for (const key of keys) {
    if (key !== 'name') {
      throw new AppError(400, `Field "${key}" cannot be modified.`);
    }
  }

  const name = cleanString(body.name);
  if (!name || name.length < 2 || name.length > 80) {
    throw new AppError(400, 'Display name must be between 2 and 80 characters.');
  }

  return { name };
}

export function validateRegisterInput(body = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'Invalid request payload.');
  }

  for (const key of Object.keys(body)) {
    if (key !== 'name') {
      throw new AppError(400, `Field "${key}" is not allowed during registration.`);
    }
  }

  const name = cleanString(body.name);
  if (!name || name.length < 2 || name.length > 80) {
    throw new AppError(400, 'Full name must be between 2 and 80 characters.');
  }

  return { name };
}

export function formatTicketNumber(num) {
  return `TKT-${String(num).padStart(4, '0')}`;
}
