export type LifePillarLogType =
  | "career"
  | "business"
  | "health"
  | "communication"
  | "relationships"
  | "travel";
export type LifePillarLog = {
  id: string;
  userId: string;
  type: LifePillarLogType;
  title: string;
  details: string;
  occurredOn: string;
  minutes: number | null;
  targetAmount: number | null;
  confidence: number | null;
  status: string;
  createdAt: string;
  updatedAt: string;
};
