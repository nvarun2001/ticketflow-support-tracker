import 'dotenv/config';
import { getAdminAuth, getAdminDb, Timestamp } from '../netlify/lib/firebase-admin.mjs';
import { formatTicketNumber } from '../netlify/lib/validation.mjs';

const AGENT_PASSWORD = process.env.SEED_AGENT_PASSWORD;
const CUSTOMER_PASSWORD = process.env.SEED_CUSTOMER_PASSWORD;

if (!AGENT_PASSWORD || !CUSTOMER_PASSWORD) {
  console.error(
    'Error: SEED_AGENT_PASSWORD and SEED_CUSTOMER_PASSWORD environment variables are required.\n' +
      'Set them in your local .env file before running "npm run seed".'
  );
  process.exit(1);
}

const DEMO_USERS = [
  {
    key: 'agent1',
    name: 'Ranjith Kumar',
    email: 'ranjith.agent@ticketflow.demo',
    role: 'agent',
    password: AGENT_PASSWORD
  },
  {
    key: 'agent2',
    name: 'Meera Krishnan',
    email: 'meera.agent@ticketflow.demo',
    role: 'agent',
    password: AGENT_PASSWORD
  },
  {
    key: 'customer1',
    name: 'Aarav Patel',
    email: 'aarav.customer@ticketflow.demo',
    role: 'customer',
    password: CUSTOMER_PASSWORD
  },
  {
    key: 'customer2',
    name: 'Sofia Fernandez',
    email: 'sofia.customer@ticketflow.demo',
    role: 'customer',
    password: CUSTOMER_PASSWORD
  },
  {
    key: 'customer3',
    name: 'Daniel Brooks',
    email: 'daniel.customer@ticketflow.demo',
    role: 'customer',
    password: CUSTOMER_PASSWORD
  }
];

function daysAgoTimestamp(daysAgo, extraHours = 0) {
  const date = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000 + extraHours * 60 * 60 * 1000);
  return Timestamp.fromDate(date);
}

async function ensureUser(auth, db, userSpec) {
  let authUser;
  try {
    authUser = await auth.getUserByEmail(userSpec.email);
  } catch (err) {
    if (err?.code === 'auth/user-not-found') {
      authUser = await auth.createUser({
        email: userSpec.email,
        password: userSpec.password,
        displayName: userSpec.name,
        emailVerified: true
      });
      console.log(`Created Auth user: ${userSpec.email} (${userSpec.role})`);
    } else {
      throw err;
    }
  }

  const userRef = db.collection('users').doc(authUser.uid);
  const userSnap = await userRef.get();
  const now = Timestamp.now();

  if (!userSnap.exists) {
    await userRef.set({
      uid: authUser.uid,
      name: userSpec.name,
      email: userSpec.email,
      role: userSpec.role,
      createdAt: daysAgoTimestamp(45),
      updatedAt: now
    });
  } else {
    await userRef.set(
      {
        uid: authUser.uid,
        name: userSpec.name,
        email: userSpec.email,
        role: userSpec.role,
        updatedAt: now
      },
      { merge: true }
    );
  }

  return {
    uid: authUser.uid,
    name: userSpec.name,
    email: userSpec.email,
    role: userSpec.role
  };
}

function buildSampleTickets(usersByKey) {
  const a1 = usersByKey.agent1;
  const a2 = usersByKey.agent2;
  const c1 = usersByKey.customer1;
  const c2 = usersByKey.customer2;
  const c3 = usersByKey.customer3;

  return [
    {
      num: 1,
      title: 'Duplicate charge appeared on April workspace invoice',
      description:
        'Customer noticed two identical charges of $149 on their corporate card statement for April billing cycle.',
      customer: c1,
      priority: 'Urgent',
      status: 'In Progress',
      category: 'Billing',
      assignedAgent: a1,
      createdBy: a1,
      daysAgo: 18,
      history: ['Open', 'In Progress'],
      comments: [
        {
          author: a1,
          content: 'Verified the duplicate transaction ID in our billing gateway and initiated a refund check.',
          hoursAfterCreate: 2
        }
      ]
    },
    {
      num: 2,
      title: 'SSO SAML login returning 403 error for new hires',
      description:
        'Newly provisioned team members receive an HTTP 403 response after Okta redirects back to the workspace.',
      customer: c2,
      priority: 'High',
      status: 'Awaiting Customer',
      category: 'Technical',
      assignedAgent: a2,
      createdBy: a2,
      daysAgo: 16,
      history: ['Open', 'In Progress', 'Awaiting Customer'],
      comments: [
        {
          author: a2,
          content: 'Please share the updated IdP metadata XML so we can verify the attribute mapping.',
          hoursAfterCreate: 4
        }
      ]
    },
    {
      num: 3,
      title: 'Unable to download PDF receipts from billing history',
      description:
        'Clicking the Download PDF button on the March receipt opens a blank tab in Safari 17.',
      customer: c3,
      priority: 'Medium',
      status: 'Resolved',
      category: 'Billing',
      assignedAgent: a1,
      createdBy: a1,
      daysAgo: 15,
      history: ['Open', 'In Progress', 'Resolved'],
      comments: [
        {
          author: a1,
          content: 'Updated Content-Disposition headers on invoice downloads. Confirmed working in Safari.',
          hoursAfterCreate: 6
        }
      ]
    },
    {
      num: 4,
      title: 'Request to update primary billing contact email',
      description:
        'Finance department changed their shared mailbox and needs invoices routed to ap@company.example.',
      customer: c1,
      priority: 'Low',
      status: 'Closed',
      category: 'Account',
      assignedAgent: a2,
      createdBy: a1,
      daysAgo: 14,
      history: ['Open', 'In Progress', 'Resolved', 'Closed'],
      comments: [
        {
          author: a2,
          content: 'Updated billing contact details and verified next invoice delivery.',
          hoursAfterCreate: 3
        }
      ]
    },
    {
      num: 5,
      title: 'Webhook delivery retries timing out after 5 seconds',
      description:
        'Our webhook endpoint receives intermittent timeout errors when processing large batch payloads.',
      customer: c2,
      priority: 'High',
      status: 'Open',
      category: 'Technical',
      assignedAgent: null,
      createdBy: a1,
      daysAgo: 12,
      history: ['Open'],
      comments: []
    },
    {
      num: 6,
      title: 'Two-factor authentication recovery code needed',
      description:
        'User replaced their mobile device and needs guidance resetting authenticator app access.',
      customer: c3,
      priority: 'High',
      status: 'In Progress',
      category: 'Account',
      assignedAgent: a1,
      createdBy: a2,
      daysAgo: 11,
      history: ['Open', 'In Progress'],
      comments: [
        {
          author: a1,
          content: 'Identity verification check initiated. Waiting for confirmation of account security details.',
          hoursAfterCreate: 1
        }
      ]
    },
    {
      num: 7,
      title: 'CSV export truncates multi-line ticket notes',
      description:
        'Exporting monthly reports produces broken rows when comments contain line breaks.',
      customer: c1,
      priority: 'Medium',
      status: 'Resolved',
      category: 'Technical',
      assignedAgent: a2,
      createdBy: a2,
      daysAgo: 10,
      history: ['Open', 'In Progress', 'Resolved'],
      comments: [
        {
          author: a2,
          content: 'Escaped newline characters inside RFC-4180 quoted CSV fields. Fix deployed.',
          hoursAfterCreate: 8
        }
      ]
    },
    {
      num: 8,
      title: 'Clarification on annual plan seat prorating',
      description:
        'Customer plans to add 12 seats mid-cycle and asked how prorated charges are calculated.',
      customer: c2,
      priority: 'Low',
      status: 'Closed',
      category: 'Billing',
      assignedAgent: a1,
      createdBy: a1,
      daysAgo: 9,
      history: ['Open', 'In Progress', 'Awaiting Customer', 'Resolved', 'Closed'],
      comments: [
        {
          author: a1,
          content: 'Shared a breakdown of daily prorating calculations for the remaining 7 months.',
          hoursAfterCreate: 2
        }
      ]
    },
    {
      num: 9,
      title: 'API rate limit exceeded during nightly sync job',
      description:
        'Integration script hit 429 Too Many Requests around 02:00 UTC during scheduled sync.',
      customer: c3,
      priority: 'Urgent',
      status: 'In Progress',
      category: 'Technical',
      assignedAgent: a2,
      createdBy: a2,
      daysAgo: 8,
      history: ['Open', 'In Progress'],
      comments: [
        {
          author: a2,
          content: 'Reviewed request logs and recommended batching endpoints with exponential backoff.',
          hoursAfterCreate: 3
        }
      ]
    },
    {
      num: 10,
      title: 'General onboarding checklist for new regional branch',
      description:
        'Customer is launching a European branch and requested best-practice setup documentation.',
      customer: c1,
      priority: 'Low',
      status: 'Resolved',
      category: 'General',
      assignedAgent: a1,
      createdBy: a1,
      daysAgo: 7,
      history: ['Open', 'In Progress', 'Resolved'],
      comments: [
        {
          author: a1,
          content: 'Sent the regional onboarding guide and timezone configuration notes.',
          hoursAfterCreate: 4
        }
      ]
    },
    {
      num: 11,
      title: 'Cannot invite external contractor to read-only portal',
      description:
        'Invite form returns a validation error when using a subdomain email address.',
      customer: c2,
      priority: 'Medium',
      status: 'Open',
      category: 'Account',
      assignedAgent: null,
      createdBy: a1,
      daysAgo: 6,
      history: ['Open'],
      comments: []
    },
    {
      num: 12,
      title: 'VAT registration number missing from generated invoice',
      description:
        'Customer added their EU VAT ID in settings, but the latest PDF still omits the tax identifier.',
      customer: c3,
      priority: 'Medium',
      status: 'Awaiting Customer',
      category: 'Billing',
      assignedAgent: a1,
      createdBy: a1,
      daysAgo: 5,
      history: ['Open', 'In Progress', 'Awaiting Customer'],
      comments: [
        {
          author: a1,
          content: 'Regenerated the invoice template. Please confirm the VAT number now appears correctly.',
          hoursAfterCreate: 5
        }
      ]
    },
    {
      num: 13,
      title: 'Mobile Safari layout clipping on analytics date picker',
      description:
        'Customer reported minor overlap on 320px viewport when switching between report ranges.',
      customer: c1,
      priority: 'Low',
      status: 'Closed',
      category: 'Technical',
      assignedAgent: a2,
      createdBy: a2,
      daysAgo: 4,
      history: ['Open', 'In Progress', 'Resolved', 'Closed'],
      comments: [
        {
          author: a2,
          content: 'Applied responsive wrapping on small viewports and verified on iOS Safari.',
          hoursAfterCreate: 3
        }
      ]
    },
    {
      num: 14,
      title: 'Request for SOC 2 Type II compliance summary',
      description:
        'Procurement team requires our latest security attestation package for annual vendor review.',
      customer: c2,
      priority: 'Medium',
      status: 'Resolved',
      category: 'General',
      assignedAgent: a2,
      createdBy: a1,
      daysAgo: 3,
      history: ['Open', 'In Progress', 'Resolved'],
      comments: [
        {
          author: a2,
          content: 'Provided the current security compliance package and NDA-covered report link.',
          hoursAfterCreate: 2
        }
      ]
    },
    {
      num: 15,
      title: 'Scheduled maintenance notification preferences',
      description:
        'Customer wants maintenance alerts routed to their DevOps Slack email alias.',
      customer: c3,
      priority: 'Low',
      status: 'Open',
      category: 'General',
      assignedAgent: a1,
      createdBy: a1,
      daysAgo: 2,
      history: ['Open'],
      comments: []
    },
    {
      num: 16,
      title: 'Password reset link expired immediately upon click',
      description:
        'Corporate email security scanner appears to pre-fetch single-use reset URLs.',
      customer: c1,
      priority: 'High',
      status: 'In Progress',
      category: 'Account',
      assignedAgent: a2,
      createdBy: a2,
      daysAgo: 2,
      history: ['Open', 'In Progress'],
      comments: [
        {
          author: a2,
          content: 'Investigating email link-prefetch behavior and preparing an updated verification link.',
          hoursAfterCreate: 1
        }
      ]
    },
    {
      num: 17,
      title: 'Production webhook signature verification failing',
      description:
        'HMAC-SHA256 signature mismatch after rotating signing secret in staging.',
      customer: c2,
      priority: 'Urgent',
      status: 'Open',
      category: 'Technical',
      assignedAgent: null,
      createdBy: a1,
      daysAgo: 1,
      history: ['Open'],
      comments: []
    },
    {
      num: 18,
      title: 'Question regarding data retention policy for closed tickets',
      description:
        'Legal team asked how long resolved and closed ticket histories remain archived.',
      customer: c3,
      priority: 'Low',
      status: 'Awaiting Customer',
      category: 'General',
      assignedAgent: a1,
      createdBy: a1,
      daysAgo: 0,
      history: ['Open', 'In Progress', 'Awaiting Customer'],
      comments: [
        {
          author: a1,
          content: 'Shared our standard retention schedule. Let us know if you need custom archival terms.',
          hoursAfterCreate: 1
        }
      ]
    }
  ];
}

async function runSeed() {
  const auth = getAdminAuth();
  const db = getAdminDb();

  console.log('Seeding TicketFlow users...');
  const usersByKey = {};
  for (const spec of DEMO_USERS) {
    usersByKey[spec.key] = await ensureUser(auth, db, spec);
  }

  const tickets = buildSampleTickets(usersByKey);
  let createdCount = 0;

  for (const spec of tickets) {
    const docId = `seed-tkt-${String(spec.num).padStart(4, '0')}`;
    const ticketRef = db.collection('tickets').doc(docId);
    const existing = await ticketRef.get();

    if (existing.exists) {
      continue;
    }

    const createdAt = daysAgoTimestamp(spec.daysAgo);
    const lastOffsetHours = spec.history.length * 2;
    const updatedAt = daysAgoTimestamp(spec.daysAgo, lastOffsetHours);
    const resolvedAt =
      spec.status === 'Resolved' || spec.status === 'Closed'
        ? daysAgoTimestamp(spec.daysAgo, lastOffsetHours)
        : null;
    const closedAt =
      spec.status === 'Closed' ? daysAgoTimestamp(spec.daysAgo, lastOffsetHours + 1) : null;

    const batch = db.batch();
    batch.set(ticketRef, {
      ticketNumber: formatTicketNumber(spec.num),
      title: spec.title,
      description: spec.description,
      customerId: spec.customer.uid,
      customerName: spec.customer.name,
      customerEmail: spec.customer.email,
      priority: spec.priority,
      status: spec.status,
      category: spec.category,
      assignedAgentId: spec.assignedAgent ? spec.assignedAgent.uid : null,
      assignedAgentName: spec.assignedAgent ? spec.assignedAgent.name : null,
      createdBy: spec.createdBy.uid,
      createdByName: spec.createdBy.name,
      createdAt,
      updatedAt,
      resolvedAt,
      closedAt
    });

    // History entries
    for (let i = 0; i < spec.history.length; i += 1) {
      const historyRef = ticketRef.collection('history').doc(`seed-hist-${i + 1}`);
      const actor = spec.assignedAgent || spec.createdBy;
      batch.set(historyRef, {
        oldStatus: i === 0 ? null : spec.history[i - 1],
        newStatus: spec.history[i],
        changedBy: actor.uid,
        changedByName: actor.name,
        timestamp: daysAgoTimestamp(spec.daysAgo, i * 2)
      });
    }

    // Comments
    for (let j = 0; j < spec.comments.length; j += 1) {
      const c = spec.comments[j];
      const commentRef = ticketRef.collection('comments').doc(`seed-comment-${j + 1}`);
      batch.set(commentRef, {
        authorId: c.author.uid,
        authorName: c.author.name,
        authorRole: c.author.role,
        content: c.content,
        createdAt: daysAgoTimestamp(spec.daysAgo, c.hoursAfterCreate)
      });
    }

    await batch.commit();
    createdCount += 1;
  }

  // Ensure counters/tickets reflects at least the seeded ticket count
  const counterRef = db.collection('counters').doc('tickets');
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(counterRef);
    const current = snap.exists ? Number(snap.data().lastTicketNumber || 0) : 0;
    if (current < tickets.length) {
      tx.set(counterRef, { lastTicketNumber: tickets.length }, { merge: true });
    }
  });

  console.log(`Seed complete. Created ${createdCount} new sample tickets (skipped ${tickets.length - createdCount} existing).`);
  console.log('\nDemo Accounts:');
  for (const spec of DEMO_USERS) {
    console.log(`  - [${spec.role.toUpperCase()}] ${spec.email} (${spec.name})`);
  }
}

runSeed()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
