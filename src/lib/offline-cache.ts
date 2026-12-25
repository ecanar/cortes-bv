import type { AccountSummary, Transaction } from "@/types";

const ACCOUNTS_KEY = "cortesbv_cache_accounts_v1";
const TX_KEY_PREFIX = "cortesbv_cache_tx_v1_";

interface CachedPayload<T> {
  savedAt: string;
  data: T;
}

export function saveAccountsCache(accounts: AccountSummary[]): void {
  try {
    const payload: CachedPayload<AccountSummary[]> = {
      savedAt: new Date().toISOString(),
      data: accounts,
    };
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(payload));
  } catch {
    // Ignorar cuotas llenas o modo privado
  }
}

export function loadAccountsCache(): CachedPayload<AccountSummary[]> | null {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as CachedPayload<AccountSummary[]>;
  } catch {
    return null;
  }
}

export interface AccountTxCacheData {
  account: AccountSummary;
  transactions: Transaction[];
  availableMonths: string[];
}

export function saveAccountTxCache(accountId: string, data: AccountTxCacheData): void {
  try {
    const payload: CachedPayload<AccountTxCacheData> = {
      savedAt: new Date().toISOString(),
      data,
    };
    localStorage.setItem(`${TX_KEY_PREFIX}${accountId}`, JSON.stringify(payload));
  } catch {
    // Ignorar cuotas llenas
  }
}

export function loadAccountTxCache(accountId: string): CachedPayload<AccountTxCacheData> | null {
  try {
    const raw = localStorage.getItem(`${TX_KEY_PREFIX}${accountId}`);
    if (!raw) return null;
    return JSON.parse(raw) as CachedPayload<AccountTxCacheData>;
  } catch {
    return null;
  }
}
