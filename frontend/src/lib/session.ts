const SESSION_TOKEN_KEY = "droplink_session_token";
const DELETION_TOKENS_KEY = "droplink_deletion_tokens";
const ACCESS_TOKENS_KEY = "droplink_share_access_tokens";

export function getSessionToken(): string | null {
  try {
    return localStorage.getItem(SESSION_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setSessionToken(token: string): void {
  try {
    localStorage.setItem(SESSION_TOKEN_KEY, token);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function saveDeletionToken(shareId: string, deletionToken: string): void {
  try {
    const raw = localStorage.getItem(DELETION_TOKENS_KEY);
    const map: Record<string, string> = raw ? JSON.parse(raw) : {};
    map[shareId] = deletionToken;
    localStorage.setItem(DELETION_TOKENS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

export function getDeletionToken(shareId: string): string | null {
  try {
    const raw = localStorage.getItem(DELETION_TOKENS_KEY);
    if (!raw) return null;
    const map: Record<string, string> = JSON.parse(raw);
    return map[shareId] ?? null;
  } catch {
    return null;
  }
}

export function removeDeletionToken(shareId: string): void {
  try {
    const raw = localStorage.getItem(DELETION_TOKENS_KEY);
    if (!raw) return;
    const map: Record<string, string> = JSON.parse(raw);
    delete map[shareId];
    localStorage.setItem(DELETION_TOKENS_KEY, JSON.stringify(map));
  } catch {
    // Ignore
  }
}

export function saveShareAccessToken(shareId: string, token: string): void {
  try {
    const raw = sessionStorage.getItem(ACCESS_TOKENS_KEY);
    const map: Record<string, string> = raw ? JSON.parse(raw) : {};
    map[shareId] = token;
    sessionStorage.setItem(ACCESS_TOKENS_KEY, JSON.stringify(map));
  } catch {
    // Ignore
  }
}

export function getShareAccessToken(shareId: string): string | null {
  try {
    const raw = sessionStorage.getItem(ACCESS_TOKENS_KEY);
    if (!raw) return null;
    const map: Record<string, string> = JSON.parse(raw);
    return map[shareId] ?? null;
  } catch {
    return null;
  }
}

export function removeShareAccessToken(shareId: string): void {
  try {
    const raw = sessionStorage.getItem(ACCESS_TOKENS_KEY);
    if (!raw) return;
    const map: Record<string, string> = JSON.parse(raw);
    delete map[shareId];
    sessionStorage.setItem(ACCESS_TOKENS_KEY, JSON.stringify(map));
  } catch {
    // Ignore
  }
}
