import test from 'node:test';
import assert from 'node:assert/strict';
import { routeRequest } from '../netlify/functions/api.mjs';
import { MockAuth, MockFieldValue, MockFirestore } from './mock-firebase.mjs';

test('Search, combined filters, priority sorting, and pagination work across entire authorized result set', async () => {
  const db = new MockFirestore();
  const auth = new MockAuth({
    'agent-token': { uid: 'agent_1', email: 'agent1@ticketflow.test', name: 'Agent One' }
  });

  await db.collection('users').doc('agent_1').set({
    uid: 'agent_1',
    name: 'Agent One',
    email: 'agent1@ticketflow.test',
    role: 'agent',
    createdAt: new Date(),
    updatedAt: new Date()
  });

  await db.collection('users').doc('cust_1').set({
    uid: 'cust_1',
    name: 'Aarav Patel',
    email: 'aarav@example.com',
    role: 'customer',
    createdAt: new Date(),
    updatedAt: new Date()
  });

  const deps = { db, auth, FieldValue: MockFieldValue };

  const specs = [
    { title: 'Alpha invoice', category: 'Billing', priority: 'Low', assignedAgentId: 'agent_1' },
    { title: 'Beta invoice', category: 'Billing', priority: 'Urgent', assignedAgentId: null },
    { title: 'Gamma invoice', category: 'Billing', priority: 'High', assignedAgentId: 'agent_1' },
    { title: 'Delta crash', category: 'Technical', priority: 'Urgent', assignedAgentId: 'agent_1' },
    { title: 'Epsilon billing query', category: 'Billing', priority: 'Medium', assignedAgentId: null }
  ];

  for (const s of specs) {
    const res = await routeRequest(
      {
        httpMethod: 'POST',
        path: '/api/tickets',
        headers: { Authorization: 'Bearer agent-token' },
        body: JSON.stringify({
          title: s.title,
          description: 'Detailed reproduction notes for testing.',
          category: s.category,
          priority: s.priority,
          customerId: 'cust_1',
          assignedAgentId: s.assignedAgentId
        })
      },
      deps
    );
    assert.equal(res.statusCode, 201);
  }

  // Filter Billing + search "invoice" + sort priority
  const filteredRes = await routeRequest(
    {
      httpMethod: 'GET',
      path: '/api/tickets',
      headers: { Authorization: 'Bearer agent-token' },
      queryStringParameters: {
        category: 'Billing',
        search: 'invoice',
        sort: 'priority',
        page: '1',
        limit: '10'
      }
    },
    deps
  );

  assert.equal(filteredRes.statusCode, 200);
  const body = JSON.parse(filteredRes.body);
  assert.equal(body.data.pagination.total, 3);
  assert.deepEqual(
    body.data.items.map((t) => t.priority),
    ['Urgent', 'High', 'Low']
  );

  // Filter unassigned tickets
  const unassignedRes = await routeRequest(
    {
      httpMethod: 'GET',
      path: '/api/tickets',
      headers: { Authorization: 'Bearer agent-token' },
      queryStringParameters: {
        assignedAgentId: 'unassigned'
      }
    },
    deps
  );
  assert.equal(JSON.parse(unassignedRes.body).data.pagination.total, 2);

  // Search by ticket number
  const byNumberRes = await routeRequest(
    {
      httpMethod: 'GET',
      path: '/api/tickets',
      headers: { Authorization: 'Bearer agent-token' },
      queryStringParameters: {
        search: 'TKT-0004'
      }
    },
    deps
  );
  const byNumberBody = JSON.parse(byNumberRes.body);
  assert.equal(byNumberBody.data.pagination.total, 1);
  assert.equal(byNumberBody.data.items[0].title, 'Delta crash');
});
