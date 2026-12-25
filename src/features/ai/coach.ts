import { supabase } from "../../lib/supabase";

export type CoachInput = {
  reviewType: "weekly" | "monthly" | "career";
  completionRate: number | null;
  completedCount: number;
  eligibleCount: number;
  mostConsistentPillar: string | null;
  leastActivePillar: string | null;
  obstacle: string;
};

export async function requestCoach(
  input: CoachInput,
): Promise<{ pendingRecommendation: unknown }> {
  if (!supabase) throw new Error("Supabase is not configured.");
  const session = await supabase.auth.getSession();
  const token = session.data.session?.access_token;
  if (!token) throw new Error("Sign in again before requesting AI guidance.");
  const { data, error } = await supabase.functions.invoke("claude-coach", {
    body: input,
    headers: { Authorization: `Bearer ${token}` },
  });
  if (error) throw new Error(error.message || "The AI coach is unavailable.");
  if (!data || typeof data !== "object")
    throw new Error("The AI coach returned an unexpected response.");
  return data as { pendingRecommendation: unknown };
}
