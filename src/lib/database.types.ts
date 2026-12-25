export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

type MutableTable<Row> = {
  Row: Row;
  Insert: Partial<Row>;
  Update: Partial<Row>;
  Relationships: [];
};

type UserRow = {
  id: string;
  user_id: string;
  created_at: string;
  updated_at: string;
  version: number;
};

type ProfileRow = UserRow & {
  level: number;
  available_minutes: number;
  available_minutes_weekday: number;
  available_minutes_weekend: number;
  timezone: string;
  currency: string;
  day_start_time: string;
  work_days: number[];
  theme: "light" | "system";
  wealth_target_amount: number | null;
  wealth_target_date: string | null;
  deleted_at: string | null;
};

type PillarRow = UserRow & {
  name: string;
  slug: string;
  sort_order: number;
  enabled: boolean;
  deleted_at: string | null;
};
type GoalRow = UserRow & {
  pillar_id: string;
  title: string;
  description: string;
  status: "active" | "paused" | "completed" | "archived";
  priority: number;
  target_date: string | null;
  target_value: number | null;
  progress_value: number | null;
  target_unit: string | null;
  next_action: string;
  next_action_minutes: number;
  notes: string;
  deleted_at: string | null;
};
type MilestoneRow = UserRow & {
  goal_id: string;
  title: string;
  description: string;
  target_date: string | null;
  status: "pending" | "completed" | "cancelled";
  completed_at: string | null;
  deleted_at: string | null;
};
type DailyPlanRow = UserRow & {
  local_date: string;
  timezone: string;
  available_minutes: number;
  reflection: string;
};
type TaskRow = UserRow & {
  plan_id: string;
  goal_id: string | null;
  milestone_id: string | null;
  template_id: string | null;
  title: string;
  description: string;
  pillar: string;
  estimated_minutes: number;
  difficulty: number;
  scheduled_date: string;
  status: "pending" | "completed" | "skipped";
  completed_at: string | null;
  source: "rule_engine" | "user_created" | "ai_suggestion";
  manually_edited: boolean;
  deleted_at: string | null;
};
type TaskLogRow = {
  id: string;
  user_id: string;
  task_id: string;
  idempotency_key: string;
  local_date: string;
  event_type: "completed" | "skipped";
  occurred_at: string;
  created_at: string;
};
type HabitRow = UserRow & {
  pillar_id: string;
  title: string;
  target_per_week: number;
  scheduled_days: number[];
  active: boolean;
};
type HabitLogRow = {
  idempotency_key: string;
  user_id: string;
  habit_id: string;
  local_date: string;
  completed_at: string;
  reflection: string;
  created_at: string;
};
type WeeklyReviewRow = UserRow & {
  week_start: string;
  completion_rate: number;
  completed_count: number;
  eligible_count: number;
  missed_count: number;
  most_consistent_pillar: string | null;
  least_active_pillar: string | null;
  goals_moved: string[];
  obstacles: string;
  recommendations: Json;
  next_week_focus: string;
  generated_at: string;
};
type FinancialEntryRow = UserRow & {
  entry_type: "income" | "expense" | "savings" | "investment";
  amount: number;
  currency: string;
  category: string;
  description: string;
  occurred_on: string;
};
type NamedFinancialRow = UserRow & {
  name: string;
  currency: string;
  notes: string;
};
type AssetRow = NamedFinancialRow & {
  asset_type: "cash" | "property" | "investment" | "business" | "other";
};
type LiabilityRow = NamedFinancialRow & {
  liability_type: "loan" | "credit" | "mortgage" | "other";
};
type ValuationRow = {
  id: string;
  user_id: string;
  asset_id?: string;
  liability_id?: string;
  value?: number;
  balance?: number;
  currency: string;
  valued_on: string;
  created_at: string;
};
type NetWorthRow = {
  id: string;
  user_id: string;
  month_start: string;
  assets_total: number;
  liabilities_total: number;
  net_worth: number;
  currency: string;
  calculated_at: string;
  created_at: string;
};
type NotificationSettingsRow = UserRow & {
  timezone: string;
  morning_enabled: boolean;
  morning_time: string | null;
  evening_enabled: boolean;
  evening_time: string | null;
  weekly_review_enabled: boolean;
  weekly_review_day: number | null;
  weekly_review_time: string | null;
  push_subscription: Json | null;
};
type AiRecommendationRow = {
  id: string;
  user_id: string;
  review_type: string;
  payload: Json;
  status: "pending" | "accepted" | "edited" | "dismissed";
  request_hash: string;
  model: string;
  input_tokens: number | null;
  output_tokens: number | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
};

type ActivityRow = UserRow & {
  title: string;
  details?: string;
  occurred_on?: string;
  practiced_on?: string;
  minutes?: number;
  reflection?: string;
  activity_type?: string;
  amount?: number | null;
  currency?: string;
};
type CareerSkillRow = UserRow & {
  name: string;
  current_level: number;
  target_level: number | null;
  notes: string;
};
type BusinessIdeaRow = UserRow & {
  title: string;
  problem: string;
  target_customer: string;
  status: string;
  notes: string;
};
type RelationshipRow = UserRow & {
  intention: string;
  planned_on: string | null;
  completed_at: string | null;
  private_note: string;
};
type TravelPlanRow = UserRow & {
  destination: string;
  target_date: string | null;
  estimated_budget: number | null;
  currency: string;
  status: string;
  notes: string;
};

export interface Database {
  public: {
    Tables: {
      profiles: MutableTable<ProfileRow>;
      life_pillars: MutableTable<PillarRow>;
      goals: MutableTable<GoalRow>;
      milestones: MutableTable<MilestoneRow>;
      daily_plans: MutableTable<DailyPlanRow>;
      tasks: MutableTable<TaskRow>;
      task_logs: MutableTable<TaskLogRow>;
      habits: MutableTable<HabitRow>;
      habit_logs: MutableTable<HabitLogRow>;
      weekly_reviews: MutableTable<WeeklyReviewRow>;
      financial_entries: MutableTable<FinancialEntryRow>;
      assets: MutableTable<AssetRow>;
      asset_valuations: MutableTable<ValuationRow>;
      liabilities: MutableTable<LiabilityRow>;
      liability_balances: MutableTable<ValuationRow>;
      net_worth_snapshots: MutableTable<NetWorthRow>;
      notification_settings: MutableTable<NotificationSettingsRow>;
      ai_recommendations: MutableTable<AiRecommendationRow>;
      career_skills: MutableTable<CareerSkillRow>;
      learning_sessions: MutableTable<ActivityRow>;
      business_ideas: MutableTable<BusinessIdeaRow>;
      business_activities: MutableTable<ActivityRow>;
      health_activities: MutableTable<ActivityRow>;
      communication_practice: MutableTable<ActivityRow>;
      relationship_intentions: MutableTable<RelationshipRow>;
      travel_plans: MutableTable<TravelPlanRow>;
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
