import { describe, it, expect, beforeEach, vi } from 'vitest';
import { getAccessToken, setAccessToken, clearAccess } from './AuthHelpers';

describe('AuthHelpers (in-memory access token)', () => {
  beforeEach(() => {
    clearAccess();
    localStorage.clear();
  });

  it('stores, returns, and clears the access token in memory without touching localStorage', () => {
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    const getItemSpy = vi.spyOn(Storage.prototype, 'getItem');
    const removeItemSpy = vi.spyOn(Storage.prototype, 'removeItem');

    expect(getAccessToken()).toBeNull();

    setAccessToken('mem-token-123');
    expect(getAccessToken()).toBe('mem-token-123');

    clearAccess();
    expect(getAccessToken()).toBeNull();

    expect(setItemSpy).not.toHaveBeenCalled();
    expect(getItemSpy).not.toHaveBeenCalled();
    expect(removeItemSpy).not.toHaveBeenCalled();
    expect(localStorage.getItem('accessToken')).toBeNull();
  });
});
