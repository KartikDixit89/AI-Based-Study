import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';

export const SESSION_COOKIE_NAME = 'study_planner_sid';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days
const DEVICE_TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 90; // 90 days

export interface AuthenticatedRequest extends Request {
  studentId?: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function createAuthSession(studentId: string): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const id = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

  db.prepare(
    `INSERT INTO auth_sessions (id, student_id, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(id, studentId, tokenHash, expiresAt, now.toISOString());

  return rawToken;
}

export function deleteAuthSession(rawToken: string | undefined): void {
  if (!rawToken) return;
  const tokenHash = hashToken(rawToken);
  db.prepare(`DELETE FROM auth_sessions WHERE token_hash = ?`).run(tokenHash);
}

export function createDeviceToken(studentId: string): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const id = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + DEVICE_TOKEN_TTL_MS).toISOString();

  db.prepare(
    `INSERT INTO device_tokens (id, student_id, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(id, studentId, tokenHash, expiresAt, now.toISOString());

  return rawToken;
}

export function verifyDeviceToken(studentId: string, rawToken: string): boolean {
  if (!studentId || !rawToken) return false;
  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      `SELECT id, expires_at FROM device_tokens WHERE student_id = ? AND token_hash = ?`
    )
    .get(studentId, tokenHash) as { id: string; expires_at: string } | undefined;

  if (!row) return false;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare(`DELETE FROM device_tokens WHERE id = ?`).run(row.id);
    return false;
  }
  return true;
}

export function deleteDeviceToken(rawToken: string | undefined): void {
  if (!rawToken) return;
  const tokenHash = hashToken(rawToken);
  db.prepare(`DELETE FROM device_tokens WHERE token_hash = ?`).run(tokenHash);
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    out[key] = decodeURIComponent(val);
  }
  return out;
}

export function extractBearerToken(req: Request): string | undefined {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return undefined;
  const token = authHeader.slice('Bearer '.length).trim();
  return token || undefined;
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  return typeof proto === 'string' && proto.split(',')[0].trim() === 'https';
}

export function setSessionCookie(req: Request, res: Response, rawToken: string): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const attrs = isHttpsRequest(req)
    ? `Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=None; Partitioned`
    : `Path=/; Max-Age=${maxAgeSec}; HttpOnly; SameSite=Lax`;
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; ${attrs}`
  );
}

export function clearSessionCookie(req: Request, res: Response): void {
  const attrs = isHttpsRequest(req)
    ? `Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
    : `Path=/; Max-Age=0; HttpOnly; SameSite=Lax`;
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; ${attrs}`
  );
}

export function verifyCsrfAndOrigin(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }

  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  const hasCustomHeader = req.headers['x-requested-with'] === 'XMLHttpRequest';

  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host && !hasCustomHeader) {
        res.status(403).json({ error: 'Cross-origin request rejected.' });
        return;
      }
    } catch {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
  } else if (!hasCustomHeader) {
    res.status(403).json({ error: 'Missing required CSRF verification header.' });
    return;
  }

  next();
}

export function resolveSessionStudentId(req: Request): string | null {
  const cookies = parseCookies(req.headers.cookie);
  const candidateTokens = [
    extractBearerToken(req),
    cookies[SESSION_COOKIE_NAME],
  ].filter((t): t is string => Boolean(t));

  for (const rawToken of candidateTokens) {
    const tokenHash = hashToken(rawToken);
    const row = db
      .prepare(
        `SELECT student_id, expires_at FROM auth_sessions WHERE token_hash = ?`
      )
      .get(tokenHash) as { student_id: string; expires_at: string } | undefined;

    if (!row) continue;

    if (new Date(row.expires_at).getTime() <= Date.now()) {
      db.prepare(`DELETE FROM auth_sessions WHERE token_hash = ?`).run(tokenHash);
      continue;
    }

    return row.student_id;
  }

  return null;
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const studentId = resolveSessionStudentId(req);
  if (!studentId) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  req.studentId = studentId;
  next();
}
