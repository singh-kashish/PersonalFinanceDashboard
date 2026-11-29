import { useErrorStore } from './useErrorStore';
import { vi, describe, it, expect, beforeEach } from 'vitest';

describe('useErrorStore', () => {
  beforeEach(() => {
    useErrorStore.setState({ globalErrorType: 'none', message: null });
  });

  it('starts with no error', () => {
    const state = useErrorStore.getState();
    expect(state.globalErrorType).toBe('none');
    expect(state.message).toBeNull();
  });

  it('sets network-offline error', () => {
    useErrorStore.getState().setGlobalError('network-offline', 'You are offline');
    const state = useErrorStore.getState();
    expect(state.globalErrorType).toBe('network-offline');
    expect(state.message).toBe('You are offline');
  });

  it('sets server-unreachable error', () => {
    useErrorStore.getState().setGlobalError('server-unreachable', 'Server down');
    const state = useErrorStore.getState();
    expect(state.globalErrorType).toBe('server-unreachable');
    expect(state.message).toBe('Server down');
  });

  it('clears error', () => {
    useErrorStore.getState().setGlobalError('network-offline', 'Offline');
    useErrorStore.getState().clearGlobalError();
    const state = useErrorStore.getState();
    expect(state.globalErrorType).toBe('none');
    expect(state.message).toBeNull();
  });

  it('overwrites previous error', () => {
    useErrorStore.getState().setGlobalError('network-offline', 'Offline');
    useErrorStore.getState().setGlobalError('server-unreachable', 'Server down');
    const state = useErrorStore.getState();
    expect(state.globalErrorType).toBe('server-unreachable');
  });
});
