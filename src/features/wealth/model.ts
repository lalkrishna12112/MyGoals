export type FinancialEntryType =
  | "income"
  | "expense"
  | "savings"
  | "investment";
export type FinancialEntry = {
  id: string;
  userId: string;
  entryType: FinancialEntryType;
  amount: number;
  currency: string;
  category: string;
  description: string;
  occurredOn: string;
  createdAt: string;
  updatedAt: string;
};
export type Asset = {
  id: string;
  userId: string;
  name: string;
  assetType: "cash" | "property" | "investment" | "business" | "other";
  currency: string;
  notes: string;
  currentValue: number;
  valuedOn: string | null;
  createdAt: string;
  updatedAt: string;
};
export type Liability = {
  id: string;
  userId: string;
  name: string;
  liabilityType: "loan" | "credit" | "mortgage" | "other";
  currency: string;
  notes: string;
  currentBalance: number;
  valuedOn: string | null;
  createdAt: string;
  updatedAt: string;
};
