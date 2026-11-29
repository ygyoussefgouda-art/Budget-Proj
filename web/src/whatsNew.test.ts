import { describe, expect, it } from 'vitest';
import { newer, unseen } from './whatsNew';

describe("what's new", () => {
  it('compares versions', () => {
    expect(newer('3.0.0', '2.8.1')).toBe(true);
    expect(newer('2.10.0', '2.9.9')).toBe(true);
    expect(newer('2.8.1', '2.8.1')).toBe(false);
  });
  it('shows only releases after the last one seen, up to the running version', () => {
    expect(unseen('2.8.1', '3.0.0').map((r) => r.version)).toEqual(['3.0.0']);
    expect(unseen('2.6.0', '3.0.0').map((r) => r.version)).toEqual(['3.0.0', '2.8.0', '2.7.0']);
    expect(unseen('3.0.0', '3.0.0')).toEqual([]);
    expect(unseen('2.8.1', '2.8.1')).toEqual([]); // notes for a version not running yet stay hidden
  });
});
