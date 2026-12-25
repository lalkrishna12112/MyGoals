export function readEnv(env: Record<string, unknown>) {
  const url = env.VITE_SUPABASE_URL;
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (typeof url !== 'string' || typeof key !== 'string' || !url.startsWith('http') || !key) return null;
  return { url, key };
}
