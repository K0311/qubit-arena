const KEY = 'qa.auth';

/**
 * The account's auth token (P-6.1), in localStorage so every tab and the next visit stay signed
 * in. It proves who you are; the per-tab session token (sessionStorage) still decides the seat.
 */
export const authToken = {
  get(): string | null {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  },
  set(token: string): void {
    try {
      localStorage.setItem(KEY, token);
    } catch {
      // Private mode: signed in for this visit only.
    }
  },
  clear(): void {
    try {
      localStorage.removeItem(KEY);
    } catch {
      // Nothing stored.
    }
  },
};
