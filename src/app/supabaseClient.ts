// app/supabaseClient.ts
import { createClient } from "@supabase/supabase-js";

/**
 * 🔧 Environment variables
 */
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL as string;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    "❌ Missing Supabase environment variables. Check your .env.local file."
  );
}

/**
 * 🧩 Default client (for general or non-role-specific use)
 */
export const supabase = createClient(supabaseUrl, supabaseAnonKey);

/**
 * 🧩 Role-based Supabase clients
 * Each client uses a different storage key in localStorage to isolate sessions.
 * This prevents logout actions from affecting other roles.
 */
export const supabaseAdmin = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { storageKey: "supabase-admin-session" },
});

export const supabaseInstructor = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { storageKey: "supabase-instructor-session" },
});

// ⚠️ Temporary client used only during initial credential check to avoid
// polluting any role-specific session storages.
export const supabaseTemp = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { storageKey: "supabase-temp-session" },
});

/**
 * 🧩 Helper: Dynamically get the correct client by role
 *
 * Example:
 * const supabase = createScopedClient("guard");
 */
export function createScopedClient(role: "admin" | "instructor") {
  switch (role) {
    case "admin":
      return supabaseAdmin;
    case "instructor":
      return supabaseInstructor;
    default:
      return supabase;
  }
}
