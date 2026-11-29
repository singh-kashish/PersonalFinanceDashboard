import { refreshQueue } from './refreshQueue';
import { vi, describe, it, expect, beforeEach } from 'vitest';

describe('refreshQueue', () => {
  beforeEach(() => {
    // Reset queue state
    refreshQueue.setRefreshing(false);
    // Access private property for testing
    (refreshQueue as any).pendingRequests = [];
  });

  it('starts with isRefreshing false', () => {
    expect(refreshQueue.isRefreshing).toBe(false);
  });

  it('sets isRefreshing', () => {
    refreshQueue.setRefreshing(true);
    expect(refreshQueue.isRefreshing).toBe(true);
    refreshQueue.setRefreshing(false);
    expect(refreshQueue.isRefreshing).toBe(false);
  });

  it('queues callbacks and processes them', () => {
    const cb1 = vi.fn();
    const cb2 = vi.fn();

    refreshQueue.push(cb1);
    refreshQueue.push(cb2);

    refreshQueue.process('new-token');

    expect(cb1).toHaveBeenCalledWith('new-token');
    expect(cb2).toHaveBeenCalledWith('new-token');
  });

  it('clears queue after process', () => {
    const cb = vi.fn();
    refreshQueue.push(cb);
    refreshQueue.process('token');
    refreshQueue.process('token2'); // Second process should not call cb again
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('handles null token', () => {
    const cb = vi.fn();
    refreshQueue.push(cb);
    refreshQueue.process(null);
    expect(cb).toHaveBeenCalledWith(null);
  });

  it('multiple concurrent 401s queue correctly', () => {
    const callbacks = Array.from({ length: 5 }, () => vi.fn());
    callbacks.forEach(cb => refreshQueue.push(cb));

    refreshQueue.process('shared-token');

    callbacks.forEach(cb => {
      expect(cb).toHaveBeenCalledWith('shared-token');
    });
  });
});
