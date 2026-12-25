import { describe, expect, it } from "vitest";
import {
  calculateMonthlySavings,
  calculateNetWorth,
  calculateSavingsRate,
} from "./wealth";

describe("wealth calculations", () => {
  it("calculates net worth without introducing a negative result assumption", () => {
    expect(calculateNetWorth(250000, 50000)).toBe(200000);
    expect(calculateNetWorth(40000, 50000)).toBe(-10000);
  });
  it("calculates monthly savings as income minus expenses", () => {
    expect(calculateMonthlySavings(80000, 52000)).toBe(28000);
  });
  it("returns no savings rate when income is not positive", () => {
    expect(calculateSavingsRate(0, 10000)).toBeNull();
    expect(calculateSavingsRate(80000, 28000)).toBe(35);
  });
});
