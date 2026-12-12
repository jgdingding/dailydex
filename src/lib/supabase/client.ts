import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabasePublicKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY;

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabasePublicKey &&
    !supabaseUrl.includes("your-project-ref") &&
    !supabasePublicKey.includes("your-anon-public-key")
);

let browserClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured || !supabaseUrl || !supabasePublicKey) {
    return null;
  }
  if (!browserClient) {
    browserClient = createClient(supabaseUrl, supabasePublicKey);
  }
  return browserClient;
}
