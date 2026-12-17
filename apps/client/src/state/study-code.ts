const KEY = 'qa.study';

/**
 * The participant code of the study this tab is doing (P-7.3). Per tab, like the session
 * token, so a new server session (restart) can reopen the same study without asking again.
 */
export const studyCode = {
  get(): string | null {
    try {
      return sessionStorage.getItem(KEY);
    } catch {
      return null;
    }
  },
  set(code: string): void {
    try {
      sessionStorage.setItem(KEY, code);
    } catch {
      // Private mode: the study still works for this visit.
    }
  },
  clear(): void {
    try {
      sessionStorage.removeItem(KEY);
    } catch {
      // Nothing stored.
    }
  },
};
