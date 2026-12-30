/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  readonly VITE_PRIVACY_CONTACT?: string;
  readonly VITE_AI_ANSWERS?: string;
  readonly VITE_GOOGLE_CALENDAR_CLIENT_ID?: string;
  readonly VITE_MOVED_TO?: string;
}
