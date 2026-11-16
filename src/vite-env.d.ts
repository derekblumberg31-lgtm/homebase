/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  /** Set by the build to '1' only when /privacy.html and /terms.html are published. */
  readonly VITE_HAS_PRIVACY_PAGE?: string;
  readonly VITE_HAS_TERMS_PAGE?: string;
}
