import { describe, expect, it } from 'vitest';
import { daysTo2030 } from './days';
import { readEnv } from './env';

describe('daysTo2030', () => {
  it('counts calendar days', () => expect(daysTo2030(new Date(2029, 11, 31, 23, 59))).toBe(1));
  it('never goes negative', () => expect(daysTo2030(new Date(2031, 0, 1))).toBe(0));
});
describe('readEnv', () => {
  it('rejects missing values', () => expect(readEnv({})).toBeNull());
});
