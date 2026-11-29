import { isNetworkError, reportIfServerUnreachable, clearServerUnreachable } from './networkStatus';
import { useErrorStore } from '@/features/error/useErrorStore';
import { createAxiosError } from '@/test/axiosError';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

describe('networkStatus', () => {
  beforeEach(() => {
    useErrorStore.setState({ globalErrorType: 'none', message: null });
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('isNetworkError', () => {
    it('returns true for error without response property', () => {
      const err = new Error('Network error');
      expect(isNetworkError(err)).toBe(true);
    });

    it('returns true for error with undefined response', () => {
      const err = { response: undefined };
      expect(isNetworkError(err)).toBe(true);
    });

    it('returns false for error with response object', () => {
      const err = { response: { status: 404 } };
      expect(isNetworkError(err)).toBe(false);
    });

    it('returns false for axios error with response', () => {
      const err = createAxiosError(404);
      expect(isNetworkError(err)).toBe(false);
    });

    it('returns false for axios error with status 0 (no response)', () => {
      const err = createAxiosError(0);
      err.response = undefined;
      expect(isNetworkError(err)).toBe(true);
    });
  });

  describe('reportIfServerUnreachable', () => {
    it('sets server-unreachable when online and network error', () => {
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
      const err = new Error('Network error');
      reportIfServerUnreachable(err);
      const state = useErrorStore.getState();
      expect(state.globalErrorType).toBe('server-unreachable');
    });

    it('does not set error when offline (user connectivity issue)', () => {
      Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
      const err = new Error('Network error');
      reportIfServerUnreachable(err);
      const state = useErrorStore.getState();
      expect(state.globalErrorType).toBe('none');
    });

    it('does not set error for 404 response', () => {
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
      const err = createAxiosError(404);
      reportIfServerUnreachable(err);
      const state = useErrorStore.getState();
      expect(state.globalErrorType).toBe('none');
    });

    it('does not set error for 500 response (server responded)', () => {
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
      const err = createAxiosError(500);
      reportIfServerUnreachable(err);
      const state = useErrorStore.getState();
      expect(state.globalErrorType).toBe('none');
    });
  });

  describe('clearServerUnreachable', () => {
    it('clears server-unreachable error', () => {
      useErrorStore.getState().setGlobalError('server-unreachable', 'Server down');
      clearServerUnreachable();
      const state = useErrorStore.getState();
      expect(state.globalErrorType).toBe('none');
    });

    it('does not clear network-offline error', () => {
      useErrorStore.getState().setGlobalError('network-offline', 'Offline');
      clearServerUnreachable();
      const state = useErrorStore.getState();
      expect(state.globalErrorType).toBe('network-offline');
    });

    it('is idempotent', () => {
      clearServerUnreachable();
      clearServerUnreachable();
      const state = useErrorStore.getState();
      expect(state.globalErrorType).toBe('none');
    });
  });
});
