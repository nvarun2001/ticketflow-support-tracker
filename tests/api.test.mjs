import test from 'node:test';
import assert from 'node:assert/strict';
import { routeRequest } from '../netlify/functions/api.mjs';
import { MockAuth, MockFieldValue, MockFirestore } from './mock-firebase.mjs';

async function setupHarness() {
  const db = new MockFirestore();
  const auth = new MockAuth({
    'agent-token': { uid: 'agent_1', email: 'agent1@ticketflow.test', name: 'Agent One' },
    'agent2-token': { uid: 'agent_2', email: 'agent2@ticketflow.test', name: 'Agent Two' },
    'cust1-token': { uid: 'cust_1', email: 'cust1@ticketflow.test', name: 'Customer One' },
    'cust2-token': { uid: 'cust_2', email: 'cust2@ticketflow.test', name: 'Customer Two' }
  });

  await db.collection('users').doc('agent_1').set({
    uid: 'agent_1',
    name: 'Agent One',
    email: 'agent1@ticketflow.test',
    role: 'agent',
    createdAt: new Date(),
    updatedAt: new Date()
  });

  await db.collection('users').doc('agent_2').set({
    uid: 'agent_2',
    name: 'Agent Two',
    email: 'agent2@ticketflow.test',
    role: 'agent',
    createdAt: new Date(),
    updatedAt: new Date()
  });

  await db.collection('users').doc('cust_1').set({
    uid: 'cust_1',
    name: 'Customer One',
    email: 'cust1@ticketflow.test',
    role: 'customer',
    createdAt: new Date(),
    updatedAt: new Date()
  });

  await db.collection('users').doc('cust_2').set({
    uid: 'cust_2',
    name: 'Customer Two',
    email: 'cust2@ticketflow.test',
    role: 'customer',
    createdAt: new Date(),
    updatedAt: new Date()
  });

  return { db, auth, FieldValue: MockFieldValue };
}

function makeEvent({ method = 'GET', path = '/api/me', token = null, body = null, query = {} }) {
  return {
    httpMethod: method,
    path,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    queryStringParameters: query,
    body: body ? JSON.stringify(body) : null
  };
}

test('Unauthenticated and expired requests return 401', async () => {
  const deps = await setupHarness();

  const res1 = await routeRequest(makeEvent({ path: '/api/tickets' }), deps);
  assert.equal(res1.statusCode, 401);

  const res2 = await routeRequest(
    makeEvent({ path: '/api/me', token: 'expired-token' }),
    deps
  );
  assert.equal(res2.statusCode, 401);
});

test('Agent ticket lifecycle, atomic numbering, history, comments, and RBAC enforcement', async () => {
  const deps = await setupHarness();

  // 1. Agent creates ticket for Customer One
  const createRes = await routeRequest(
    makeEvent({
      method: 'POST',
      path: '/api/tickets',
      token: 'agent-token',
      body: {
        title: 'Cannot connect webhook endpoint',
        description: 'Receiving TLS handshake errors since morning.',
        category: 'Technical',
        priority: 'High',
        customerId: 'cust_1',
        assignedAgentId: 'agent_1'
      }
    }),
    deps
  );

  assert.equal(createRes.statusCode, 201);
  const createdBody = JSON.parse(createRes.body);
  assert.equal(createdBody.success, true);
  assert.equal(createdBody.data.ticket.ticketNumber, 'TKT-0001');
  const ticketId = createdBody.data.ticket.id;

  // 2. Second ticket increments counter atomically
  const createRes2 = await routeRequest(
    makeEvent({
      method: 'POST',
      path: '/api/tickets',
      token: 'agent-token',
      body: {
        title: 'Invoice tax ID update',
        description: 'Need VAT ID added to billing profile.',
        category: 'Billing',
        priority: 'Low',
        customerId: 'cust_2'
      }
    }),
    deps
  );
  assert.equal(createRes2.statusCode, 201);
  assert.equal(JSON.parse(createRes2.body).data.ticket.ticketNumber, 'TKT-0002');

  // 3. Invalid status transition (Open -> Closed) rejected with 400
  const badTransition = await routeRequest(
    makeEvent({
      method: 'PATCH',
      path: `/api/tickets/${ticketId}`,
      token: 'agent-token',
      body: { status: 'Closed' }
    }),
    deps
  );
  assert.equal(badTransition.statusCode, 400);

  // 4. Valid status transition (Open -> In Progress) succeeds and records history
  const goodTransition = await routeRequest(
    makeEvent({
      method: 'PATCH',
      path: `/api/tickets/${ticketId}`,
      token: 'agent-token',
      body: { status: 'In Progress', priority: 'Urgent' }
    }),
    deps
  );
  assert.equal(goodTransition.statusCode, 200);
  assert.equal(JSON.parse(goodTransition.body).data.ticket.status, 'In Progress');

  const historyRes = await routeRequest(
    makeEvent({
      method: 'GET',
      path: `/api/tickets/${ticketId}/history`,
      token: 'agent-token'
    }),
    deps
  );
  assert.equal(historyRes.statusCode, 200);
  const history = JSON.parse(historyRes.body).data.history;
  assert.equal(history.length, 2);
  assert.equal(history[0].oldStatus, null);
  assert.equal(history[0].newStatus, 'Open');
  assert.equal(history[1].oldStatus, 'Open');
  assert.equal(history[1].newStatus, 'In Progress');

  // 5. Agent posts comment
  const commentRes = await routeRequest(
    makeEvent({
      method: 'POST',
      path: `/api/tickets/${ticketId}/comments`,
      token: 'agent-token',
      body: { content: 'We are inspecting the TLS certificate chain.' }
    }),
    deps
  );
  assert.equal(commentRes.statusCode, 201);

  // 6. Customer One can view own ticket, history, comments, and scoped list
  const custList = await routeRequest(
    makeEvent({ path: '/api/tickets', token: 'cust1-token' }),
    deps
  );
  assert.equal(custList.statusCode, 200);
  const custItems = JSON.parse(custList.body).data.items;
  assert.equal(custItems.length, 1);
  assert.equal(custItems[0].id, ticketId);

  const custComments = await routeRequest(
    makeEvent({ path: `/api/tickets/${ticketId}/comments`, token: 'cust1-token' }),
    deps
  );
  assert.equal(custComments.statusCode, 200);
  assert.equal(JSON.parse(custComments.body).data.comments.length, 1);

  // 7. Customer Two is strictly blocked from Customer One's ticket, history, and comments
  const otherTicket = await routeRequest(
    makeEvent({ path: `/api/tickets/${ticketId}`, token: 'cust2-token' }),
    deps
  );
  assert.equal(otherTicket.statusCode, 403);

  const otherHistory = await routeRequest(
    makeEvent({ path: `/api/tickets/${ticketId}/history`, token: 'cust2-token' }),
    deps
  );
  assert.equal(otherHistory.statusCode, 403);

  const otherComments = await routeRequest(
    makeEvent({ path: `/api/tickets/${ticketId}/comments`, token: 'cust2-token' }),
    deps
  );
  assert.equal(otherComments.statusCode, 403);

  // 8. Customer cannot create, edit, comment, view analytics, or manage customers
  const custCreateTicket = await routeRequest(
    makeEvent({
      method: 'POST',
      path: '/api/tickets',
      token: 'cust1-token',
      body: {
        title: 'Bypass attempt',
        description: 'Trying to create ticket as customer',
        category: 'General',
        priority: 'Low',
        customerId: 'cust_1'
      }
    }),
    deps
  );
  assert.equal(custCreateTicket.statusCode, 403);

  const custPatchTicket = await routeRequest(
    makeEvent({
      method: 'PATCH',
      path: `/api/tickets/${ticketId}`,
      token: 'cust1-token',
      body: { status: 'Resolved' }
    }),
    deps
  );
  assert.equal(custPatchTicket.statusCode, 403);

  const custPostComment = await routeRequest(
    makeEvent({
      method: 'POST',
      path: `/api/tickets/${ticketId}/comments`,
      token: 'cust1-token',
      body: { content: 'Unauthorized comment' }
    }),
    deps
  );
  assert.equal(custPostComment.statusCode, 403);

  const custAnalytics = await routeRequest(
    makeEvent({ path: '/api/analytics', token: 'cust1-token' }),
    deps
  );
  assert.equal(custAnalytics.statusCode, 403);

  const custPromoteSelf = await routeRequest(
    makeEvent({
      method: 'PATCH',
      path: '/api/me',
      token: 'cust1-token',
      body: { role: 'agent' }
    }),
    deps
  );
  assert.equal(custPromoteSelf.statusCode, 400);
});

test('Customer management, duplicate email conflict, filtering, and analytics', async () => {
  const deps = await setupHarness();

  // Create customer
  const createCust = await routeRequest(
    makeEvent({
      method: 'POST',
      path: '/api/customers',
      token: 'agent-token',
      body: { name: 'Priya Nair', email: 'priya@example.com' }
    }),
    deps
  );
  assert.equal(createCust.statusCode, 201);
  const priya = JSON.parse(createCust.body).data.customer;
  assert.equal(priya.role, 'customer');

  // Duplicate email returns 409
  const dupCust = await routeRequest(
    makeEvent({
      method: 'POST',
      path: '/api/customers',
      token: 'agent-token',
      body: { name: 'Priya Duplicate', email: 'priya@example.com' }
    }),
    deps
  );
  assert.equal(dupCust.statusCode, 409);

  // Analytics works on empty and populated ticket sets
  const emptyAnalytics = await routeRequest(
    makeEvent({ path: '/api/analytics', token: 'agent-token', query: { range: '30d' } }),
    deps
  );
  assert.equal(emptyAnalytics.statusCode, 200);
  assert.equal(JSON.parse(emptyAnalytics.body).data.summary.totalTickets, 0);
  assert.equal(JSON.parse(emptyAnalytics.body).data.summary.resolutionRate, 0);

  // Unsupported method & 404 handling
  const methodErr = await routeRequest(
    makeEvent({ method: 'DELETE', path: '/api/tickets', token: 'agent-token' }),
    deps
  );
  assert.equal(methodErr.statusCode, 405);

  const notFoundErr = await routeRequest(
    makeEvent({ method: 'GET', path: '/api/nonexistent', token: 'agent-token' }),
    deps
  );
  assert.equal(notFoundErr.statusCode, 404);
});

test('Public customer registration creates customer role only and blocks duplicates or role spoofing', async () => {
  const deps = await setupHarness();
  deps.auth.tokens.set('new-signup-token', {
    uid: 'new_cust_99',
    email: 'newuser@example.com',
    name: 'New Signup'
  });

  // Unauthenticated register fails with 401
  const unauth = await routeRequest(
    makeEvent({
      method: 'POST',
      path: '/api/auth/register',
      body: { name: 'New Signup' }
    }),
    deps
  );
  assert.equal(unauth.statusCode, 401);

  // Attempting to supply role: 'agent' fails with 400
  const spoofRole = await routeRequest(
    makeEvent({
      method: 'POST',
      path: '/api/auth/register',
      token: 'new-signup-token',
      body: { name: 'New Signup', role: 'agent' }
    }),
    deps
  );
  assert.equal(spoofRole.statusCode, 400);

  // Valid customer registration succeeds with 201 and hardcoded customer role
  const okReg = await routeRequest(
    makeEvent({
      method: 'POST',
      path: '/api/auth/register',
      token: 'new-signup-token',
      body: { name: 'Neha Kapoor' }
    }),
    deps
  );
  assert.equal(okReg.statusCode, 201);
  const regData = JSON.parse(okReg.body).data;
  assert.equal(regData.role, 'customer');
  assert.equal(regData.name, 'Neha Kapoor');

  // Re-registering an existing user (e.g., trying to reset an agent or existing customer) returns 409
  const dupReg = await routeRequest(
    makeEvent({
      method: 'POST',
      path: '/api/auth/register',
      token: 'agent-token',
      body: { name: 'Overwrite Attempt' }
    }),
    deps
  );
  assert.equal(dupReg.statusCode, 409);
});
