// Supabase Edge Function: Claude credentials exist only in server-side secrets.
// Configure: supabase secrets set CLAUDE_API_KEY=... ANTHROPIC_MODEL=claude-sonnet-4-20250514

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const allowedOrigins = Deno.env.get("ALLOWED_APP_ORIGIN")?.split(",") ?? [];

function corsHeaders(request: Request) {
  const origin = request.headers.get("origin") ?? "";
  const allowed =
    allowedOrigins.length === 0 || allowedOrigins.includes(origin);
  return {
    "Access-Control-Allow-Origin": allowed ? origin : "",
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

function json(request: Request, status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(request), "content-type": "application/json" },
  });
}

function validateReview(value: unknown): {
  valid: boolean;
  data?: unknown;
  error?: string;
} {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return { valid: false, error: "Response must be a JSON object." };
  const obj = value as Record<string, unknown>;
  if (typeof obj.summary !== "string")
    return { valid: false, error: "summary must be a string." };
  if (
    !Array.isArray(obj.strengths) ||
    obj.strengths.length > 3 ||
    !obj.strengths.every((item) => typeof item === "string")
  )
    return {
      valid: false,
      error: "strengths must contain at most three strings.",
    };
  if (
    !Array.isArray(obj.obstacles) ||
    obj.obstacles.length > 3 ||
    !obj.obstacles.every((item) => typeof item === "string")
  )
    return {
      valid: false,
      error: "obstacles must contain at most three strings.",
    };
  if (!Array.isArray(obj.recommendations) || obj.recommendations.length > 3)
    return {
      valid: false,
      error: "recommendations must contain at most three items.",
    };
  for (const item of obj.recommendations) {
    if (!item || typeof item !== "object")
      return { valid: false, error: "Invalid recommendation." };
    const rec = item as Record<string, unknown>;
    if (
      ![rec.title, rec.rationale, rec.suggestedAction, rec.pillar].every(
        (field) => typeof field === "string",
      )
    )
      return { valid: false, error: "Invalid recommendation text." };
    if (
      typeof rec.estimatedMinutes !== "number" ||
      !Number.isInteger(rec.estimatedMinutes) ||
      rec.estimatedMinutes < 1 ||
      rec.estimatedMinutes > 120
    )
      return {
        valid: false,
        error: "estimatedMinutes must be between 1 and 120.",
      };
  }
  if (
    !["reduce", "maintain", "slightly_increase"].includes(
      String(obj.suggestedWorkload),
    )
  )
    return { valid: false, error: "Invalid suggestedWorkload." };
  return { valid: true, data: obj };
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS")
    return new Response(null, { headers: corsHeaders(request) });
  if (request.method !== "POST")
    return json(request, 405, { error: "Method not allowed" });

  const auth = request.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer "))
    return json(request, 401, { error: "Authentication required" });
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const supabase = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: auth } },
  });
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user)
    return json(request, 401, { error: "Invalid session" });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(request, 400, { error: "Invalid JSON" });
  }
  if (!body || typeof body !== "object")
    return json(request, 400, { error: "Invalid request" });
  const input = body as Record<string, unknown>;
  if (
    input.reviewType !== "weekly" &&
    input.reviewType !== "monthly" &&
    input.reviewType !== "career"
  )
    return json(request, 400, { error: "Unsupported reviewType" });

  const key = Deno.env.get("CLAUDE_API_KEY");
  if (!key)
    return json(request, 503, { error: "AI provider is not configured" });
  const model = Deno.env.get("ANTHROPIC_MODEL") ?? "claude-sonnet-4-20250514";

  const safeInput = {
    reviewType: input.reviewType,
    completionRate:
      typeof input.completionRate === "number" ? input.completionRate : null,
    completedCount:
      typeof input.completedCount === "number" ? input.completedCount : null,
    eligibleCount:
      typeof input.eligibleCount === "number" ? input.eligibleCount : null,
    mostConsistentPillar:
      typeof input.mostConsistentPillar === "string"
        ? input.mostConsistentPillar
        : null,
    leastActivePillar:
      typeof input.leastActivePillar === "string"
        ? input.leastActivePillar
        : null,
    obstacle:
      typeof input.obstacle === "string" ? input.obstacle.slice(0, 500) : "",
  };

  const system =
    "You are a practical personal-coach assistant. Return only JSON with keys summary, strengths, obstacles, recommendations, suggestedWorkload. Recommendations must be optional, non-punitive, and no more than 3. Do not provide medical, legal, or personalized investment instructions. Do not execute actions. Never claim outcomes from activity metrics.";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: 700,
        temperature: 0.2,
        system,
        messages: [
          {
            role: "user",
            content: `Review this minimal activity summary and return JSON only:\n${JSON.stringify(safeInput)}`,
          },
        ],
      }),
    });
    if (!response.ok)
      return json(request, 502, { error: "AI provider request failed" });
    const provider = await response.json();
    const text = Array.isArray(provider.content)
      ? provider.content
          .filter(
            (item: { type?: string; text?: string }) => item.type === "text",
          )
          .map((item: { text?: string }) => item.text ?? "")
          .join("\n")
      : "";
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return json(request, 422, { error: "AI response was not valid JSON" });
    }
    const validated = validateReview(parsed);
    if (!validated.valid) return json(request, 422, { error: validated.error });

    const requestHash = await crypto.subtle
      .digest("SHA-256", new TextEncoder().encode(JSON.stringify(safeInput)))
      .then((bytes) =>
        Array.from(new Uint8Array(bytes))
          .map((b) => b.toString(16).padStart(2, "0"))
          .join(""),
      );
    const usage = provider.usage ?? {};
    const payload = {
      ...(validated.data as Record<string, unknown>),
      dismissed: false,
      status: "pending",
    };
    await supabase.from("ai_recommendations").insert({
      user_id: authData.user.id,
      review_type: safeInput.reviewType,
      payload,
      status: "pending",
      request_hash: requestHash,
      model,
      input_tokens:
        typeof usage.input_tokens === "number" ? usage.input_tokens : null,
      output_tokens:
        typeof usage.output_tokens === "number" ? usage.output_tokens : null,
    });
    return json(request, 200, { pendingRecommendation: payload });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError")
      return json(request, 504, { error: "AI request timed out" });
    return json(request, 502, { error: "AI service unavailable" });
  } finally {
    clearTimeout(timeout);
  }
});
