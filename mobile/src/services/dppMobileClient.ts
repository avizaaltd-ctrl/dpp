import {
  createAvizaaDppClient,
  type AuthSession,
  type TokenStorageAdapter,
} from '@avizaa/dpp-core';

const SESSION_KEY = 'avizaa_dpp_mobile_session';

/**
 * Creates a mobile-ready Avizaa DPP API client backed by native secure storage
 * (e.g. expo-secure-store / iOS Keychain / Android Keystore).
 */
export function createMobileDppService(config: {
  apiBaseUrl: string;
  storage: TokenStorageAdapter;
}) {
  async function loadSession(): Promise<AuthSession | null> {
    const raw = await config.storage.getItem(SESSION_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as AuthSession;
    } catch {
      return null;
    }
  }

  const client = createAvizaaDppClient({
    baseUrl: config.apiBaseUrl,
    getToken: async () => (await loadSession())?.token ?? null,
  });

  return {
    client,
    loadSession,
    async signIn(email: string, password: string): Promise<AuthSession> {
      const session = await client.login(email, password);
      await config.storage.setItem(SESSION_KEY, JSON.stringify(session));
      return session;
    },
    async signOut(): Promise<void> {
      await config.storage.removeItem(SESSION_KEY);
    },
  };
}
