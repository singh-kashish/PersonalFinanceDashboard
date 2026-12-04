import { refreshQueue } from './refreshQueue';
import { vi, describe, it, expect, beforeEach } from 'vitest';

describe('refreshQueue', () => {
  beforeEach(() => {
    refreshQueue.setRefreshing(false);
    // Note: pendingRequests is not exposed, tests rely on process() clearing the queue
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
    refreshQueue.process('token2');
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

  it('clears the queue and continues notifying remaining callbacks if one throws', () => {
    const throwingCb = vi.fn(() => {
      throw new Error('boom');
    });
    const healthyCb = vi.fn();

    refreshQueue.push(throwingCb);
    refreshQueue.push(healthyCb);

    expect(() => refreshQueue.process('token-1')).not.toThrow();
    expect(healthyCb).toHaveBeenCalledWith('token-1');

    // Subsequent process must not re-invoke any callback (no leaked refs)
    refreshQueue.process('token-2');
    expect(throwingCb).toHaveBeenCalledTimes(1);
    expect(healthyCb).toHaveBeenCalledTimes(1);
  });

  it('caps pending requests so the module-level queue cannot grow unbounded', () => {
    const overflowCb = vi.fn();

    for (let i = 0; i < 100; i += 1) {
      refreshQueue.push(vi.fn());
    }
    refreshQueue.push(overflowCb);

    expect(overflowCb).toHaveBeenCalledWith(null);
    refreshQueue.clear();
  });
});
