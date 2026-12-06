import { promisify } from 'node:util';
import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { Pool, type QueryResultRow } from 'pg';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../');
dotenv.config({ path: resolve(root, '.env') });

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL is required in the project .env file.');
}

const port = Number(process.env.API_PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('API_PORT must be a valid TCP port.');
}

const pool = new Pool({
  connectionString,
  options: '-c search_path=charvix_one,public',
  max: 10,
  connectionTimeoutMillis: 8000,
});
const scrypt = promisify(scryptCallback);
const app = express();
const cookieName = 'charvix_session';
const sessionDurationMs = 7 * 24 * 60 * 60 * 1000;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const configuredVerificationSecret = process.env.ONBOARDING_CODE_SECRET;
if (configuredVerificationSecret && Buffer.byteLength(configuredVerificationSecret) < 32) {
  throw new Error('ONBOARDING_CODE_SECRET must contain at least 32 bytes.');
}
const verificationSecret = configuredVerificationSecret ?? randomBytes(32);

type User = { id: string; email: string };
type AuthenticatedRequest = Request & { user?: User };
type ContactInput = {
  kind: 'person' | 'company';
  name: string;
  companyName: string | null;
  email: string | null;
  phone: string | null;
  jobTitle: string | null;
  tags: string[];
  notes: string | null;
};
type LeadInput = {
  title: string;
  contactName: string | null;
  companyName: string | null;
  email: string | null;
  phone: string | null;
  stage: 'new' | 'qualified' | 'proposal' | 'won' | 'lost';
  expectedRevenue: number;
  notes: string | null;
};
type AccountingAccountType = 'asset' | 'liability' | 'equity' | 'income' | 'expense';
const accountingAccountTypes = new Set<AccountingAccountType>([
  'asset', 'liability', 'equity', 'income', 'expense',
]);
const defaultAccountingAccounts: Array<{
  code: string;
  name: string;
  type: AccountingAccountType;
}> = [
  { code: '1000', name: 'Cash and bank', type: 'asset' },
  { code: '1100', name: 'Accounts receivable', type: 'asset' },
  { code: '1500', name: 'Equipment', type: 'asset' },
  { code: '2000', name: 'Accounts payable', type: 'liability' },
  { code: '3000', name: 'Owner equity', type: 'equity' },
  { code: '4000', name: 'Sales income', type: 'income' },
  { code: '5000', name: 'Operating expenses', type: 'expense' },
  { code: '5100', name: 'Office supplies', type: 'expense' },
];
const allowedModules = new Set([
  'Accounting', 'Invoicing', 'Expenses', 'Sign', 'Spreadsheet', 'ESG',
  'Employees', 'Payroll', 'Recruitment', 'Time Off', 'Appraisals', 'Fleet',
  'CRM', 'Sales', 'Subscriptions', 'POS Shop', 'POS Restaurant', 'Rental',
  'Social Marketing', 'Email Marketing', 'SMS Marketing', 'Marketing Automation',
  'WhatsApp', 'Surveys', 'Inventory', 'Manufacturing', 'Maintenance', 'PLM',
  'Quality', 'Purchase',
]);

app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));

function sendError(response: Response, status: number, message: string): void {
  response.status(status).json({ message });
}

function postgresErrorCode(error: unknown): string | undefined {
  if (
    error &&
    typeof error === 'object' &&
    'code' in error &&
    typeof error.code === 'string'
  ) {
    return error.code;
  }
  return undefined;
}

function isConnectionTimeout(error: unknown): boolean {
  if (!error || typeof error !== 'object' || !('message' in error)) return false;
  return typeof error.message === 'string' && /timed?\s*out|timeout/i.test(error.message);
}

function databaseUnavailableMessage(error: unknown): string {
  const code = postgresErrorCode(error);
  if (code === '28P01') {
    return 'Supabase rejected the database password. Update DATABASE_URL in the project .env with the correct Supabase connection string, then restart the API.';
  }
  if (code === '3D000') {
    return 'The database in DATABASE_URL was not found. Check the Supabase connection string in the project .env.';
  }
  if (
    code?.startsWith('08') ||
    code === 'ENOTFOUND' ||
    code === 'ECONNREFUSED' ||
    code === 'ETIMEDOUT' ||
    isConnectionTimeout(error)
  ) {
    return 'The connection to Supabase timed out. If your network does not support IPv6, use the Supabase Session pooler connection string (port 5432) in DATABASE_URL, then restart the API.';
  }
  return 'The database is unavailable. Check DATABASE_URL and the Supabase connection, then restart the API.';
}

function bodyString(
  body: Record<string, unknown>,
  key: string,
  maximum: number,
  required = false,
): string | null | undefined {
  const value = body[key];
  if (value === undefined) return required ? undefined : null;
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim();
  if (!normalized && !required) return null;
  if (!normalized || normalized.length > maximum) return undefined;
  return normalized;
}

function parseContact(body: unknown): ContactInput | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const value = body as Record<string, unknown>;
  const kind = value.kind === undefined ? 'person' : value.kind;
  const name = bodyString(value, 'name', 160, true);
  const companyName = bodyString(value, 'companyName', 160);
  const email = bodyString(value, 'email', 254);
  const phone = bodyString(value, 'phone', 60);
  const jobTitle = bodyString(value, 'jobTitle', 120);
  const notes = bodyString(value, 'notes', 5000);
  const tags = value.tags === undefined ? [] : value.tags;
  if (
    (kind !== 'person' && kind !== 'company') ||
    name == null ||
    companyName === undefined ||
    email === undefined ||
    phone === undefined ||
    jobTitle === undefined ||
    notes === undefined ||
    !Array.isArray(tags) ||
    tags.length > 20 ||
    tags.some((tag) => typeof tag !== 'string' || tag.trim().length > 32)
  ) {
    return null;
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return {
    kind,
    name,
    companyName,
    email: email?.toLowerCase() ?? null,
    phone,
    jobTitle,
    tags: tags.map((tag: string) => tag.trim()).filter(Boolean),
    notes,
  };
}

function parseLead(body: unknown): LeadInput | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const value = body as Record<string, unknown>;
  const title = bodyString(value, 'title', 160, true);
  const contactName = bodyString(value, 'contactName', 160);
  const companyName = bodyString(value, 'companyName', 160);
  const email = bodyString(value, 'email', 254);
  const phone = bodyString(value, 'phone', 60);
  const notes = bodyString(value, 'notes', 5000);
  const stage = value.stage === undefined ? 'new' : value.stage;
  const expectedRevenue =
    value.expectedRevenue === undefined ? 0 : Number(value.expectedRevenue);
  const stages = ['new', 'qualified', 'proposal', 'won', 'lost'] as const;
  if (
    title == null ||
    contactName === undefined ||
    companyName === undefined ||
    email === undefined ||
    phone === undefined ||
    notes === undefined ||
    !stages.includes(stage as (typeof stages)[number]) ||
    !Number.isFinite(expectedRevenue) ||
    expectedRevenue < 0 ||
    expectedRevenue > 999999999999.99
  ) {
    return null;
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return {
    title,
    contactName,
    companyName,
    email: email?.toLowerCase() ?? null,
    phone,
    stage: stage as LeadInput['stage'],
    expectedRevenue,
    notes,
  };
}

function mapContact(row: QueryResultRow): Record<string, unknown> {
  return {
    id: row.id,
    kind: row.kind,
    name: row.name,
    companyName: row.company_name,
    email: row.email,
    phone: row.phone,
    jobTitle: row.job_title,
    tags: row.tags,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapLead(row: QueryResultRow): Record<string, unknown> {
  return {
    id: row.id,
    title: row.title,
    contactName: row.contact_name,
    companyName: row.company_name,
    email: row.email,
    phone: row.phone,
    stage: row.stage,
    expectedRevenue: Number(row.expected_revenue),
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAccountingAccount(row: QueryResultRow): Record<string, unknown> {
  const debitBalance = Number(row.debit_balance ?? 0);
  const isDebitNormal = row.account_type === 'asset' || row.account_type === 'expense';
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    accountType: row.account_type,
    balance: isDebitNormal ? debitBalance : -debitBalance,
    isSystem: row.is_system,
    isActive: row.is_active,
  };
}

async function ensureAccountingAccounts(userId: string): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const account of defaultAccountingAccounts) {
      await client.query(
        `INSERT INTO charvix_one.accounting_accounts
           (user_id, code, name, account_type, is_system)
         VALUES ($1, $2, $3, $4, true)
         ON CONFLICT (user_id, code) DO NOTHING`,
        [userId, account.code, account.name, account.type],
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

function tokenDigest(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function verificationDigest(code: string): string {
  return createHmac('sha256', verificationSecret).update(code).digest('hex');
}

function readCookie(request: Request, name: string): string | null {
  const cookieHeader = request.headers.cookie;
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) {
      try {
        return decodeURIComponent(rest.join('='));
      } catch {
        return null;
      }
    }
  }
  return null;
}

async function createSession(userId: string, response: Response): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + sessionDurationMs);
  await pool.query(
    `INSERT INTO charvix_one.sessions (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [userId, tokenDigest(token), expiresAt],
  );
  response.cookie(cookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: expiresAt,
  });
}

function clearSessionCookie(response: Response): void {
  response.clearCookie(cookieName, { httpOnly: true, sameSite: 'lax', path: '/' });
}

async function requireUser(
  request: AuthenticatedRequest,
  response: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = readCookie(request, cookieName);
    if (!token) {
      sendError(response, 401, 'Sign in to continue.');
      return;
    }
    const result = await pool.query(
      `SELECT users.id, users.email
       FROM charvix_one.sessions AS sessions
       JOIN charvix_one.users AS users ON users.id = sessions.user_id
       WHERE sessions.token_hash = $1 AND sessions.expires_at > now()`,
      [tokenDigest(token)],
    );
    if (!result.rowCount) {
      clearSessionCookie(response);
      sendError(response, 401, 'Your session has expired. Sign in again.');
      return;
    }
    request.user = result.rows[0] as User;
    next();
  } catch (error) {
    next(error);
  }
}

app.get('/health', async (_request, response, next) => {
  try {
    await pool.query('SELECT 1');
    response.json({ status: 'ok', database: 'connected' });
  } catch (error) {
    console.error('Database health check failed:', error);
    response.status(503).json({
      status: 'error',
      database: 'unavailable',
      message: databaseUnavailableMessage(error),
    });
  }
});

app.post('/v1/auth/register', async (request, response, next) => {
  try {
    const body = request.body as Record<string, unknown>;
    const email = bodyString(body, 'email', 254, true)?.toLowerCase();
    const password = bodyString(body, 'password', 128, true);
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      sendError(response, 400, 'Enter a valid email address.');
      return;
    }
    if (!password || password.length < 12) {
      sendError(response, 400, 'Password must be at least 12 characters.');
      return;
    }
    const salt = randomBytes(16).toString('hex');
    const hash = (await scrypt(password, salt, 64)) as Buffer;
    const passwordHash = `scrypt$${salt}$${hash.toString('hex')}`;
    const result = await pool.query(
      `INSERT INTO charvix_one.users (email, password_hash)
       VALUES ($1, $2)
       RETURNING id, email`,
      [email, passwordHash],
    );
    await createSession(result.rows[0].id, response);
    response.status(201).json({ user: result.rows[0] });
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      sendError(response, 409, 'An account already exists for that email.');
      return;
    }
    next(error);
  }
});

app.post('/v1/auth/login', async (request, response, next) => {
  try {
    const body = request.body as Record<string, unknown>;
    const email = bodyString(body, 'email', 254, true)?.toLowerCase();
    const password = bodyString(body, 'password', 128, true);
    if (!email || !password) {
      sendError(response, 400, 'Enter your email and password.');
      return;
    }
    const result = await pool.query(
      'SELECT id, email, password_hash FROM charvix_one.users WHERE email = $1',
      [email],
    );
    const row = result.rows[0];
    if (row) {
      const [algorithm, salt, storedHash] = String(row.password_hash).split('$');
      if (algorithm === 'scrypt' && salt && storedHash) {
        const computed = (await scrypt(password, salt, 64)) as Buffer;
        const expected = Buffer.from(storedHash, 'hex');
        if (expected.length === computed.length && timingSafeEqual(expected, computed)) {
          await createSession(row.id, response);
          response.json({ user: { id: row.id, email: row.email } });
          return;
        }
      }
    }
    sendError(response, 401, 'Email or password is incorrect.');
  } catch (error) {
    next(error);
  }
});

app.get('/v1/auth/session', requireUser, (request: AuthenticatedRequest, response) => {
  response.json({ user: request.user });
});

app.post('/v1/auth/logout', async (request, response, next) => {
  try {
    const token = readCookie(request, cookieName);
    if (token) {
      await pool.query('DELETE FROM charvix_one.sessions WHERE token_hash = $1', [
        tokenDigest(token),
      ]);
    }
    clearSessionCookie(response);
    response.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.get('/v1/onboarding', requireUser, async (request: AuthenticatedRequest, response, next) => {
  try {
    const result = await pool.query(
      `SELECT display_name, company_name, phone, selected_modules,
              email_verified_at, activated_at
       FROM charvix_one.user_onboarding WHERE user_id = $1`,
      [request.user?.id],
    );
    response.json({ onboarding: result.rows[0] ?? null });
  } catch (error) {
    next(error);
  }
});

app.put('/v1/onboarding', requireUser, async (request: AuthenticatedRequest, response, next) => {
  const body = request.body as Record<string, unknown>;
  const displayName = bodyString(body, 'displayName', 160, true);
  const companyName = bodyString(body, 'companyName', 160, true);
  const phone = bodyString(body, 'phone', 60);
  const modules = body.selectedModules;
  if (
    !displayName ||
    !companyName ||
    phone === undefined ||
    !Array.isArray(modules) ||
    modules.length < 1 ||
    modules.length > allowedModules.size ||
    modules.some((name) => typeof name !== 'string' || !allowedModules.has(name)) ||
    new Set(modules).size !== modules.length
  ) {
    sendError(response, 400, 'Add your name, company, and at least one valid app.');
    return;
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `INSERT INTO charvix_one.user_onboarding
         (user_id, display_name, company_name, phone, selected_modules)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id) DO UPDATE SET
         display_name = EXCLUDED.display_name,
         company_name = EXCLUDED.company_name,
         phone = EXCLUDED.phone,
         selected_modules = EXCLUDED.selected_modules,
         updated_at = now()
       RETURNING display_name, company_name, phone, selected_modules,
                 email_verified_at, activated_at`,
      [request.user?.id, displayName, companyName, phone, modules],
    );
    await client.query(
      `INSERT INTO charvix_one.onboarding_events (user_id, event_type, details)
       VALUES ($1, 'profile_saved', $2)`,
      [request.user?.id, JSON.stringify({ companyName, selectedModules: modules })],
    );
    await client.query('COMMIT');
    response.json({ onboarding: result.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    next(error);
  } finally {
    client.release();
  }
});

app.post(
  '/v1/onboarding/verification/send',
  requireUser,
  async (request: AuthenticatedRequest, response, next) => {
    if (process.env.NODE_ENV === 'production') {
      sendError(response, 503, 'Email delivery is not configured. Contact your administrator to enable verification.');
      return;
    }
    try {
      const code = String(randomInt(100000, 1000000));
      const codeHash = verificationDigest(code);
      const result = await pool.query(
        `UPDATE charvix_one.user_onboarding
         SET verification_code_hash = $2,
             verification_expires_at = now() + interval '15 minutes',
             verification_attempts = 0,
             updated_at = now()
         WHERE user_id = $1 AND email_verified_at IS NULL
         RETURNING user_id`,
        [request.user?.id, codeHash],
      );
      if (!result.rowCount) {
        sendError(response, 409, 'Save your onboarding profile before requesting a verification code.');
        return;
      }
      await pool.query(
        `INSERT INTO charvix_one.onboarding_events (user_id, event_type)
         VALUES ($1, 'verification_code_requested')`,
        [request.user?.id],
      );
      response.json({
        message: 'A development-only verification code is shown here because email delivery is not configured.',
        developmentCode: code,
      });
    } catch (error) {
      next(error);
    }
  },
);

app.post(
  '/v1/onboarding/verification/confirm',
  requireUser,
  async (request: AuthenticatedRequest, response, next) => {
    const code = bodyString(request.body as Record<string, unknown>, 'code', 6, true);
    if (!code || !/^\d{6}$/.test(code)) {
      sendError(response, 400, 'Enter the six-digit verification code.');
      return;
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(
        `SELECT verification_code_hash, verification_expires_at, verification_attempts,
                email_verified_at
         FROM charvix_one.user_onboarding
         WHERE user_id = $1 FOR UPDATE`,
        [request.user?.id],
      );
      const row = result.rows[0];
      if (row?.email_verified_at) {
        await client.query('COMMIT');
        response.json({ verified: true });
        return;
      }
      if (
        !row?.verification_code_hash ||
        !row.verification_expires_at ||
        new Date(row.verification_expires_at).getTime() <= Date.now() ||
        Number(row.verification_attempts) >= 5
      ) {
        await client.query('ROLLBACK');
        sendError(response, 400, 'The code has expired or reached its attempt limit. Request a new code.');
        return;
      }
      const submittedHash = Buffer.from(verificationDigest(code), 'hex');
      const expectedHash = Buffer.from(String(row.verification_code_hash), 'hex');
      if (!timingSafeEqual(submittedHash, expectedHash)) {
        await client.query(
          `UPDATE charvix_one.user_onboarding
           SET verification_attempts = verification_attempts + 1, updated_at = now()
           WHERE user_id = $1`,
          [request.user?.id],
        );
        await client.query('COMMIT');
        sendError(response, 400, 'That code is not correct. Check it and try again.');
        return;
      }
      await client.query(
        `UPDATE charvix_one.user_onboarding
         SET email_verified_at = now(), verification_code_hash = NULL,
             verification_expires_at = NULL, updated_at = now()
         WHERE user_id = $1`,
        [request.user?.id],
      );
      await client.query(
        `INSERT INTO charvix_one.onboarding_events (user_id, event_type)
         VALUES ($1, 'email_verified_in_development')`,
        [request.user?.id],
      );
      await client.query('COMMIT');
      response.json({ verified: true });
    } catch (error) {
      await client.query('ROLLBACK');
      next(error);
    } finally {
      client.release();
    }
  },
);

app.post(
  '/v1/onboarding/activate',
  requireUser,
  async (request: AuthenticatedRequest, response, next) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(
        `UPDATE charvix_one.user_onboarding
         SET activated_at = COALESCE(activated_at, now()), updated_at = now()
         WHERE user_id = $1 AND email_verified_at IS NOT NULL
         RETURNING activated_at`,
        [request.user?.id],
      );
      if (!result.rowCount) {
        await client.query('ROLLBACK');
        sendError(response, 409, 'Verify your email before activating the workspace.');
        return;
      }
      await client.query(
        `INSERT INTO charvix_one.onboarding_events (user_id, event_type)
         VALUES ($1, 'workspace_activated')`,
        [request.user?.id],
      );
      await client.query('COMMIT');
      response.json({ activatedAt: result.rows[0].activated_at });
    } catch (error) {
      await client.query('ROLLBACK');
      next(error);
    } finally {
      client.release();
    }
  },
);

app.post(
  '/v1/onboarding/invitations',
  requireUser,
  async (request: AuthenticatedRequest, response, next) => {
    const invitations = (request.body as Record<string, unknown>).invitations;
    if (
      !Array.isArray(invitations) ||
      invitations.length < 1 ||
      invitations.length > 10 ||
      invitations.some((item) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return true;
        const invite = item as Record<string, unknown>;
        return (
          typeof invite.email !== 'string' ||
          invite.email.trim().length > 254 ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invite.email.trim()) ||
          typeof invite.name !== 'string' ||
          !invite.name.trim() ||
          invite.name.trim().length > 160
        );
      })
    ) {
      sendError(response, 400, 'Enter up to 10 invitations with a name and valid email address.');
      return;
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const item of invitations) {
        const invite = item as { email: string; name: string };
        await client.query(
          `INSERT INTO charvix_one.onboarding_invitations (user_id, invitee_name, email)
           VALUES ($1, $2, $3)
           ON CONFLICT (user_id, email) DO UPDATE SET invitee_name = EXCLUDED.invitee_name`,
          [request.user?.id, invite.name.trim(), invite.email.trim().toLowerCase()],
        );
      }
      await client.query(
        `INSERT INTO charvix_one.onboarding_events (user_id, event_type, details)
         VALUES ($1, 'teammates_added', $2)`,
        [request.user?.id, JSON.stringify({ count: invitations.length, emailSent: false })],
      );
      await client.query('COMMIT');
      response.status(201).json({
        saved: invitations.length,
        message: 'Invitations were saved; email delivery is not configured, so no email was sent.',
      });
    } catch (error) {
      await client.query('ROLLBACK');
      next(error);
    } finally {
      client.release();
    }
  },
);

app.post(
  '/v1/onboarding/invitations/skip',
  requireUser,
  async (request: AuthenticatedRequest, response, next) => {
    try {
      await pool.query(
        `INSERT INTO charvix_one.onboarding_events (user_id, event_type)
         VALUES ($1, 'teammate_invites_skipped')`,
        [request.user?.id],
      );
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  },
);

app.get('/v1/onboarding/events', requireUser, async (request: AuthenticatedRequest, response, next) => {
  try {
    const result = await pool.query(
      `SELECT event_type, details, created_at
       FROM charvix_one.onboarding_events
       WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [request.user?.id],
    );
    response.json({ events: result.rows });
  } catch (error) {
    next(error);
  }
});

app.post(
  '/v1/onboarding/activity',
  requireUser,
  async (request: AuthenticatedRequest, response, next) => {
    const body = request.body as Record<string, unknown>;
    const event = bodyString(body, 'event', 40, true);
    const moduleName = bodyString(body, 'module', 80, true);
    if (
      (event !== 'module_opened' && event !== 'dashboard_opened') ||
      (event === 'module_opened' && (!moduleName || !allowedModules.has(moduleName)))
    ) {
      sendError(response, 400, 'Choose a valid app to open.');
      return;
    }
    try {
      await pool.query(
        `INSERT INTO charvix_one.onboarding_events (user_id, event_type, details)
         VALUES ($1, $2, $3)`,
        [
          request.user?.id,
          event,
          JSON.stringify(moduleName ? { module: moduleName } : {}),
        ],
      );
      response.status(201).json({ recorded: true });
    } catch (error) {
      next(error);
    }
  },
);

app.get(
  '/v1/accounting/overview',
  requireUser,
  async (request: AuthenticatedRequest, response, next) => {
    try {
      const userId = request.user!.id;
      await ensureAccountingAccounts(userId);
      const [accountResult, entryResult] = await Promise.all([
        pool.query(
          `SELECT a.id, a.code, a.name, a.account_type, a.is_system, a.is_active,
                  COALESCE(SUM(
                    CASE WHEN l.side = 'debit' THEN l.amount ELSE -l.amount END
                  ), 0)::text AS debit_balance
           FROM charvix_one.accounting_accounts AS a
           LEFT JOIN charvix_one.accounting_entry_lines AS l
             ON l.user_id = a.user_id AND l.account_id = a.id
           WHERE a.user_id = $1 AND a.is_active = true
           GROUP BY a.id
           ORDER BY a.code`,
          [userId],
        ),
        pool.query(
          `SELECT e.id, e.entry_date, e.description, e.reference, e.created_at,
                  MAX(CASE WHEN l.side = 'debit' THEN a.code END) AS debit_code,
                  MAX(CASE WHEN l.side = 'debit' THEN a.name END) AS debit_account,
                  MAX(CASE WHEN l.side = 'credit' THEN a.code END) AS credit_code,
                  MAX(CASE WHEN l.side = 'credit' THEN a.name END) AS credit_account,
                  MAX(l.amount)::text AS amount
           FROM charvix_one.accounting_entries AS e
           JOIN charvix_one.accounting_entry_lines AS l
             ON l.user_id = e.user_id AND l.entry_id = e.id
           JOIN charvix_one.accounting_accounts AS a
             ON a.user_id = l.user_id AND a.id = l.account_id
           WHERE e.user_id = $1
           GROUP BY e.id
           ORDER BY e.entry_date DESC, e.created_at DESC
           LIMIT 100`,
          [userId],
        ),
      ]);
      const accounts = accountResult.rows.map(mapAccountingAccount);
      const sumType = (type: AccountingAccountType) =>
        accounts
          .filter((account) => account.accountType === type)
          .reduce((sum, account) => sum + Number(account.balance), 0);
      const cashAccount = accounts.find((account) => account.code === '1000');
      response.json({
        accounts,
        entries: entryResult.rows.map((row) => ({
          id: row.id,
          entryDate: row.entry_date,
          description: row.description,
          reference: row.reference,
          debitCode: row.debit_code,
          debitAccount: row.debit_account,
          creditCode: row.credit_code,
          creditAccount: row.credit_account,
          amount: Number(row.amount),
          createdAt: row.created_at,
        })),
        summary: {
          cash: Number(cashAccount?.balance ?? 0),
          receivables: sumType('asset') - Number(cashAccount?.balance ?? 0),
          payables: sumType('liability'),
          income: sumType('income'),
          expenses: sumType('expense'),
          netIncome: sumType('income') - sumType('expense'),
          accountCount: accounts.length,
          entryCount: entryResult.rowCount ?? 0,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

app.get(
  '/v1/accounting/ledger',
  requireUser,
  async (request: AuthenticatedRequest, response, next) => {
    const accountId = request.query.accountId;
    if (accountId !== undefined && (typeof accountId !== 'string' || !uuidPattern.test(accountId))) {
      sendError(response, 400, 'Choose a valid account.');
      return;
    }
    try {
      await ensureAccountingAccounts(request.user!.id);
      const result = await pool.query(
        `SELECT e.id AS entry_id, e.entry_date, e.description, e.reference,
                l.side, l.amount::text AS amount,
                a.id AS account_id, a.code AS account_code, a.name AS account_name,
                (
                  SELECT a2.code || ' · ' || a2.name
                  FROM charvix_one.accounting_entry_lines AS other_line
                  JOIN charvix_one.accounting_accounts AS a2
                    ON a2.user_id = other_line.user_id AND a2.id = other_line.account_id
                  WHERE other_line.entry_id = e.id
                    AND other_line.side <> l.side
                  LIMIT 1
                ) AS counter_account
         FROM charvix_one.accounting_entries AS e
         JOIN charvix_one.accounting_entry_lines AS l
           ON l.user_id = e.user_id AND l.entry_id = e.id
         JOIN charvix_one.accounting_accounts AS a
           ON a.user_id = l.user_id AND a.id = l.account_id
         WHERE e.user_id = $1 AND ($2::uuid IS NULL OR a.id = $2)
         ORDER BY e.entry_date DESC, e.created_at DESC, l.side`,
        [request.user!.id, accountId ?? null],
      );
      response.json({
        ledger: result.rows.map((row) => ({
          entryId: row.entry_id,
          entryDate: row.entry_date,
          description: row.description,
          reference: row.reference,
          side: row.side,
          amount: Number(row.amount),
          accountId: row.account_id,
          accountCode: row.account_code,
          accountName: row.account_name,
          counterAccount: row.counter_account,
        })),
      });
    } catch (error) {
      next(error);
    }
  },
);

app.post(
  '/v1/accounting/accounts',
  requireUser,
  async (request: AuthenticatedRequest, response, next) => {
    const body = request.body as Record<string, unknown>;
    const code = bodyString(body, 'code', 8, true);
    const name = bodyString(body, 'name', 120, true);
    const accountType = body.accountType;
    if (
      !code ||
      !/^\d{3,8}$/.test(code) ||
      !name ||
      typeof accountType !== 'string' ||
      !accountingAccountTypes.has(accountType as AccountingAccountType)
    ) {
      sendError(response, 400, 'Enter a 3–8 digit account code, a name, and a valid account type.');
      return;
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(
        `INSERT INTO charvix_one.accounting_accounts
           (user_id, code, name, account_type)
         VALUES ($1, $2, $3, $4)
         RETURNING id, code, name, account_type, is_system, is_active`,
        [request.user!.id, code, name, accountType],
      );
      await client.query(
        `INSERT INTO charvix_one.accounting_events (user_id, event_type, details)
         VALUES ($1, 'account_created', $2)`,
        [request.user!.id, JSON.stringify({ code, name, accountType })],
      );
      await client.query('COMMIT');
      response.status(201).json({
        account: mapAccountingAccount({ ...result.rows[0], debit_balance: 0 }),
      });
    } catch (error) {
      await client.query('ROLLBACK');
      if (postgresErrorCode(error) === '23505') {
        sendError(response, 409, 'An account already uses that code.');
        return;
      }
      next(error);
    } finally {
      client.release();
    }
  },
);

app.post(
  '/v1/accounting/entries',
  requireUser,
  async (request: AuthenticatedRequest, response, next) => {
    const body = request.body as Record<string, unknown>;
    const entryDate = bodyString(body, 'entryDate', 10, true);
    const description = bodyString(body, 'description', 240, true);
    const reference = bodyString(body, 'reference', 80);
    const debitAccountId = bodyString(body, 'debitAccountId', 36, true);
    const creditAccountId = bodyString(body, 'creditAccountId', 36, true);
    const amount = typeof body.amount === 'number' ? body.amount : Number(body.amount);
    if (
      !entryDate ||
      !/^\d{4}-\d{2}-\d{2}$/.test(entryDate) ||
      new Date(`${entryDate}T00:00:00.000Z`).toISOString().slice(0, 10) !== entryDate ||
      !description ||
      reference === undefined ||
      !debitAccountId ||
      !uuidPattern.test(debitAccountId) ||
      !creditAccountId ||
      !uuidPattern.test(creditAccountId) ||
      debitAccountId === creditAccountId ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      amount > 999999999999.99 ||
      Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-8
    ) {
      sendError(response, 400, 'Check the date, description, accounts, and amount. The amount must be positive with up to two decimals.');
      return;
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const accounts = await client.query(
        `SELECT id, code, name, account_type
         FROM charvix_one.accounting_accounts
         WHERE user_id = $1 AND id = ANY($2::uuid[]) AND is_active = true
         FOR SHARE`,
        [request.user!.id, [debitAccountId, creditAccountId]],
      );
      if (accounts.rowCount !== 2) {
        await client.query('ROLLBACK');
        sendError(response, 400, 'Both accounts must exist in your active chart of accounts.');
        return;
      }
      const entry = await client.query(
        `INSERT INTO charvix_one.accounting_entries
           (user_id, entry_date, description, reference, created_by)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, entry_date, description, reference, created_at`,
        [request.user!.id, entryDate, description, reference, request.user!.id],
      );
      await client.query(
        `INSERT INTO charvix_one.accounting_entry_lines
           (user_id, entry_id, account_id, side, amount)
         VALUES ($1, $2, $3, 'debit', $5), ($1, $2, $4, 'credit', $5)`,
        [request.user!.id, entry.rows[0].id, debitAccountId, creditAccountId, amount],
      );
      await client.query(
        `INSERT INTO charvix_one.accounting_events (user_id, event_type, details)
         VALUES ($1, 'journal_entry_posted', $2)`,
        [
          request.user!.id,
          JSON.stringify({
            entryId: entry.rows[0].id,
            amount,
            debitAccountId,
            creditAccountId,
          }),
        ],
      );
      await client.query('COMMIT');
      response.status(201).json({
        entry: {
          id: entry.rows[0].id,
          entryDate: entry.rows[0].entry_date,
          description: entry.rows[0].description,
          reference: entry.rows[0].reference,
          amount,
        },
      });
    } catch (error) {
      await client.query('ROLLBACK');
      next(error);
    } finally {
      client.release();
    }
  },
);

app.get('/v1/crm/contacts', requireUser, async (request, response, next) => {
  try {
    const query = typeof request.query.q === 'string' ? request.query.q.trim() : '';
    if (query.length > 100) {
      sendError(response, 400, 'Search text must be 100 characters or fewer.');
      return;
    }
    const result = await pool.query(
      `SELECT * FROM charvix_one.contacts
       WHERE $1 = '' OR name ILIKE '%' || $1 || '%'
          OR company_name ILIKE '%' || $1 || '%'
          OR email ILIKE '%' || $1 || '%'
          OR phone ILIKE '%' || $1 || '%'
       ORDER BY updated_at DESC
       LIMIT 200`,
      [query],
    );
    response.json({ contacts: result.rows.map(mapContact) });
  } catch (error) {
    next(error);
  }
});

app.post('/v1/crm/contacts', requireUser, async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = parseContact(request.body);
    if (!input) {
      sendError(response, 400, 'Check the contact details and try again.');
      return;
    }
    const result = await pool.query(
      `INSERT INTO charvix_one.contacts
        (kind, name, company_name, email, phone, job_title, tags, notes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        input.kind,
        input.name,
        input.companyName,
        input.email,
        input.phone,
        input.jobTitle,
        input.tags,
        input.notes,
        request.user?.id,
      ],
    );
    response.status(201).json({ contact: mapContact(result.rows[0]) });
  } catch (error) {
    next(error);
  }
});

app.patch(
  '/v1/crm/contacts/:id',
  requireUser,
  async (request: AuthenticatedRequest, response, next) => {
    try {
    const contactId = request.params.id;
    if (typeof contactId !== 'string' || !uuidPattern.test(contactId)) {
      sendError(response, 400, 'Invalid contact ID.');
      return;
    }
      const input = parseContact(request.body);
      if (!input) {
        sendError(response, 400, 'Check the contact details and try again.');
        return;
      }
      const result = await pool.query(
        `UPDATE charvix_one.contacts
         SET kind = $2, name = $3, company_name = $4, email = $5, phone = $6,
             job_title = $7, tags = $8, notes = $9, updated_at = now()
         WHERE id = $1
         RETURNING *`,
        [
          contactId,
          input.kind,
          input.name,
          input.companyName,
          input.email,
          input.phone,
          input.jobTitle,
          input.tags,
          input.notes,
        ],
      );
      if (!result.rowCount) {
        sendError(response, 404, 'Contact not found.');
        return;
      }
      response.json({ contact: mapContact(result.rows[0]) });
    } catch (error) {
      next(error);
    }
  },
);

app.delete(
  '/v1/crm/contacts/:id',
  requireUser,
  async (request, response, next) => {
    try {
      const contactId = request.params.id;
      if (typeof contactId !== 'string' || !uuidPattern.test(contactId)) {
        sendError(response, 400, 'Invalid contact ID.');
        return;
      }
      const result = await pool.query(
        'DELETE FROM charvix_one.contacts WHERE id = $1',
        [contactId],
      );
      if (!result.rowCount) {
        sendError(response, 404, 'Contact not found.');
        return;
      }
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  },
);

app.get('/v1/crm/leads', requireUser, async (request, response, next) => {
  try {
    const result = await pool.query(
      `SELECT * FROM charvix_one.leads
       ORDER BY updated_at DESC
       LIMIT 300`,
    );
    response.json({ leads: result.rows.map(mapLead) });
  } catch (error) {
    next(error);
  }
});

app.post('/v1/crm/leads', requireUser, async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = parseLead(request.body);
    if (!input) {
      sendError(response, 400, 'Check the opportunity details and try again.');
      return;
    }
    const result = await pool.query(
      `INSERT INTO charvix_one.leads
        (title, contact_name, company_name, email, phone, stage,
         expected_revenue, notes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        input.title,
        input.contactName,
        input.companyName,
        input.email,
        input.phone,
        input.stage,
        input.expectedRevenue,
        input.notes,
        request.user?.id,
      ],
    );
    response.status(201).json({ lead: mapLead(result.rows[0]) });
  } catch (error) {
    next(error);
  }
});

app.patch(
  '/v1/crm/leads/:id',
  requireUser,
  async (request, response, next) => {
    try {
      const leadId = request.params.id;
      if (typeof leadId !== 'string' || !uuidPattern.test(leadId)) {
        sendError(response, 400, 'Invalid opportunity ID.');
        return;
      }
      const input = parseLead(request.body);
      if (!input) {
        sendError(response, 400, 'Check the opportunity details and try again.');
        return;
      }
      const result = await pool.query(
        `UPDATE charvix_one.leads
         SET title = $2, contact_name = $3, company_name = $4, email = $5,
             phone = $6, stage = $7, expected_revenue = $8, notes = $9,
             updated_at = now()
         WHERE id = $1
         RETURNING *`,
        [
          leadId,
          input.title,
          input.contactName,
          input.companyName,
          input.email,
          input.phone,
          input.stage,
          input.expectedRevenue,
          input.notes,
        ],
      );
      if (!result.rowCount) {
        sendError(response, 404, 'Opportunity not found.');
        return;
      }
      response.json({ lead: mapLead(result.rows[0]) });
    } catch (error) {
      next(error);
    }
  },
);

app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
  console.error('Request failed:', error);
  if (response.headersSent) return;
  const code = postgresErrorCode(error);
  if (
    code === '28P01' ||
    code === '3D000' ||
    code?.startsWith('08') ||
    code === 'ENOTFOUND' ||
    code === 'ECONNREFUSED' ||
    code === 'ETIMEDOUT' ||
    isConnectionTimeout(error)
  ) {
    sendError(response, 503, databaseUnavailableMessage(error));
    return;
  }
  sendError(response, 500, 'The server could not complete this request.');
});

const server = app.listen(port, '127.0.0.1', () => {
  console.log(`CHARVIX ONE API listening on http://127.0.0.1:${port}`);
});

async function shutdown(): Promise<void> {
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
