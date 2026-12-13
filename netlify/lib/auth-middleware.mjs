import { getAdminAuth, getAdminDb } from './firebase-admin.mjs';
import { AppError } from './response.mjs';
import { VALID_ROLES } from './validation.mjs';

export function extractBearerToken(headers = {}) {
  const authHeader = headers.authorization || headers.Authorization || '';
  if (typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export async function verifyFirebaseTokenOnly(event, deps = {}) {
  const token = extractBearerToken(event?.headers || {});
  if (!token) {
    throw new AppError(401, 'Missing or malformed Authorization header');
  }

  const auth = deps.auth || getAdminAuth();

  try {
    return await auth.verifyIdToken(token);
  } catch (err) {
    if (err?.code === 'auth/id-token-expired') {
      throw new AppError(401, 'Your session has expired. Please sign in again.');
    }
    throw new AppError(401, 'Invalid or expired authentication token.');
  }
}

export async function authenticateRequest(event, deps = {}) {
  const decoded = await verifyFirebaseTokenOnly(event, deps);
  const db = deps.db || getAdminDb();

  const userSnap = await db.collection('users').doc(decoded.uid).get();
  if (!userSnap.exists) {
    throw new AppError(403, 'User account is not provisioned in TicketFlow.');
  }

  const userData = userSnap.data();
  if (!VALID_ROLES.includes(userData.role)) {
    throw new AppError(403, 'User account does not have a valid role.');
  }

  return {
    uid: decoded.uid,
    name: userData.name || decoded.name || 'User',
    email: userData.email || decoded.email || '',
    role: userData.role,
    createdAt: userData.createdAt || null,
    updatedAt: userData.updatedAt || null
  };
}

export function requireAgent(user) {
  if (!user || user.role !== 'agent') {
    throw new AppError(403, 'You do not have permission to perform this action.');
  }
}
