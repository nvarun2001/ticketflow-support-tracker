// Lightweight in-memory Firestore & Auth mock for backend unit/integration tests

const SERVER_TIMESTAMP_SENTINEL = Symbol('SERVER_TIMESTAMP');

export const MockFieldValue = {
  serverTimestamp() {
    return SERVER_TIMESTAMP_SENTINEL;
  }
};

function resolveSentinels(obj) {
  if (obj === SERVER_TIMESTAMP_SENTINEL) {
    return new Date();
  }
  if (Array.isArray(obj)) {
    return obj.map(resolveSentinels);
  }
  if (obj && typeof obj === 'object' && !(obj instanceof Date)) {
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = resolveSentinels(v);
    }
    return out;
  }
  return obj;
}

class MockDocSnap {
  constructor(id, data) {
    this.id = id;
    this._data = data ? structuredClone(data) : null;
  }
  get exists() {
    return this._data !== null;
  }
  data() {
    return this._data ? structuredClone(this._data) : undefined;
  }
}

class MockQuery {
  constructor(store, path, filters = [], orders = [], limitCount = null) {
    this.store = store;
    this.path = path;
    this.filters = filters;
    this.orders = orders;
    this.limitCount = limitCount;
  }

  where(field, op, value) {
    return new MockQuery(
      this.store,
      this.path,
      [...this.filters, { field, op, value }],
      this.orders,
      this.limitCount
    );
  }

  orderBy(field, direction = 'asc') {
    return new MockQuery(
      this.store,
      this.path,
      this.filters,
      [...this.orders, { field, direction }],
      this.limitCount
    );
  }

  limit(n) {
    return new MockQuery(this.store, this.path, this.filters, this.orders, n);
  }

  async get() {
    const colMap = this.store.getCollectionMap(this.path);
    let docs = Array.from(colMap.entries()).map(([id, data]) => new MockDocSnap(id, data));

    for (const f of this.filters) {
      if (f.op === '==') {
        docs = docs.filter((d) => d.data()?.[f.field] === f.value);
      }
    }

    for (const ord of this.orders) {
      const dir = ord.direction === 'desc' ? -1 : 1;
      docs.sort((a, b) => {
        const va = a.data()?.[ord.field];
        const vb = b.data()?.[ord.field];
        const ta = va instanceof Date ? va.getTime() : va;
        const tb = vb instanceof Date ? vb.getTime() : vb;
        if (ta < tb) return -1 * dir;
        if (ta > tb) return 1 * dir;
        return 0;
      });
    }

    if (this.limitCount !== null) {
      docs = docs.slice(0, this.limitCount);
    }

    return {
      empty: docs.length === 0,
      size: docs.length,
      docs
    };
  }
}

class MockDocRef {
  constructor(store, path, id) {
    this.store = store;
    this.path = path;
    this.id = id;
  }

  collection(subName) {
    return new MockCollectionRef(this.store, `${this.path}/${this.id}/${subName}`);
  }

  async get() {
    const colMap = this.store.getCollectionMap(this.path);
    const data = colMap.get(this.id) || null;
    return new MockDocSnap(this.id, data);
  }

  async set(data, options = {}) {
    const colMap = this.store.getCollectionMap(this.path);
    const resolved = resolveSentinels(data);
    if (options.merge && colMap.has(this.id)) {
      colMap.set(this.id, { ...colMap.get(this.id), ...resolved });
    } else {
      colMap.set(this.id, resolved);
    }
  }

  async update(patch) {
    const colMap = this.store.getCollectionMap(this.path);
    if (!colMap.has(this.id)) {
      throw new Error(`Document ${this.path}/${this.id} not found`);
    }
    const resolved = resolveSentinels(patch);
    colMap.set(this.id, { ...colMap.get(this.id), ...resolved });
  }
}

class MockCollectionRef extends MockQuery {
  constructor(store, path) {
    super(store, path);
  }

  doc(id) {
    const docId = id || `auto_${++this.store.autoIdSeq}`;
    return new MockDocRef(this.store, this.path, docId);
  }
}

export class MockFirestore {
  constructor() {
    this.collections = new Map();
    this.autoIdSeq = 0;
  }

  getCollectionMap(path) {
    if (!this.collections.has(path)) {
      this.collections.set(path, new Map());
    }
    return this.collections.get(path);
  }

  collection(name) {
    return new MockCollectionRef(this, name);
  }

  batch() {
    const ops = [];
    return {
      set: (ref, data, opts) => ops.push(() => ref.set(data, opts)),
      update: (ref, patch) => ops.push(() => ref.update(patch)),
      commit: async () => {
        for (const op of ops) await op();
      }
    };
  }

  async runTransaction(fn) {
    const ops = [];
    const tx = {
      get: (ref) => ref.get(),
      set: (ref, data, opts) => ops.push(() => ref.set(data, opts)),
      update: (ref, patch) => ops.push(() => ref.update(patch))
    };
    const result = await fn(tx);
    for (const op of ops) {
      await op();
    }
    return result;
  }
}

export class MockAuth {
  constructor(users = {}) {
    // Map token -> { uid, email, name }
    this.tokens = new Map();
    this.usersByEmail = new Map();
    this.usersByUid = new Map();
    this.seq = 0;

    for (const [token, info] of Object.entries(users)) {
      this.tokens.set(token, info);
      this.usersByEmail.set(info.email, info);
      this.usersByUid.set(info.uid, info);
    }
  }

  async verifyIdToken(token) {
    if (token === 'expired-token') {
      const err = new Error('Token expired');
      err.code = 'auth/id-token-expired';
      throw err;
    }
    if (!this.tokens.has(token)) {
      throw new Error('Invalid token');
    }
    return this.tokens.get(token);
  }

  async getUserByEmail(email) {
    if (!this.usersByEmail.has(email)) {
      const err = new Error('User not found');
      err.code = 'auth/user-not-found';
      throw err;
    }
    return this.usersByEmail.get(email);
  }

  async createUser({ email, displayName }) {
    if (this.usersByEmail.has(email)) {
      const err = new Error('Email exists');
      err.code = 'auth/email-already-exists';
      throw err;
    }
    const uid = `mock_uid_${++this.seq}`;
    const user = { uid, email, displayName };
    this.usersByEmail.set(email, user);
    this.usersByUid.set(uid, user);
    return user;
  }

  async deleteUser(uid) {
    const user = this.usersByUid.get(uid);
    if (user) {
      this.usersByUid.delete(uid);
      this.usersByEmail.delete(user.email);
    }
  }
}
