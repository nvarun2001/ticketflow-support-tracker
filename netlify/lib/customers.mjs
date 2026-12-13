import { FieldValue, getAdminAuth, getAdminDb } from './firebase-admin.mjs';
import { requireAgent } from './auth-middleware.mjs';
import { AppError } from './response.mjs';
import { serializeTicket } from './tickets.mjs';
import { serializeTimestamp, validateCreateCustomerInput } from './validation.mjs';

function getServices(deps = {}) {
  return {
    db: deps.db || getAdminDb(),
    auth: deps.auth || getAdminAuth(),
    FV: deps.FieldValue || FieldValue
  };
}

export async function listCustomers(user, query = {}, deps = {}) {
  requireAgent(user);
  const { db } = getServices(deps);

  const [customersSnap, ticketsSnap] = await Promise.all([
    db.collection('users').where('role', '==', 'customer').get(),
    db.collection('tickets').get()
  ]);

  const statsMap = new Map();
  for (const doc of ticketsSnap.docs) {
    const t = doc.data();
    if (!t.customerId) continue;
    const entry = statsMap.get(t.customerId) || { totalTickets: 0, activeTickets: 0 };
    entry.totalTickets += 1;
    if (t.status !== 'Resolved' && t.status !== 'Closed') {
      entry.activeTickets += 1;
    }
    statsMap.set(t.customerId, entry);
  }

  let customers = customersSnap.docs.map((doc) => {
    const data = doc.data();
    const counts = statsMap.get(doc.id) || { totalTickets: 0, activeTickets: 0 };
    return {
      uid: doc.id,
      name: data.name,
      email: data.email,
      role: data.role,
      totalTickets: counts.totalTickets,
      activeTickets: counts.activeTickets,
      createdAt: serializeTimestamp(data.createdAt),
      updatedAt: serializeTimestamp(data.updatedAt)
    };
  });

  const search = query.search ? String(query.search).trim().toLowerCase() : '';
  if (search) {
    customers = customers.filter(
      (c) =>
        (c.name && c.name.toLowerCase().includes(search)) ||
        (c.email && c.email.toLowerCase().includes(search))
    );
  }

  customers.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  return customers;
}

export async function createCustomer(user, body, deps = {}) {
  requireAgent(user);
  const { name, email } = validateCreateCustomerInput(body);
  const { db, auth, FV } = getServices(deps);

  // Check if user already exists in Firestore or Firebase Auth
  const existingFirestore = await db
    .collection('users')
    .where('email', '==', email)
    .limit(1)
    .get();

  if (!existingFirestore.empty) {
    throw new AppError(409, 'A user with this email address already exists.');
  }

  let authUser;
  try {
    await auth.getUserByEmail(email);
    throw new AppError(409, 'A user with this email address already exists in authentication.');
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err?.code !== 'auth/user-not-found') {
      throw new AppError(500, 'Unable to verify customer email uniqueness.');
    }
  }

  try {
    authUser = await auth.createUser({
      email,
      displayName: name,
      emailVerified: false
    });
  } catch (err) {
    if (err?.code === 'auth/email-already-exists') {
      throw new AppError(409, 'A user with this email address already exists.');
    }
    throw new AppError(500, 'Failed to create customer authentication account.');
  }

  const now = FV.serverTimestamp();
  const userDoc = {
    uid: authUser.uid,
    name,
    email,
    role: 'customer',
    createdAt: now,
    updatedAt: now
  };

  try {
    await db.collection('users').doc(authUser.uid).set(userDoc);
  } catch (err) {
    // Rollback auth user if Firestore write fails to prevent orphan auth accounts
    await auth.deleteUser(authUser.uid).catch(() => {});
    throw new AppError(500, 'Failed to persist customer profile.');
  }

  const isoNow = new Date().toISOString();
  return {
    uid: authUser.uid,
    name,
    email,
    role: 'customer',
    totalTickets: 0,
    activeTickets: 0,
    createdAt: isoNow,
    updatedAt: isoNow,
    passwordSetupMode: 'firebase-reset-email'
  };
}

export async function getCustomerById(user, customerId, deps = {}) {
  requireAgent(user);
  if (!customerId) {
    throw new AppError(400, 'Customer ID is required.');
  }
  const { db } = getServices(deps);

  const [customerSnap, ticketsSnap] = await Promise.all([
    db.collection('users').doc(customerId).get(),
    db.collection('tickets').where('customerId', '==', customerId).get()
  ]);

  if (!customerSnap.exists || customerSnap.data().role !== 'customer') {
    throw new AppError(404, 'Customer not found.');
  }

  const data = customerSnap.data();
  let totalTickets = 0;
  let activeTickets = 0;
  let resolvedTickets = 0;
  let closedTickets = 0;

  for (const doc of ticketsSnap.docs) {
    totalTickets += 1;
    const status = doc.data().status;
    if (status === 'Resolved') resolvedTickets += 1;
    else if (status === 'Closed') closedTickets += 1;
    else activeTickets += 1;
  }

  return {
    uid: customerSnap.id,
    name: data.name,
    email: data.email,
    role: data.role,
    totalTickets,
    activeTickets,
    resolvedTickets,
    closedTickets,
    createdAt: serializeTimestamp(data.createdAt),
    updatedAt: serializeTimestamp(data.updatedAt)
  };
}

export async function getCustomerTickets(user, customerId, deps = {}) {
  requireAgent(user);
  if (!customerId) {
    throw new AppError(400, 'Customer ID is required.');
  }
  const { db } = getServices(deps);

  const customerSnap = await db.collection('users').doc(customerId).get();
  if (!customerSnap.exists || customerSnap.data().role !== 'customer') {
    throw new AppError(404, 'Customer not found.');
  }

  const ticketsSnap = await db
    .collection('tickets')
    .where('customerId', '==', customerId)
    .get();

  return ticketsSnap.docs
    .map((doc) => serializeTicket(doc.id, doc.data()))
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
}
