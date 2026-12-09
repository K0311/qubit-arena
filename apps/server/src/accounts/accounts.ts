import { createHmac, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { AccountStore, UserRecord } from './store';

export type SignedIn = { user: UserRecord; authToken: string };

export type AccountsOptions = {
  /** HMAC key for auth tokens. Changing it signs everyone out. */
  secret: string;
  /** bcrypt work factor; 10 takes about 70 ms in pure JS. Tests use 4. */
  bcryptCost?: number;
  /** How long a token lets a browser sign in again without the password. */
  tokenTtlMs?: number;
  /** Wall clock in milliseconds. */
  now?: () => number;
};

const DAY = 24 * 3600 * 1000;
export const TOKEN_TTL_MS = 30 * DAY;

/**
 * Sign-up, sign-in and auth tokens (P-6.1) on top of an AccountStore. Passwords are kept only as
 * bcrypt hashes. A token is `v1.<userId>.<expiresAt>.<HMAC>`: the server checks it without a
 * table, so it works across restarts as long as the secret stays the same.
 */
export class Accounts {
  private readonly cost: number;
  private readonly ttl: number;
  private readonly now: () => number;
  /** Compared against when the name is unknown, so both failures take the same time. */
  private dummyHash: string | null = null;

  constructor(
    readonly store: AccountStore,
    private readonly options: AccountsOptions,
  ) {
    if (options.secret.length < 16) throw new Error('auth secret must be at least 16 characters');
    this.cost = options.bcryptCost ?? 10;
    this.ttl = options.tokenTtlMs ?? TOKEN_TTL_MS;
    this.now = options.now ?? Date.now;
  }

  async register(name: string, password: string): Promise<SignedIn | 'NAME_TAKEN'> {
    const hash = await bcrypt.hash(password, this.cost);
    const user = await this.store.createUser(name, hash);
    return user === 'NAME_TAKEN' ? user : this.signedIn(user);
  }

  /** null for a wrong password and for an unknown name alike. */
  async login(name: string, password: string): Promise<SignedIn | null> {
    const user = await this.store.findUserByName(name);
    this.dummyHash ??= await bcrypt.hash('not a real password', this.cost);
    const ok = await bcrypt.compare(password, user?.passwordHash ?? this.dummyHash);
    return user && ok ? this.signedIn(user) : null;
  }

  /** A valid, unexpired token for an account that still exists; returns a fresh token. */
  async resume(authToken: string): Promise<SignedIn | null> {
    const userId = this.verify(authToken);
    if (userId === null) return null;
    const user = await this.store.getUser(userId);
    return user ? this.signedIn(user) : null;
  }

  private signedIn(user: UserRecord): SignedIn {
    return { user, authToken: this.sign(user.id) };
  }

  private mac(body: string): string {
    return createHmac('sha256', this.options.secret).update(body).digest('base64url');
  }

  private sign(userId: number): string {
    const body = `v1.${userId}.${this.now() + this.ttl}`;
    return `${body}.${this.mac(body)}`;
  }

  private verify(token: string): number | null {
    const m = /^(v1\.(\d{1,12})\.(\d{1,16}))\.([\w-]{43})$/.exec(token);
    if (!m) return null;
    const [, body, id, expires, mac] = m;
    const want = Buffer.from(this.mac(body!));
    const got = Buffer.from(mac!);
    if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
    if (Number(expires) <= this.now()) return null;
    return Number(id);
  }
}
