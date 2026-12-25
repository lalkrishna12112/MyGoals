import { z } from "zod";

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const decimalAmount = z.coerce.number().finite().min(0).max(1_000_000_000_000);

export const FinancialEntrySchema = z.object({
  entryType: z.enum(["income", "expense", "savings", "investment"]),
  amount: decimalAmount,
  currency: z.string().length(3).default("INR"),
  category: z.string().trim().max(60).default(""),
  description: z.string().trim().max(300).default(""),
  occurredOn: dateKey,
});

export const AssetSchema = z.object({
  name: z.string().trim().min(1).max(100),
  assetType: z.enum(["cash", "property", "investment", "business", "other"]),
  value: decimalAmount,
  currency: z.string().length(3).default("INR"),
  valuedOn: dateKey,
  notes: z.string().trim().max(500).default(""),
});

export const LiabilitySchema = z.object({
  name: z.string().trim().min(1).max(100),
  liabilityType: z.enum(["loan", "credit", "mortgage", "other"]),
  balance: decimalAmount,
  currency: z.string().length(3).default("INR"),
  valuedOn: dateKey,
  notes: z.string().trim().max(500).default(""),
});

export function calculateNetWorth(assets: number, liabilities: number): number {
  return Math.round((assets - liabilities) * 100) / 100;
}
export function calculateMonthlySavings(
  income: number,
  expenses: number,
): number {
  return Math.round((income - expenses) * 100) / 100;
}
export function calculateSavingsRate(
  income: number,
  savings: number,
): number | null {
  if (income <= 0) return null;
  return Math.round((savings / income) * 1000) / 10;
}
