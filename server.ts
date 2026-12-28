import 'dotenv/config';
import crypto from 'crypto';
import express, {type NextFunction, type Request, type Response} from 'express';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {GoogleGenAI} from '@google/genai';
import {createDefaultDatabase} from './src/data/defaultData';
import type {PosDatabase, ShiftRecord, TransactionRecord, UserAccount, UserRole} from './src/types/pos';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const DB_FILE = path.join(DATA_DIR, 'pos-db.json');

interface ServerUserRecord {
  id: string;
  name: string;
  role: UserRole;
  isActive: boolean;
  pinHash: string;
}

interface PersistedDatabase extends Omit<PosDatabase, 'users'> {
  users: ServerUserRecord[];
}

interface PersistedEnvelope {
  rev: number;
  updatedAt: string;
  db: PersistedDatabase;
}

interface SessionRecord {
  userId: string;
  role: UserRole;
  name: string;
  expiresAt: number;
}

interface AuthedRequest extends Request {
  session?: SessionRecord;
  sessionToken?: string;
}

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_LOCK_MS = 30 * 1000;

const sessions = new Map<string, SessionRecord>();
const loginAttempts = new Map<string, {count: number; lockedUntil: number}>();

interface SseClient {
  id: string;
  res: Response;
  userId: string;
  role: UserRole;
}
const sseClients = new Set<SseClient>();

function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPinHash(pin: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  const expected = Buffer.from(hexHash, 'hex');
  const actual = crypto.scryptSync(pin, salt, 32);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function normalizeServerUsers(rawUsers: unknown): ServerUserRecord[] {
  if (!Array.isArray(rawUsers)) return [];
  const out: ServerUserRecord[] = [];
  for (const item of rawUsers) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<ServerUserRecord> & {pin?: unknown};
    const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : crypto.randomUUID();
    const name = typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : 'Staff';
    const role: UserRole = rec.role === 'OWNER' ? 'OWNER' : 'KASIR';
    const isActive = rec.isActive !== false;
    let pinHash = typeof rec.pinHash === 'string' && rec.pinHash.includes(':') ? rec.pinHash : '';
    if (!pinHash && typeof rec.pin === 'string' && /^\d{4}$/.test(rec.pin)) {
      pinHash = hashPin(rec.pin);
    }
    if (!pinHash) continue;
    out.push({id, name, role, isActive, pinHash});
  }
  return out;
}

function createInitialEnvelope(): PersistedEnvelope {
  const def = createDefaultDatabase();
  const users: ServerUserRecord[] = normalizeServerUsers(def.users);
  return {
    rev: 1,
    updatedAt: new Date().toISOString(),
    db: {
      ...def,
      users,
    },
  };
}

function hydrateDatabase(raw: unknown): PersistedEnvelope {
  const def = createDefaultDatabase();
  if (!raw || typeof raw !== 'object') {
    return createInitialEnvelope();
  }
  const env = raw as Partial<PersistedEnvelope>;
  const src = (env.db && typeof env.db === 'object' ? env.db : raw) as Partial<PersistedDatabase>;
  const users = normalizeServerUsers(src.users);
  const safeUsers = users.length > 0 ? users : normalizeServerUsers(def.users);

  const savedBanners = src.settings?.banners;
  const normalizedBanners =
    Array.isArray(savedBanners) && savedBanners.length > 0
      ? def.settings.banners.map((fallback, idx) => ({
          ...fallback,
          ...(savedBanners[idx] || {}),
        }))
      : def.settings.banners;

  const db: PersistedDatabase = {
    ...def,
    ...src,
    settings: {...def.settings, ...(src.settings || {}), banners: normalizedBanners},
    users: safeUsers,
    categories: Array.isArray(src.categories) ? src.categories : def.categories,
    products: Array.isArray(src.products) ? src.products : def.products,
    shifts: Array.isArray(src.shifts) ? src.shifts : [],
    cashMovements: Array.isArray(src.cashMovements) ? src.cashMovements : [],
    transactions: Array.isArray(src.transactions) ? src.transactions : [],
    stockMovements: Array.isArray(src.stockMovements) ? src.stockMovements : [],
    auditLogs: Array.isArray(src.auditLogs) ? src.auditLogs : [],
    rawMaterials: Array.isArray(src.rawMaterials) ? src.rawMaterials : def.rawMaterials,
    supplierPurchases: Array.isArray(src.supplierPurchases) ? src.supplierPurchases : [],
    recipes: Array.isArray(src.recipes) ? src.recipes : def.recipes,
    productionLogs: Array.isArray(src.productionLogs) ? src.productionLogs : [],
    members: Array.isArray(src.members) ? src.members : def.members,
  };

  return {
    rev: typeof env.rev === 'number' && Number.isFinite(env.rev) && env.rev >= 1 ? Math.floor(env.rev) : 1,
    updatedAt: typeof env.updatedAt === 'string' ? env.updatedAt : new Date().toISOString(),
    db,
  };
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, {recursive: true});
  }
}

function saveEnvelopeAtomic(env: PersistedEnvelope): void {
  ensureDataDir();
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(env), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

function loadEnvelope(): PersistedEnvelope {
  ensureDataDir();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      const hydrated = hydrateDatabase(raw);
      return hydrated;
    } catch (err) {
      console.error('[db] Failed to read pos-db.json, recreating backup:', err);
      const corruptBackup = `${DB_FILE}.corrupt-${Date.now()}`;
      try {
        fs.copyFileSync(DB_FILE, corruptBackup);
      } catch {
        // Ignore backup error.
      }
    }
  }
  const initial = createInitialEnvelope();
  saveEnvelopeAtomic(initial);
  return initial;
}

let store: PersistedEnvelope = loadEnvelope();

function toClientUsers(users: ServerUserRecord[]): UserAccount[] {
  return users.map(({id, name, role, isActive}) => ({id, name, role, isActive}));
}

function sanitizeDbForClient(db: PersistedDatabase): PosDatabase {
  return {
    ...db,
    users: toClientUsers(db.users),
  };
}

function sortByCreatedAtDesc<T extends {createdAt?: string}>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
    const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
    return tb - ta;
  });
}

function mergeByIdUnion<T extends {id: string; createdAt?: string}>(existing: T[], incoming: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of existing) {
    if (item && typeof item.id === 'string') map.set(item.id, item);
  }
  for (const item of incoming) {
    if (item && typeof item.id === 'string') {
      if (!map.has(item.id)) {
        map.set(item.id, item);
      }
    }
  }
  return sortByCreatedAtDesc(Array.from(map.values()));
}

function mergeTransactions(existing: TransactionRecord[], incoming: TransactionRecord[]): TransactionRecord[] {
  const map = new Map<string, TransactionRecord>();
  for (const t of existing) {
    if (t && typeof t.id === 'string') map.set(t.id, t);
  }
  for (const t of incoming) {
    if (!t || typeof t.id !== 'string') continue;
    const prev = map.get(t.id);
    if (!prev) {
      map.set(t.id, t);
      continue;
    }
    // Preserve VOID state so concurrent devices never resurrect a voided receipt.
    if (prev.status === 'VOID' && t.status !== 'VOID') {
      map.set(t.id, prev);
    } else if (t.status === 'VOID' && prev.status !== 'VOID') {
      map.set(t.id, t);
    } else {
      map.set(t.id, t);
    }
  }
  return sortByCreatedAtDesc(Array.from(map.values()));
}

function mergeShifts(existing: ShiftRecord[], incoming: ShiftRecord[]): ShiftRecord[] {
  const map = new Map<string, ShiftRecord>();
  for (const s of existing) {
    if (s && typeof s.id === 'string') map.set(s.id, s);
  }
  for (const s of incoming) {
    if (!s || typeof s.id !== 'string') continue;
    const prev = map.get(s.id);
    if (!prev) {
      map.set(s.id, s);
      continue;
    }
    if (prev.status === 'CLOSED' && s.status !== 'CLOSED') {
      map.set(s.id, prev);
    } else {
      map.set(s.id, s);
    }
  }
  return [...map.values()].sort((a, b) => Date.parse(b.openedAt || '') - Date.parse(a.openedAt || ''));
}

function broadcastEvent(event: string, payload: Record<string, unknown>, originClientId?: string): void {
  const data = JSON.stringify({...payload, originClientId: originClientId || null});
  const frame = `event: ${event}\ndata: ${data}\n\n`;
  for (const client of sseClients) {
    try {
      client.res.write(frame);
    } catch {
      sseClients.delete(client);
    }
  }
}

function broadcastStateUpdate(originClientId?: string): void {
  broadcastEvent(
    'state',
    {
      rev: store.rev,
      updatedAt: store.updatedAt,
      db: sanitizeDbForClient(store.db),
    },
    originClientId,
  );
}

function broadcastBootstrap(): void {
  broadcastEvent('bootstrap', {
    rev: store.rev,
    updatedAt: store.updatedAt,
    storeName: store.db.settings.storeName,
    address: store.db.settings.address,
    phone: store.db.settings.phone,
    logoUrl: store.db.settings.logoUrl,
    whatsappNumber: store.db.settings.whatsappNumber || '',
    instagramHandle: store.db.settings.instagramHandle || '',
    tiktokHandle: store.db.settings.tiktokHandle || '',
  });
}

function getBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 10 ? token : null;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({error: 'Sesi login diperlukan. Silakan masukkan PIN kembali.'});
    return;
  }
  const session = sessions.get(token);
  if (!session || session.expiresAt < Date.now()) {
    sessions.delete(token);
    res.status(401).json({error: 'Sesi berakhir. Silakan masukkan PIN kembali.'});
    return;
  }
  const user = store.db.users.find((u) => u.id === session.userId && u.isActive);
  if (!user) {
    sessions.delete(token);
    res.status(401).json({error: 'Akun sudah dinonaktifkan.'});
    return;
  }
  session.role = user.role;
  session.name = user.name;
  req.session = session;
  req.sessionToken = token;
  next();
}

function requireOwner(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.session || req.session.role !== 'OWNER') {
    res.status(403).json({error: 'Aksi ini khusus Owner.'});
    return;
  }
  next();
}

function commitStore(nextDb: PersistedDatabase, originClientId?: string): void {
  store = {
    rev: store.rev + 1,
    updatedAt: new Date().toISOString(),
    db: nextDb,
  };
  saveEnvelopeAtomic(store);
  broadcastStateUpdate(originClientId);
  broadcastBootstrap();
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || 'unknown';
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({limit: '20mb'}));

// Clean up expired sessions periodically.
setInterval(() => {
  const now = Date.now();
  for (const [token, session] of sessions.entries()) {
    if (session.expiresAt < now) sessions.delete(token);
  }
}, 60 * 60 * 1000).unref();

// Keep SSE connections alive through Cloudflare Tunnel / reverse proxies.
setInterval(() => {
  for (const client of sseClients) {
    try {
      client.res.write(': ping\n\n');
    } catch {
      sseClients.delete(client);
    }
  }
}, 25 * 1000).unref();

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {headers: {'User-Agent': 'aistudio-build'}},
  });
}

app.get('/api/health', (_req, res) => {
  res.json({ok: true, rev: store.rev, updatedAt: store.updatedAt});
});

// Non-sensitive branding payload so every device shows the latest logo & store name on login.
app.get('/api/sync/bootstrap', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    rev: store.rev,
    updatedAt: store.updatedAt,
    storeName: store.db.settings.storeName,
    address: store.db.settings.address,
    phone: store.db.settings.phone,
    logoUrl: store.db.settings.logoUrl,
    whatsappNumber: store.db.settings.whatsappNumber || '',
    instagramHandle: store.db.settings.instagramHandle || '',
    tiktokHandle: store.db.settings.tiktokHandle || '',
  });
});

// Public read-only catalog for storefront visitors (strictly excludes PINs, HPP, transactions, and members).
app.get('/api/public/catalog', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const allProducts = store.db.products;
  const publicProducts = allProducts.map((p) => {
    let availableStock = Math.max(0, Number(p.stockQty) || 0);
    if (p.isBundle && Array.isArray(p.bundleComponents) && p.bundleComponents.length > 0) {
      availableStock = Math.min(
        ...p.bundleComponents.map((comp) => {
          const base = allProducts.find((bp) => bp.id === comp.productId);
          if (!base || comp.qty <= 0) return 0;
          return Math.floor(Math.max(0, base.stockQty) / comp.qty);
        }),
      );
    }
    return {
      id: p.id,
      categoryId: p.categoryId,
      name: p.name,
      image: p.image,
      unitLabel: p.unitLabel,
      isAvailable: p.isAvailable,
      isBundle: p.isBundle,
      availableStock: Number.isFinite(availableStock) ? availableStock : 0,
      variants: p.variants.map((v) => ({
        id: v.id,
        name: v.name,
        price: v.price,
        stockMultiplier: v.stockMultiplier,
      })),
    };
  });

  const sortedCategories = [...store.db.categories].sort((a, b) => a.sortOrder - b.sortOrder);

  res.json({
    rev: store.rev,
    updatedAt: store.updatedAt,
    store: {
      storeName: store.db.settings.storeName,
      address: store.db.settings.address,
      phone: store.db.settings.phone,
      logoUrl: store.db.settings.logoUrl,
      banners: store.db.settings.banners,
      whatsappNumber: store.db.settings.whatsappNumber || '',
      instagramHandle: store.db.settings.instagramHandle || '',
      tiktokHandle: store.db.settings.tiktokHandle || '',
    },
    categories: sortedCategories,
    products: publicProducts,
  });
});

// Server-side PIN authentication with per-IP rate limiting & timing-safe hash compare.
app.post('/api/auth/login', (req, res) => {
  const ip = getClientIp(req);
  const now = Date.now();
  const attempt = loginAttempts.get(ip);
  if (attempt && attempt.lockedUntil > now) {
    const remainingSec = Math.ceil((attempt.lockedUntil - now) / 1000);
    res.status(429).json({
      error: `Terlalu banyak percobaan gagal. Coba lagi dalam ${remainingSec} detik.`,
      remainingSec,
    });
    return;
  }

  const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
  if (!/^\d{4}$/.test(pin)) {
    res.status(400).json({error: 'PIN harus tepat 4 digit angka.'});
    return;
  }

  const matched = store.db.users.find((u) => u.isActive && verifyPinHash(pin, u.pinHash));
  if (!matched) {
    const nextCount = (attempt && attempt.lockedUntil <= now ? attempt.count : 0) + 1;
    if (nextCount >= LOGIN_MAX_ATTEMPTS) {
      loginAttempts.set(ip, {count: 0, lockedUntil: now + LOGIN_LOCK_MS});
      res.status(429).json({
        error: 'Terlalu banyak percobaan gagal. Coba lagi dalam 30 detik.',
        remainingSec: 30,
      });
      return;
    }
    loginAttempts.set(ip, {count: nextCount, lockedUntil: 0});
    res.status(401).json({
      error: `PIN tidak sesuai. Sisa percobaan: ${LOGIN_MAX_ATTEMPTS - nextCount}`,
      remainingAttempts: LOGIN_MAX_ATTEMPTS - nextCount,
    });
    return;
  }

  loginAttempts.delete(ip);
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, {
    userId: matched.id,
    role: matched.role,
    name: matched.name,
    expiresAt: now + SESSION_TTL_MS,
  });

  res.json({
    token,
    user: {
      id: matched.id,
      name: matched.name,
      role: matched.role,
      isActive: matched.isActive,
    },
    rev: store.rev,
    updatedAt: store.updatedAt,
    db: sanitizeDbForClient(store.db),
  });
});

app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
  if (req.sessionToken) sessions.delete(req.sessionToken);
  res.json({ok: true});
});

// Full current state snapshot (requires valid login session).
app.get('/api/sync/state', requireAuth, (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    rev: store.rev,
    updatedAt: store.updatedAt,
    db: sanitizeDbForClient(store.db),
  });
});

// Real-time Server-Sent Events stream (authenticated via Bearer header).
app.get('/api/sync/events', requireAuth, (req: AuthedRequest, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const client: SseClient = {
    id: crypto.randomUUID(),
    res,
    userId: req.session!.userId,
    role: req.session!.role,
  };
  sseClients.add(client);

  res.write(
    `event: ready\ndata: ${JSON.stringify({rev: store.rev, updatedAt: store.updatedAt})}\n\n`,
  );

  req.on('close', () => {
    sseClients.delete(client);
  });
});

// Sync mutations with server-side role guards and conflict-safe union merges.
app.put('/api/sync/state', requireAuth, (req: AuthedRequest, res) => {
  const incoming = req.body?.db as Partial<PosDatabase> | undefined;
  const originClientId =
    typeof req.body?.clientId === 'string' ? req.body.clientId.slice(0, 64) : undefined;
  const baseRev =
    typeof req.body?.baseRev === 'number' && Number.isFinite(req.body.baseRev)
      ? Math.floor(req.body.baseRev)
      : store.rev;

  if (!incoming || typeof incoming !== 'object' || !Array.isArray(incoming.products) || !incoming.settings) {
    res.status(400).json({error: 'Format data sinkronisasi tidak valid.'});
    return;
  }

  const isOwner = req.session!.role === 'OWNER';
  const isStale = baseRev < store.rev;
  const def = createDefaultDatabase();

  const nextSettings = isOwner
    ? (() => {
        const savedBanners = incoming.settings?.banners;
        const normalizedBanners =
          Array.isArray(savedBanners) && savedBanners.length > 0
            ? def.settings.banners.map((fallback, idx) => ({
                ...fallback,
                ...(savedBanners[idx] || {}),
              }))
            : store.db.settings.banners;
        return {
          ...store.db.settings,
          ...incoming.settings,
          banners: normalizedBanners,
        };
      })()
    : store.db.settings;

  const nextProducts = isOwner
    ? incoming.products
    : store.db.products.map((existingProd) => {
        const match = incoming.products!.find((p) => p.id === existingProd.id);
        return match ? {...existingProd, stockQty: match.stockQty} : existingProd;
      });

  const nextDb: PersistedDatabase = {
    version: store.db.version || 1,
    settings: nextSettings,
    // User accounts & PIN hashes are only modified through dedicated /api/auth/users endpoints.
    users: store.db.users,
    categories:
      isOwner && Array.isArray(incoming.categories) ? incoming.categories : store.db.categories,
    products: nextProducts,
    shifts: Array.isArray(incoming.shifts)
      ? isStale
        ? mergeShifts(store.db.shifts, incoming.shifts)
        : incoming.shifts
      : store.db.shifts,
    cashMovements: Array.isArray(incoming.cashMovements)
      ? isStale
        ? mergeByIdUnion(store.db.cashMovements, incoming.cashMovements)
        : incoming.cashMovements
      : store.db.cashMovements,
    transactions: Array.isArray(incoming.transactions)
      ? isStale
        ? mergeTransactions(store.db.transactions, incoming.transactions)
        : incoming.transactions
      : store.db.transactions,
    stockMovements: Array.isArray(incoming.stockMovements)
      ? isStale
        ? mergeByIdUnion(store.db.stockMovements, incoming.stockMovements)
        : incoming.stockMovements
      : store.db.stockMovements,
    auditLogs: Array.isArray(incoming.auditLogs)
      ? isStale
        ? mergeByIdUnion(store.db.auditLogs, incoming.auditLogs)
        : incoming.auditLogs
      : store.db.auditLogs,
    rawMaterials:
      isOwner && Array.isArray(incoming.rawMaterials)
        ? incoming.rawMaterials
        : store.db.rawMaterials,
    supplierPurchases:
      isOwner && Array.isArray(incoming.supplierPurchases)
        ? isStale
          ? mergeByIdUnion(store.db.supplierPurchases, incoming.supplierPurchases)
          : incoming.supplierPurchases
        : store.db.supplierPurchases,
    recipes: isOwner && Array.isArray(incoming.recipes) ? incoming.recipes : store.db.recipes,
    productionLogs:
      isOwner && Array.isArray(incoming.productionLogs)
        ? isStale
          ? mergeByIdUnion(store.db.productionLogs, incoming.productionLogs)
          : incoming.productionLogs
        : store.db.productionLogs,
    members: Array.isArray(incoming.members) ? incoming.members : store.db.members,
  };

  commitStore(nextDb, originClientId);

  res.json({
    ok: true,
    merged: isStale,
    rev: store.rev,
    updatedAt: store.updatedAt,
    db: sanitizeDbForClient(store.db),
  });
});

// Owner-only user management routes (server hashes PINs with scrypt).
app.post('/api/auth/users', requireAuth, requireOwner, (req: AuthedRequest, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
  const role: UserRole = req.body?.role === 'OWNER' ? 'OWNER' : 'KASIR';
  const originClientId =
    typeof req.body?.clientId === 'string' ? req.body.clientId.slice(0, 64) : undefined;

  if (!name) {
    res.status(400).json({error: 'Nama pengguna wajib diisi.'});
    return;
  }
  if (!/^\d{4}$/.test(pin)) {
    res.status(400).json({error: 'PIN harus tepat 4 digit angka.'});
    return;
  }
  if (store.db.users.some((u) => u.isActive && verifyPinHash(pin, u.pinHash))) {
    res.status(409).json({error: 'PIN tersebut sudah dipakai akun aktif lain.'});
    return;
  }

  const newUser: ServerUserRecord = {
    id: `u_${crypto.randomBytes(6).toString('hex')}`,
    name,
    role,
    isActive: true,
    pinHash: hashPin(pin),
  };

  const nextDb: PersistedDatabase = {
    ...store.db,
    users: [...store.db.users, newUser],
    auditLogs: [
      {
        id: `log_${crypto.randomBytes(6).toString('hex')}`,
        userName: req.session!.name,
        action: 'TAMBAH_USER',
        detail: `${name} (${role})`,
        createdAt: new Date().toISOString(),
      },
      ...store.db.auditLogs,
    ],
  };

  commitStore(nextDb, originClientId);
  res.json({
    ok: true,
    rev: store.rev,
    updatedAt: store.updatedAt,
    db: sanitizeDbForClient(store.db),
  });
});

app.patch('/api/auth/users/:id/pin', requireAuth, requireOwner, (req: AuthedRequest, res) => {
  const userId = req.params.id;
  const newPin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
  const originClientId =
    typeof req.body?.clientId === 'string' ? req.body.clientId.slice(0, 64) : undefined;

  if (!/^\d{4}$/.test(newPin)) {
    res.status(400).json({error: 'PIN baru harus tepat 4 digit angka.'});
    return;
  }
  const target = store.db.users.find((u) => u.id === userId);
  if (!target) {
    res.status(404).json({error: 'Akun tidak ditemukan.'});
    return;
  }
  if (store.db.users.some((u) => u.id !== userId && u.isActive && verifyPinHash(newPin, u.pinHash))) {
    res.status(409).json({error: 'PIN sudah digunakan akun lain.'});
    return;
  }

  const nextDb: PersistedDatabase = {
    ...store.db,
    users: store.db.users.map((u) => (u.id === userId ? {...u, pinHash: hashPin(newPin)} : u)),
    auditLogs: [
      {
        id: `log_${crypto.randomBytes(6).toString('hex')}`,
        userName: req.session!.name,
        action: 'UBAH_PIN',
        detail: `PIN ${target.name} diperbarui`,
        createdAt: new Date().toISOString(),
      },
      ...store.db.auditLogs,
    ],
  };

  commitStore(nextDb, originClientId);
  res.json({
    ok: true,
    rev: store.rev,
    updatedAt: store.updatedAt,
    db: sanitizeDbForClient(store.db),
  });
});

app.patch('/api/auth/users/:id/active', requireAuth, requireOwner, (req: AuthedRequest, res) => {
  const userId = req.params.id;
  const originClientId =
    typeof req.body?.clientId === 'string' ? req.body.clientId.slice(0, 64) : undefined;
  const target = store.db.users.find((u) => u.id === userId);
  if (!target) {
    res.status(404).json({error: 'Akun tidak ditemukan.'});
    return;
  }
  if (target.id === req.session!.userId && target.isActive) {
    res.status(400).json({error: 'Tidak dapat menonaktifkan akun yang sedang dipakai.'});
    return;
  }

  const nextActive = !target.isActive;
  const nextDb: PersistedDatabase = {
    ...store.db,
    users: store.db.users.map((u) => (u.id === userId ? {...u, isActive: nextActive} : u)),
    auditLogs: [
      {
        id: `log_${crypto.randomBytes(6).toString('hex')}`,
        userName: req.session!.name,
        action: 'STATUS_USER',
        detail: `${target.name} → ${nextActive ? 'Aktif' : 'Nonaktif'}`,
        createdAt: new Date().toISOString(),
      },
      ...store.db.auditLogs,
    ],
  };

  if (!nextActive) {
    for (const [token, s] of sessions.entries()) {
      if (s.userId === userId) sessions.delete(token);
    }
  }

  commitStore(nextDb, originClientId);
  res.json({
    ok: true,
    rev: store.rev,
    updatedAt: store.updatedAt,
    db: sanitizeDbForClient(store.db),
  });
});

// Owner-only restore (migrates JSON backups & preserves server PIN hashes if backup lacks plaintext PIN).
app.post('/api/sync/restore', requireAuth, requireOwner, (req: AuthedRequest, res) => {
  const rawDb = req.body?.db as Partial<PosDatabase> | undefined;
  const originClientId =
    typeof req.body?.clientId === 'string' ? req.body.clientId.slice(0, 64) : undefined;

  if (!rawDb || typeof rawDb !== 'object' || !Array.isArray(rawDb.products) || !rawDb.settings) {
    res.status(400).json({error: 'File backup tidak valid.'});
    return;
  }

  const def = createDefaultDatabase();
  const existingUsersById = new Map(store.db.users.map((u) => [u.id, u]));
  const mergedUsers: ServerUserRecord[] = [];
  if (Array.isArray(rawDb.users)) {
    for (const u of rawDb.users) {
      if (!u || typeof u !== 'object') continue;
      const existing = existingUsersById.get(u.id);
      if (typeof u.pin === 'string' && /^\d{4}$/.test(u.pin)) {
        mergedUsers.push({
          id: u.id,
          name: u.name || 'Staff',
          role: u.role === 'OWNER' ? 'OWNER' : 'KASIR',
          isActive: u.isActive !== false,
          pinHash: hashPin(u.pin),
        });
      } else if (existing) {
        mergedUsers.push({
          ...existing,
          name: u.name || existing.name,
          role: u.role === 'OWNER' ? 'OWNER' : 'KASIR',
          isActive: u.isActive !== false,
        });
      }
    }
  }
  const finalUsers = mergedUsers.length > 0 ? mergedUsers : store.db.users;

  const savedBanners = rawDb.settings.banners;
  const normalizedBanners =
    Array.isArray(savedBanners) && savedBanners.length > 0
      ? def.settings.banners.map((fallback, idx) => ({
          ...fallback,
          ...(savedBanners[idx] || {}),
        }))
      : def.settings.banners;

  const nextDb: PersistedDatabase = {
    ...def,
    ...rawDb,
    users: finalUsers,
    settings: {...def.settings, ...rawDb.settings, banners: normalizedBanners},
    rawMaterials: Array.isArray(rawDb.rawMaterials) ? rawDb.rawMaterials : def.rawMaterials,
    supplierPurchases: Array.isArray(rawDb.supplierPurchases) ? rawDb.supplierPurchases : [],
    recipes: Array.isArray(rawDb.recipes) ? rawDb.recipes : def.recipes,
    productionLogs: Array.isArray(rawDb.productionLogs) ? rawDb.productionLogs : [],
    members: Array.isArray(rawDb.members) ? rawDb.members : def.members,
  };

  commitStore(nextDb, originClientId);
  res.json({
    ok: true,
    rev: store.rev,
    updatedAt: store.updatedAt,
    db: sanitizeDbForClient(store.db),
  });
});

// Owner-only reset to demo seed while preserving existing user PIN hashes.
app.post('/api/sync/reset', requireAuth, requireOwner, (req: AuthedRequest, res) => {
  const originClientId =
    typeof req.body?.clientId === 'string' ? req.body.clientId.slice(0, 64) : undefined;
  const def = createDefaultDatabase();
  const nextDb: PersistedDatabase = {
    ...def,
    users: store.db.users,
  };
  commitStore(nextDb, originClientId);
  res.json({
    ok: true,
    rev: store.rev,
    updatedAt: store.updatedAt,
    db: sanitizeDbForClient(store.db),
  });
});

app.post('/api/analyze', requireAuth, requireOwner, async (req: AuthedRequest, res) => {
  try {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'API key Gemini belum dikonfigurasi di Settings > Secrets. Fitur kasir offline tetap berjalan penuh.',
      });
      return;
    }

    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    const summary = req.body?.summary;

    if (!question) {
      res.status(400).json({error: 'Pertanyaan analisis tidak boleh kosong.'});
      return;
    }

    if (!summary || typeof summary !== 'object') {
      res.status(400).json({error: 'Data ringkasan keuangan tidak valid.'});
      return;
    }

    const sanitizedPayload = JSON.stringify(summary).slice(0, 24000);

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'Anda adalah konsultan manajemen keuangan dan operasional UMKM kuliner spesialis usaha dimsum di Indonesia (Dapur FM). ' +
        'Jawab dalam Bahasa Indonesia yang jelas, ringkas, taktis, dan berbasis angka nyata dari data kasir yang diberikan. ' +
        'Gunakan struktur poin singkat (Ringkasan Temuan, Akar Masalah/Peluang, dan 3 Langkah Aksi Konkret). ' +
        'Jangan mengarang angka yang tidak ada di data; jika data transaksi masih sedikit, jelaskan keterbatasannya dan tetap beri panduan praktis.',
      input:
        `Berikut ringkasan data operasional & keuangan Dapur FM:\n${sanitizedPayload}\n\n` +
        `Pertanyaan Owner:\n${question}`,
      generation_config: {
        thinking_level: 'high',
      },
      store: false,
    });

    const thoughtParts: string[] = [];
    if (Array.isArray(interaction.steps)) {
      for (const step of interaction.steps) {
        if (step.type === 'thought' && Array.isArray(step.summary)) {
          const text = step.summary
            .filter((block): block is {type: 'text'; text: string} => block.type === 'text' && typeof block.text === 'string')
            .map((block) => block.text)
            .join('\n')
            .trim();
          if (text) thoughtParts.push(text);
        }
      }
    }

    const answer = interaction.output_text?.trim() || 'Tidak ada jawaban yang dihasilkan. Silakan coba pertanyaan lain.';

    res.json({
      answer,
      thoughtSummary: thoughtParts.join('\n\n'),
      model: 'gemini-helium',
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gagal menghubungi layanan analisis.';
    const lower = message.toLowerCase();
    let status = 500;
    let userMessage = 'Terjadi kendala saat menganalisis data. Silakan coba lagi sebentar.';

    if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
      status = 403;
      userMessage = 'API key tidak valid atau belum memiliki akses. Periksa pengaturan di Settings > Secrets.';
    } else if (lower.includes('resource_exhausted') || lower.includes('429')) {
      status = 429;
      userMessage = 'Kuota permintaan sedang penuh. Tunggu beberapa saat lalu coba kembali.';
    }

    console.error('[api/analyze]', message);
    res.status(status).json({error: userMessage});
  }
});

async function startServer() {
  const distDir = path.resolve(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production' || (fs.existsSync(path.join(distDir, 'index.html')) && process.env.npm_lifecycle_event === 'start');

  if (!isProd) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({error: 'Endpoint tidak ditemukan.'});
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Dapur FM server running on http://localhost:${PORT} (rev ${store.rev}, db ${DB_FILE})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
