import { initializeApp, getApps } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  updateProfile
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import firebaseConfig from './firebase-config.js';

let cachedApp = null;
let cachedAuth = null;

export function isFirebaseConfigured() {
  return Boolean(
    firebaseConfig &&
      firebaseConfig.apiKey &&
      !firebaseConfig.apiKey.startsWith('YOUR_') &&
      firebaseConfig.projectId &&
      !firebaseConfig.projectId.startsWith('YOUR_')
  );
}

export function getFirebaseAuth() {
  if (!isFirebaseConfigured()) {
    throw new Error(
      'Firebase web configuration is not set. Update public/js/firebase-config.js with your project credentials.'
    );
  }
  if (!cachedApp) {
    cachedApp = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  }
  if (!cachedAuth) {
    cachedAuth = getAuth(cachedApp);
  }
  return cachedAuth;
}

export function mapAuthError(err) {
  const code = err?.code || '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact support.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Invalid email or password. Please verify your credentials.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Please wait a moment and try again.';
    case 'auth/network-request-failed':
      return 'Network error while contacting authentication service. Please check your connection.';
    case 'auth/requires-recent-login':
      return 'For security, please confirm your current password before updating.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/email-already-in-use':
      return 'An account with this email address already exists. Please sign in instead.';
    default:
      return err?.message || 'Authentication failed. Please try again.';
  }
}

export async function loginWithEmail(email, password, rememberMe = true) {
  const auth = getFirebaseAuth();
  const persistence = rememberMe ? browserLocalPersistence : browserSessionPersistence;
  await setPersistence(auth, persistence);
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  return credential.user;
}

export async function registerCustomerWithEmail(name, email, password, rememberMe = true) {
  const auth = getFirebaseAuth();
  const persistence = rememberMe ? browserLocalPersistence : browserSessionPersistence;
  await setPersistence(auth, persistence);

  const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const user = credential.user;

  try {
    await updateProfile(user, { displayName: name.trim() });
    const token = await user.getIdToken(true);

    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ name: name.trim() })
    });

    let payload = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }

    if (!res.ok || !payload?.success) {
      throw new Error(payload?.message || 'Could not complete account registration.');
    }

    return payload.data;
  } catch (err) {
    // Roll back Firebase Auth account if backend profile creation fails
    await user.delete().catch(() => {});
    throw err;
  }
}

export async function sendPasswordReset(email) {
  const auth = getFirebaseAuth();
  await sendPasswordResetEmail(auth, email.trim());
}

export async function logoutUser(redirect = true) {
  try {
    if (isFirebaseConfigured()) {
      const auth = getFirebaseAuth();
      await signOut(auth);
    }
  } finally {
    if (redirect) {
      window.location.replace('/index.html');
    }
  }
}

export function waitForAuthState() {
  return new Promise((resolve, reject) => {
    if (!isFirebaseConfigured()) {
      reject(new Error('Firebase configuration missing.'));
      return;
    }
    const auth = getFirebaseAuth();
    const unsubscribe = onAuthStateChanged(
      auth,
      (user) => {
        unsubscribe();
        resolve(user);
      },
      (error) => {
        unsubscribe();
        reject(error);
      }
    );
  });
}

export async function getCurrentIdToken(forceRefresh = false) {
  if (!isFirebaseConfigured()) return null;
  const auth = getFirebaseAuth();
  let user = auth.currentUser;
  if (!user) {
    user = await waitForAuthState().catch(() => null);
  }
  if (!user) return null;
  return user.getIdToken(forceRefresh);
}

export async function fetchBackendUserProfile(token) {
  const res = await fetch('/api/me', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`
    }
  });
  let payload = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }
  if (!res.ok || !payload?.success) {
    const err = new Error(payload?.message || 'Unable to load user account profile.');
    err.status = res.status;
    throw err;
  }
  return payload.data;
}

export function getDashboardUrlForRole(role) {
  return role === 'agent' ? '/agent-dashboard.html' : '/customer-dashboard.html';
}

export async function requireAuth(allowedRoles = ['agent', 'customer']) {
  try {
    const firebaseUser = await waitForAuthState();
    if (!firebaseUser) {
      window.location.replace('/index.html');
      return null;
    }

    const token = await firebaseUser.getIdToken();
    const profile = await fetchBackendUserProfile(token);

    if (!allowedRoles.includes(profile.role)) {
      window.location.replace(getDashboardUrlForRole(profile.role));
      return null;
    }

    return { firebaseUser, profile };
  } catch (err) {
    if (err?.status === 401 || err?.status === 403) {
      await logoutUser(false);
    }
    window.location.replace('/index.html');
    return null;
  }
}

export async function redirectIfAuthenticated() {
  if (!isFirebaseConfigured()) return false;
  try {
    const firebaseUser = await waitForAuthState();
    if (!firebaseUser) return false;
    const token = await firebaseUser.getIdToken();
    const profile = await fetchBackendUserProfile(token);
    window.location.replace(getDashboardUrlForRole(profile.role));
    return true;
  } catch {
    return false;
  }
}

export async function updateUserPassword(currentPassword, newPassword) {
  const auth = getFirebaseAuth();
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('No authenticated user session found.');
  }
  const credential = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, credential);
  await updatePassword(user, newPassword);
}
