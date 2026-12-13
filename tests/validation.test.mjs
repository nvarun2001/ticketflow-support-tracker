import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatTicketNumber,
  isValidEmail,
  isValidStatusTransition,
  validateCommentInput,
  validateCreateCustomerInput,
  validateCreateTicketInput,
  validateProfileUpdateInput,
  validateRegisterInput,
  validateUpdateTicketInput
} from '../netlify/lib/validation.mjs';
import { AppError } from '../netlify/lib/response.mjs';

test('formatTicketNumber formats sequential ticket IDs cleanly', () => {
  assert.equal(formatTicketNumber(1), 'TKT-0001');
  assert.equal(formatTicketNumber(42), 'TKT-0042');
  assert.equal(formatTicketNumber(12345), 'TKT-12345');
});

test('isValidEmail accepts valid emails and rejects malformed ones', () => {
  assert.equal(isValidEmail('agent@ticketflow.io'), true);
  assert.equal(isValidEmail('invalid-email'), false);
  assert.equal(isValidEmail('user@domain'), false);
});

test('isValidStatusTransition enforces documented lifecycle transitions', () => {
  assert.equal(isValidStatusTransition('Open', 'In Progress'), true);
  assert.equal(isValidStatusTransition('Open', 'Closed'), false);
  assert.equal(isValidStatusTransition('In Progress', 'Awaiting Customer'), true);
  assert.equal(isValidStatusTransition('In Progress', 'Resolved'), true);
  assert.equal(isValidStatusTransition('Awaiting Customer', 'In Progress'), true);
  assert.equal(isValidStatusTransition('Resolved', 'In Progress'), true);
  assert.equal(isValidStatusTransition('Resolved', 'Closed'), true);
  assert.equal(isValidStatusTransition('Closed', 'Open'), false);
  assert.equal(isValidStatusTransition('Closed', 'In Progress'), false);
});

test('validateCreateTicketInput trims strings and rejects missing required fields', () => {
  const clean = validateCreateTicketInput({
    title: '  Billing invoice issue  ',
    description: '  Cannot export PDF for April invoice.  ',
    category: 'Billing',
    priority: 'High',
    customerId: 'cust_1'
  });

  assert.equal(clean.title, 'Billing invoice issue');
  assert.equal(clean.status, 'Open');
  assert.equal(clean.assignedAgentId, null);

  assert.throws(
    () =>
      validateCreateTicketInput({
        title: 'Hi',
        description: 'Valid description',
        category: 'Billing',
        priority: 'Low',
        customerId: 'cust_1'
      }),
    AppError
  );
});

test('validateUpdateTicketInput whitelists updatable fields only', () => {
  assert.throws(
    () => validateUpdateTicketInput({ customerId: 'hijack', status: 'In Progress' }),
    AppError
  );
  assert.throws(() => validateUpdateTicketInput({ ticketNumber: 'TKT-9999' }), AppError);

  const updates = validateUpdateTicketInput({
    priority: 'Urgent',
    assignedAgentId: ''
  });
  assert.equal(updates.priority, 'Urgent');
  assert.equal(updates.assignedAgentId, null);
});

test('validateProfileUpdateInput blocks role escalation attempts', () => {
  assert.throws(() => validateProfileUpdateInput({ name: 'Eve', role: 'agent' }), AppError);
  const ok = validateProfileUpdateInput({ name: '  Ranjith Kumar  ' });
  assert.equal(ok.name, 'Ranjith Kumar');
});

test('validateRegisterInput enforces customer-only registration without role field', () => {
  assert.throws(() => validateRegisterInput({ name: 'Mallory', role: 'agent' }), AppError);
  assert.throws(() => validateRegisterInput({ name: 'A' }), AppError);
  assert.equal(validateRegisterInput({ name: '  Neha Kapoor ' }).name, 'Neha Kapoor');
});

test('validateCreateCustomerInput normalizes email', () => {
  const res = validateCreateCustomerInput({
    name: '  Sofia Fernandez ',
    email: ' SOFIA@Example.COM '
  });
  assert.equal(res.name, 'Sofia Fernandez');
  assert.equal(res.email, 'sofia@example.com');
});

test('validateCommentInput rejects empty comments', () => {
  assert.throws(() => validateCommentInput({ content: '   ' }), AppError);
  assert.equal(validateCommentInput({ content: '  Investigating now. ' }).content, 'Investigating now.');
});
