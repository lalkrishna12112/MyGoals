import { createClient } from "@supabase/supabase-js";
import { readEnv } from "./env";
import type { Database } from "./database.types";

const env = readEnv(import.meta.env);
export const supabase = env
  ? createClient<Database>(env.url, env.key, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    })
  : null;
