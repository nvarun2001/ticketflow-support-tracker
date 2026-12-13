import 'dotenv/config';
import { getAdminAuth, getAdminDb, Timestamp } from '../netlify/lib/firebase-admin.mjs';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : '';
      args[key] = val;
      if (val) i += 1;
    }
  }
  return args;
}

async function main() {
  const { email, name, password } = parseArgs(process.argv.slice(2));
  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanName = (name || '').trim();

  if (!cleanEmail || !cleanEmail.includes('@')) {
    console.error('Usage: node scripts/create-agent.mjs --email <email> --name "<Full Name>" [--password "<password>"]');
    process.exit(1);
  }

  const auth = getAdminAuth();
  const db = getAdminDb();

  let authUser;
  try {
    authUser = await auth.getUserByEmail(cleanEmail);
    console.log(`Found existing Firebase Auth user: ${cleanEmail} (${authUser.uid})`);
  } catch (err) {
    if (err?.code === 'auth/user-not-found') {
      if (!password || password.length < 6) {
        console.error('User does not exist in Firebase Auth yet. Provide --password "<min 6 chars>" to create it.');
        process.exit(1);
      }
      authUser = await auth.createUser({
        email: cleanEmail,
        password,
        displayName: cleanName || cleanEmail.split('@')[0],
        emailVerified: true
      });
      console.log(`Created Firebase Auth user: ${cleanEmail} (${authUser.uid})`);
    } else {
      throw err;
    }
  }

  const resolvedName = cleanName || authUser.displayName || cleanEmail.split('@')[0];
  const userRef = db.collection('users').doc(authUser.uid);
  const existingSnap = await userRef.get();
  const now = Timestamp.now();

  await userRef.set(
    {
      uid: authUser.uid,
      name: resolvedName,
      email: cleanEmail,
      role: 'agent',
      createdAt: existingSnap.exists && existingSnap.data().createdAt ? existingSnap.data().createdAt : now,
      updatedAt: now
    },
    { merge: true }
  );

  console.log(`Provisioned "${resolvedName}" (${cleanEmail}) as role="agent" in Firestore users/${authUser.uid}.`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Failed to provision agent:', err.message || err);
    process.exit(1);
  });
