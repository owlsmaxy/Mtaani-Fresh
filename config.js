// ============================================================================
// Mtaani Fresh — Public Supabase Configuration
//
// Where to find these values in Supabase:
//   Dashboard -> Project Settings (gear icon) -> API Keys (or API)
//
// SECURITY NOTE:
// - NEVER put your "service_role" or "secret" key in this file!
// - Only the Project URL and the public "anon" (publishable) key belong here.
//   Row Level Security (RLS) policies in supabase/schema.sql protect your data.
// ============================================================================

window.MTAANI_CONFIG = {
  supabaseUrl: "https://nohetczimhnsinskehdp.supabase.co",
  supabaseAnonKey: "sb_publishable_O9fh1pJQVklXYCcCXC80uA_TkFaNRWW",
  storageBucket: "product-images",
  deliveryFeeKsh: 100,
  whatsappNumber: "254736344356",
};

// Shared helper: returns a Supabase client only when real keys are filled in.
window.createMtaaniSupabaseClient = function createMtaaniSupabaseClient() {
  const cfg = window.MTAANI_CONFIG || {};
  const url = String(cfg.supabaseUrl || "").trim();
  const key = String(cfg.supabaseAnonKey || "").trim();

  const looksConfigured =
    url.startsWith("https://") &&
    !url.includes("YOUR_PROJECT_ID") &&
    key.length > 20 &&
    !key.includes("YOUR_SUPABASE_ANON_KEY");

  if (!looksConfigured || !window.supabase || typeof window.supabase.createClient !== "function") {
    return null;
  }

  return window.supabase.createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
};
