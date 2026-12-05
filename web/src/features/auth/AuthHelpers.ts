// src/features/auth/AuthHelpers.ts
// Access token is now stored in memory (Zustand store) only.
// This module provides get/set/clear for the in-memory store.
// The store is the single source of truth for the access token.

let accessToken: string | null = null;

export const getAccessToken = (): string | null => accessToken;

export const setAccessToken = (token: string): void => {
  accessToken = token;
};

export const clearAccess = (): void => {
  accessToken = null;
};
