import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';

// `npm run dev` kör både klienten och workern (/api/*, Durable Objects) i samma process.
// Plugin v1 med flit: v2 läser inte wrangler.jsonc och fungerar inte med `wrangler deploy`.
export default defineConfig({
  plugins: process.env.VITEST ? [] : [cloudflare()],
});
