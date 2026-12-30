/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { renderLegalPages } from './src/cloud/legalPages';

// GitHub Pages serves the app from /homebase/; Netlify and local dev serve it from the root.
const base = process.env.BASE_PATH ?? '/';
/** Matches the scanner's files. A RegExp, not a function: functions are copied into the service worker as source, where this config's variables don't exist. */
const engineFiles = (folder = '') => new RegExp(`${base.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}engine/${folder}`);
// .env files count the same as real environment variables, like every other VITE_ value (real variables win).
const env = loadEnv(process.env.NODE_ENV === 'test' ? 'test' : 'production', process.cwd(), 'VITE_');

/**
 * The privacy policy and terms of use, made from supabase/*.template.html. /privacy.html and /terms.html are
 * published only when the build has the values each needs (see src/cloud/legalPages.ts). They are for places that
 * need a plain address, such as Google's consent screen; the app itself links to /legal/*. The effective date is VITE_LEGAL_EFFECTIVE_DATE; it is never the
 * build date, because a date that changes on every deploy would claim the text changed each time.
 */
function legalPages(): Plugin {
  const pages = renderLegalPages(
    {
      privacy: readFileSync(new URL('./supabase/privacy.template.html', import.meta.url), 'utf8'),
      terms: readFileSync(new URL('./supabase/terms.template.html', import.meta.url), 'utf8'),
    },
    {
      supabaseUrl: env.VITE_SUPABASE_URL,
      supabaseKey: env.VITE_SUPABASE_PUBLISHABLE_KEY,
      contact: env.VITE_PRIVACY_CONTACT,
      operator: env.VITE_LEGAL_OPERATOR,
      jurisdiction: env.VITE_LEGAL_JURISDICTION,
      effectiveDate: env.VITE_LEGAL_EFFECTIVE_DATE,
      aiAnswers: env.VITE_AI_ANSWERS,
      googleCalendarClientId: env.VITE_GOOGLE_CALENDAR_CLIENT_ID,
    },
  );
  return {
    name: 'homebase-legal-pages',
    apply: 'build',
    generateBundle() {
      if (pages.privacy) this.emitFile({ type: 'asset', fileName: 'privacy.html', source: pages.privacy });
      if (pages.terms) this.emitFile({ type: 'asset', fileName: 'terms.html', source: pages.terms });
    },
  };
}

/**
 * Adds a Content-Security-Policy <meta> to index.html (GitHub Pages cannot send headers). The built page allows scripts only
 * from this site, plus the one inline theme script by its hash (no inline script otherwise). 'unsafe-eval' is there because the
 * Identify a Key page's OpenCV build (public/engine/vendor/opencv.js) calls `new Function(...)` while it starts (embind's
 * createNamedFunction), which was seen to fail with only 'wasm-unsafe-eval'. It also fetches its own WebAssembly from a data: URL, hence data: in
 * connect-src (a data: fetch cannot send anything anywhere). Network calls go to this site, the Supabase project the build was given,
 * and Google's API when the build offers two-way Google Calendar, nothing else. object-src is 'self' blob: (not 'none') because a PDF record opens in a new tab as a blob: document, which inherits this policy,
 * and the browser's built-in PDF viewer is a plugin document that object-src governs; 'none' could leave it blank. blob: here only lets the
 * viewer show a file this app made in memory (stored files are re-typed by safeFile first), and 'self' adds no third-party origin. Styles allow
 * 'unsafe-inline' because React writes style="" attributes. Dev adds 'unsafe-inline' scripts and websockets, because the dev
 * server injects an inline React Refresh script and a hot-reload socket; the built page does not.
 */
function contentSecurityPolicy(): Plugin {
  return {
    name: 'homebase-csp',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const dev = Boolean(ctx.server);
        let supabase = '';
        try {
          if (env.VITE_SUPABASE_URL) supabase = new URL(env.VITE_SUPABASE_URL).origin;
        } catch {
          // A malformed URL means the cloud features are off, so there is nothing to allow.
        }
        const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
        const policy = [
          `default-src 'self'`,
          dev ? `script-src 'self' 'unsafe-inline' 'unsafe-eval'` : `script-src 'self' ${hashes.join(' ')} 'unsafe-eval'`,
          `style-src 'self' 'unsafe-inline'`,
          `img-src 'self' data: blob:`,
          `font-src 'self'`,
          `connect-src 'self' data:${supabase ? ` ${supabase}` : ''}${supabase && env.VITE_GOOGLE_CALENDAR_CLIENT_ID ? ' https://www.googleapis.com' : ''}${dev ? ' ws: wss:' : ''}`,
          `worker-src 'self' blob:`,
          `manifest-src 'self'`,
          `object-src 'self' blob:`,
          `base-uri 'self'`,
          `form-action 'self'`,
        ].join('; ');
        const meta = /<meta charset="UTF-8" \/>/;
        // A page without the policy would ship with no protection and no sign of it, so a missed insertion stops the build.
        if (!meta.test(html)) throw new Error('homebase-csp: could not insert the Content-Security-Policy, because index.html has no <meta charset="UTF-8" /> to put it after. Fix the plugin or index.html; the build will not ship without a policy.');
        return html.replace(meta, (m) => `${m}\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
      },
    },
  };
}

export default defineConfig({
  base,
  plugins: [
    react(),
    legalPages(),
    contentSecurityPolicy(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null,
      includeAssets: ['icons/favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        id: base,
        name: 'Homebase',
        short_name: 'Homebase',
        description: 'Maintenance, property details, keys, records and help for your home, all in one place.',
        start_url: `${base}tasks`,
        scope: base,
        display: 'standalone',
        orientation: 'any',
        lang: 'en',
        categories: ['lifestyle', 'utilities', 'productivity'],
        background_color: '#f6f9fb',
        theme_color: '#f6f9fb',
        icons: [
          { src: `${base}icons/icon-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: `${base}icons/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: `${base}icons/maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The app shell is precached. The key engine (~20 MB of OpenCV and Tesseract) is cached
        // the first time someone opens Identify a Key, so the first visit stays light.
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,json,woff2}'],
        globIgnores: ['engine/**'],
        navigateFallback: `${base}index.html`,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        importScripts: ['notifications-sw.js'],
        runtimeCaching: [
          {
            // The big libraries never change under the same name, so one download lasts.
            urlPattern: engineFiles('vendor/'),
            handler: 'CacheFirst',
            options: { cacheName: 'homebase-key-engine', expiration: { maxEntries: 40 } },
          },
          {
            // Homebase's own scanner scripts do change: ask for the newest, and use the saved copy offline.
            urlPattern: engineFiles(),
            handler: 'NetworkFirst',
            options: { cacheName: 'homebase-key-scripts', networkTimeoutSeconds: 4 },
          },
        ],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
      devOptions: { enabled: false },
    }),
  ],
  server: { host: true, port: 5190 },
  preview: { host: true, port: 5190 },
  test: {
    environment: 'node',
    setupFiles: ['./src/test/setup.ts'],
  },
});
