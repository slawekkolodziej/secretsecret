# Agent Guidelines for secretsecret

## Build/Test Commands
- `pnpm dev` - Start development server
- `pnpm build` - Build for production
- `pnpm preview` - Preview production build
- `pnpm lint` - Run ESLint
- `pnpm test:run` - Run unit tests (Vitest)
- `pnpm test:e2e` - Run Playwright E2E tests

## Code Style
- **Package Manager**: Use `pnpm` (v12)
- **TypeScript**: Strict mode enabled, use explicit types
- **Imports**: Use named imports, relative paths for local modules
- **Naming**: camelCase for variables/functions, PascalCase for types/interfaces
- **Validation**: Use Valibot for schema validation (`import * as v from 'valibot'`)
- **Error Handling**: Use try/catch with proper error responses (400/500 status codes)
- **API Routes**: Export named functions (POST, GET) from Astro API routes
- **Svelte**: Use `<script lang="ts">` for TypeScript, reactive statements with `$:`
- **Constants**: Use UPPER_SNAKE_CASE for module-level constants
- **Async**: Prefer async/await over promises
- **Security**: Never log or expose sensitive data (secrets, passphrases)

## Architecture
- Astro + Svelte frontend with TypeScript
- Vercel KV for storage, nanoid for IDs
- Client-side encryption with Web Crypto API