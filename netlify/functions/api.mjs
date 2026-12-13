import { authenticateRequest, verifyFirebaseTokenOnly } from '../lib/auth-middleware.mjs';
import { getAnalyticsData } from '../lib/analytics.mjs';
import {
  createCustomer,
  getCustomerById,
  getCustomerTickets,
  listCustomers
} from '../lib/customers.mjs';
import { getDashboardData } from '../lib/dashboard.mjs';
import { FieldValue, getAdminDb } from '../lib/firebase-admin.mjs';
import {
  AppError,
  conflict,
  created,
  methodNotAllowed,
  notFound,
  ok,
  serverError
} from '../lib/response.mjs';
import {
  addTicketComment,
  createTicket,
  getTicketById,
  getTicketComments,
  getTicketHistory,
  listAgents,
  listTickets,
  updateTicket
} from '../lib/tickets.mjs';
import {
  serializeTimestamp,
  validateProfileUpdateInput,
  validateRegisterInput
} from '../lib/validation.mjs';

export function normalizeApiPath(rawPath = '') {
  let path = rawPath.split('?')[0];
  path = path.replace(/^\/\.netlify\/functions\/api/, '');
  path = path.replace(/^\/api/, '');
  if (!path.startsWith('/')) {
    path = `/${path}`;
  }
  if (path.length > 1 && path.endsWith('/')) {
    path = path.slice(0, -1);
  }
  return path;
}

function parseBody(event) {
  if (!event.body) return {};
  try {
    const raw = event.isBase64Encoded
      ? Buffer.from(event.body, 'base64').toString('utf8')
      : event.body;
    return JSON.parse(raw);
  } catch {
    throw new AppError(400, 'Request body must be valid JSON.');
  }
}

export async function routeRequest(event, deps = {}) {
  const method = (event.httpMethod || 'GET').toUpperCase();
  const path = normalizeApiPath(event.path || '/');
  const query = event.queryStringParameters || {};

  if (method === 'OPTIONS') {
    return {
      statusCode: 204,
      headers: {
        'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization'
      },
      body: ''
    };
  }

  try {
    const db = deps.db || getAdminDb();
    const FV = deps.FieldValue || FieldValue;

    // POST /api/auth/register (public customer self-registration after Firebase Auth sign-up)
    if (path === '/auth/register') {
      if (method !== 'POST') return methodNotAllowed(['POST']);
      const decoded = await verifyFirebaseTokenOnly(event, deps);
      const body = parseBody(event);
      const { name } = validateRegisterInput(body);

      const userRef = db.collection('users').doc(decoded.uid);
      const existing = await userRef.get();
      if (existing.exists) {
        return conflict('An account profile already exists for this user.');
      }

      const now = FV.serverTimestamp();
      const email = (decoded.email || '').toLowerCase();
      // Role is strictly assigned as 'customer' on the server; public agent registration is forbidden.
      await userRef.set({
        uid: decoded.uid,
        name,
        email,
        role: 'customer',
        createdAt: now,
        updatedAt: now
      });

      const isoNow = new Date().toISOString();
      return created(
        {
          uid: decoded.uid,
          name,
          email,
          role: 'customer',
          createdAt: isoNow,
          updatedAt: isoNow
        },
        'Customer account registered successfully'
      );
    }

    const user = await authenticateRequest(event, deps);

    // GET /api/me | PATCH /api/me
    if (path === '/me') {
      if (method === 'GET') {
        return ok(
          {
            uid: user.uid,
            name: user.name,
            email: user.email,
            role: user.role,
            createdAt: serializeTimestamp(user.createdAt),
            updatedAt: serializeTimestamp(user.updatedAt)
          },
          'User profile retrieved'
        );
      }
      if (method === 'PATCH') {
        const body = parseBody(event);
        const { name } = validateProfileUpdateInput(body);
        const now = FV.serverTimestamp();
        await db.collection('users').doc(user.uid).update({
          name,
          updatedAt: now
        });
        return ok(
          {
            uid: user.uid,
            name,
            email: user.email,
            role: user.role,
            createdAt: serializeTimestamp(user.createdAt),
            updatedAt: new Date().toISOString()
          },
          'Profile updated successfully'
        );
      }
      return methodNotAllowed(['GET', 'PATCH']);
    }

    // GET /api/dashboard
    if (path === '/dashboard') {
      if (method !== 'GET') return methodNotAllowed(['GET']);
      const data = await getDashboardData(user, deps);
      return ok(data, 'Dashboard data retrieved');
    }

    // GET /api/analytics
    if (path === '/analytics') {
      if (method !== 'GET') return methodNotAllowed(['GET']);
      const data = await getAnalyticsData(user, query, deps);
      return ok(data, 'Analytics data retrieved');
    }

    // GET /api/agents
    if (path === '/agents') {
      if (method !== 'GET') return methodNotAllowed(['GET']);
      const agents = await listAgents(user, deps);
      return ok({ agents }, 'Agents retrieved');
    }

    // GET /api/customers | POST /api/customers
    if (path === '/customers') {
      if (method === 'GET') {
        const customers = await listCustomers(user, query, deps);
        return ok({ customers }, 'Customers retrieved');
      }
      if (method === 'POST') {
        const body = parseBody(event);
        const customer = await createCustomer(user, body, deps);
        return created({ customer }, 'Customer account created successfully');
      }
      return methodNotAllowed(['GET', 'POST']);
    }

    // GET /api/customers/:id/tickets
    const customerTicketsMatch = path.match(/^\/customers\/([^/]+)\/tickets$/);
    if (customerTicketsMatch) {
      if (method !== 'GET') return methodNotAllowed(['GET']);
      const customerId = decodeURIComponent(customerTicketsMatch[1]);
      const tickets = await getCustomerTickets(user, customerId, deps);
      return ok({ tickets }, 'Customer tickets retrieved');
    }

    // GET /api/customers/:id
    const customerDetailMatch = path.match(/^\/customers\/([^/]+)$/);
    if (customerDetailMatch) {
      if (method !== 'GET') return methodNotAllowed(['GET']);
      const customerId = decodeURIComponent(customerDetailMatch[1]);
      const customer = await getCustomerById(user, customerId, deps);
      return ok({ customer }, 'Customer details retrieved');
    }

    // GET /api/tickets | POST /api/tickets
    if (path === '/tickets') {
      if (method === 'GET') {
        const result = await listTickets(user, query, deps);
        return ok(result, 'Tickets retrieved');
      }
      if (method === 'POST') {
        const body = parseBody(event);
        const ticket = await createTicket(user, body, deps);
        return created({ ticket }, 'Ticket created successfully');
      }
      return methodNotAllowed(['GET', 'POST']);
    }

    // GET /api/tickets/:id/history
    const historyMatch = path.match(/^\/tickets\/([^/]+)\/history$/);
    if (historyMatch) {
      if (method !== 'GET') return methodNotAllowed(['GET']);
      const ticketId = decodeURIComponent(historyMatch[1]);
      const history = await getTicketHistory(user, ticketId, deps);
      return ok({ history }, 'Ticket history retrieved');
    }

    // GET /api/tickets/:id/comments | POST /api/tickets/:id/comments
    const commentsMatch = path.match(/^\/tickets\/([^/]+)\/comments$/);
    if (commentsMatch) {
      const ticketId = decodeURIComponent(commentsMatch[1]);
      if (method === 'GET') {
        const comments = await getTicketComments(user, ticketId, deps);
        return ok({ comments }, 'Ticket comments retrieved');
      }
      if (method === 'POST') {
        const body = parseBody(event);
        const comment = await addTicketComment(user, ticketId, body, deps);
        return created({ comment }, 'Comment added successfully');
      }
      return methodNotAllowed(['GET', 'POST']);
    }

    // GET /api/tickets/:id | PATCH /api/tickets/:id
    const ticketDetailMatch = path.match(/^\/tickets\/([^/]+)$/);
    if (ticketDetailMatch) {
      const ticketId = decodeURIComponent(ticketDetailMatch[1]);
      if (method === 'GET') {
        const ticket = await getTicketById(user, ticketId, deps);
        return ok({ ticket }, 'Ticket retrieved');
      }
      if (method === 'PATCH') {
        const body = parseBody(event);
        const ticket = await updateTicket(user, ticketId, body, deps);
        return ok({ ticket }, 'Ticket updated successfully');
      }
      return methodNotAllowed(['GET', 'PATCH']);
    }

    return notFound(`Endpoint "${path}" was not found.`);
  } catch (err) {
    if (err instanceof AppError) {
      return {
        statusCode: err.statusCode,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store'
        },
        body: JSON.stringify({
          success: false,
          message: err.message
        })
      };
    }

    console.error('Unhandled API error:', err?.message || err);
    return serverError('An unexpected server error occurred. Please try again later.');
  }
}

export async function handler(event) {
  return routeRequest(event);
}
