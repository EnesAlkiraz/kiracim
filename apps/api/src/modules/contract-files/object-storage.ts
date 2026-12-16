import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { readFile, unlink, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import path from 'node:path';
import type { AppConfig } from '../../config/env.js';

const KEY_PATTERN = /^[A-Za-z0-9_-]{20,128}$/;

export interface SignedObjectTarget {
  url: string;
  expiresAt: string;
  method: 'PUT' | 'GET';
}

export interface ObjectStorage {
  createOpaqueKey(): string;
  createSignedUrl(method: 'PUT' | 'GET', objectKey: string, ttlSeconds: number): SignedObjectTarget;
  read(objectKey: string): Promise<Buffer | null>;
  writeNew(objectKey: string, bytes: Buffer): Promise<void>;
  delete(objectKey: string): Promise<void>;
}

function assertKey(objectKey: string): void {
  if (!KEY_PATTERN.test(objectKey)) {
    throw new Error('Geçersiz nesne anahtarı.');
  }
}

export function signObjectRequest(
  secret: string,
  method: string,
  objectKey: string,
  exp: number,
): string {
  return createHmac('sha256', secret).update(`${method}\n${objectKey}\n${exp}`).digest('base64url');
}

export function verifyObjectRequest(
  secret: string,
  method: string,
  objectKey: string,
  exp: number,
  sig: string,
  nowSeconds: number,
  maxTtlSeconds: number,
): boolean {
  if (!KEY_PATTERN.test(objectKey) || !Number.isFinite(exp)) return false;
  if (exp < nowSeconds || exp > nowSeconds + maxTtlSeconds) return false;
  const expected = signObjectRequest(secret, method, objectKey, exp);
  const a = Buffer.from(expected);
  const b = Buffer.from(sig);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function signedUrl(
  config: AppConfig,
  method: 'PUT' | 'GET',
  objectKey: string,
  ttlSeconds: number,
): SignedObjectTarget {
  assertKey(objectKey);
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = signObjectRequest(config.APP_ENCRYPTION_KEY, method, objectKey, exp);
  const url = new URL(`/private/${objectKey}`, config.OBJECT_STORAGE_BASE_URL);
  url.searchParams.set('exp', String(exp));
  url.searchParams.set('sig', sig);
  return { url: url.toString(), expiresAt: new Date(exp * 1000).toISOString(), method };
}

export class MemoryObjectStorage implements ObjectStorage {
  private readonly objects = new Map<string, Buffer>();

  constructor(private readonly config: AppConfig) {}

  createOpaqueKey(): string {
    return randomBytes(32).toString('base64url');
  }

  createSignedUrl(method: 'PUT' | 'GET', objectKey: string, ttlSeconds: number): SignedObjectTarget {
    return signedUrl(this.config, method, objectKey, ttlSeconds);
  }

  async read(objectKey: string): Promise<Buffer | null> {
    assertKey(objectKey);
    const found = this.objects.get(objectKey);
    return found ? Buffer.from(found) : null;
  }

  async writeNew(objectKey: string, bytes: Buffer): Promise<void> {
    assertKey(objectKey);
    if (this.objects.has(objectKey)) {
      throw new Error('Nesne anahtarı zaten dolu.');
    }
    this.objects.set(objectKey, Buffer.from(bytes));
  }

  async delete(objectKey: string): Promise<void> {
    assertKey(objectKey);
    this.objects.delete(objectKey);
  }
}

export class LocalPrivateObjectStorage implements ObjectStorage {
  private readonly root: string;

  constructor(private readonly config: AppConfig) {
    this.root = config.OBJECT_STORAGE_DIR.trim()
      ? path.resolve(config.OBJECT_STORAGE_DIR)
      : path.resolve(process.cwd(), 'data', 'private-contract-files');
  }

  createOpaqueKey(): string {
    return randomBytes(32).toString('base64url');
  }

  createSignedUrl(method: 'PUT' | 'GET', objectKey: string, ttlSeconds: number): SignedObjectTarget {
    return signedUrl(this.config, method, objectKey, ttlSeconds);
  }

  private resolve(objectKey: string): string {
    assertKey(objectKey);
    const full = path.resolve(this.root, objectKey);
    if (!full.startsWith(this.root + path.sep)) {
      throw new Error('Nesne yolu depo kökünün dışında.');
    }
    return full;
  }

  async read(objectKey: string): Promise<Buffer | null> {
    try {
      return await readFile(this.resolve(objectKey));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
  }

  async writeNew(objectKey: string, bytes: Buffer): Promise<void> {
    const full = this.resolve(objectKey);
    mkdirSync(this.root, { recursive: true });
    await writeFile(full, bytes, { flag: 'wx' });
  }

  async delete(objectKey: string): Promise<void> {
    try {
      await unlink(this.resolve(objectKey));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw err;
    }
  }
}

export function listenPrivateObjectStorage(storage: ObjectStorage, config: AppConfig): Promise<Server> {
  const maxTtl = Math.max(
    config.OBJECT_STORAGE_UPLOAD_TTL_SECONDS,
    config.OBJECT_STORAGE_DOWNLOAD_TTL_SECONDS,
  );
  const server = createServer((req, res) => {
    void (async () => {
      try {
        const url = new URL(req.url ?? '/', config.OBJECT_STORAGE_BASE_URL);
        const parts = url.pathname.split('/').filter(Boolean);
        const method = req.method ?? '';
        if (parts.length !== 2 || parts[0] !== 'private' || (method !== 'PUT' && method !== 'GET')) {
          res.writeHead(404).end();
          return;
        }
        const objectKey = parts[1] ?? '';
        const exp = Number(url.searchParams.get('exp'));
        const sig = url.searchParams.get('sig') ?? '';
        const ok = verifyObjectRequest(
          config.APP_ENCRYPTION_KEY,
          method,
          objectKey,
          exp,
          sig,
          Math.floor(Date.now() / 1000),
          maxTtl,
        );
        if (!ok) {
          res.writeHead(403).end();
          return;
        }
        if (method === 'GET') {
          const bytes = await storage.read(objectKey);
          if (!bytes) {
            res.writeHead(404).end();
            return;
          }
          res.writeHead(200, {
            'Content-Type': 'application/pdf',
            'Content-Length': String(bytes.length),
            'Content-Disposition': 'inline; filename="sozlesme.pdf"',
            'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff',
          });
          res.end(bytes);
          return;
        }
        const rawLength = req.headers['content-length'];
        if (rawLength !== undefined) {
          const declared = Number(rawLength);
          if (!Number.isFinite(declared) || declared < 1 || declared > 20 * 1024 * 1024) {
            res.writeHead(413).end();
            return;
          }
        }
        const chunks: Buffer[] = [];
        let total = 0;
        for await (const chunk of req) {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          total += buf.length;
          if (total > 20 * 1024 * 1024) {
            res.writeHead(413).end();
            return;
          }
          chunks.push(buf);
        }
        await storage.writeNew(objectKey, Buffer.concat(chunks));
        res.writeHead(204, { 'Cache-Control': 'private, no-store' }).end();
      } catch {
        if (!res.headersSent) res.writeHead(409).end();
      }
    })();
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.OBJECT_STORAGE_PORT, '127.0.0.1', () => resolve(server));
  });
}
