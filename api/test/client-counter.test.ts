import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClientCounter } from '../src/http/client-counter.js';

describe('client counter', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('refuses past the limit and tells how long to wait', () => {
    const counter = new ClientCounter(60_000);
    expect(counter.take('a', 2)).toEqual({ count: 1, resetIn: 60, wait: 0 });
    vi.advanceTimersByTime(20_000);
    expect(counter.take('a', 2).wait).toBe(0);
    expect(counter.take('a', 2)).toEqual({ count: 3, resetIn: 40, wait: 40 });
    expect(counter.take('b', 2).wait).toBe(0);
    vi.advanceTimersByTime(40_000);
    expect(counter.take('a', 2)).toEqual({ count: 1, resetIn: 60, wait: 0 });
  });

  it('forgets a client when its window ends', () => {
    const counter = new ClientCounter(60_000);
    counter.take('a', 1);
    counter.take('b', 1);
    vi.advanceTimersByTime(60_000);
    counter.take('c', 1);
    expect(counter.size).toBe(1);
  });

  it('never holds more clients than it may, and still serves a new one', () => {
    const counter = new ClientCounter(60_000, 100);
    for (let i = 0; i < 1000; i++) expect(counter.take(`client ${i}`, 1).wait).toBe(0);
    expect(counter.size).toBe(100);
    expect(counter.take('client 999', 1).wait).toBe(60);
    expect(counter.take('someone new', 1).wait).toBe(0);
  });
});
