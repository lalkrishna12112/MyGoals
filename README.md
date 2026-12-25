# 2030 My Life OS

React + Vite + TypeScript PWA with Supabase. Phase 1: sign-in, five tabs, design tokens, first tables.

## Setup
1. Database: already set up on project `uldhbpfmbnpmscfvevnn`. For a new project, run `supabase/migrations/0001_foundation.sql`.
2. In Authentication settings for the Email provider, turn off **Confirm email** so sign-up needs no email. Password reset by email is not built yet.
3. `.env.local` already holds the project URL and publishable key. Never put the secret key here.
4. `npm install && npm run dev`

Check: `npm test && npm run build`

## Deploy to Vercel
Push to GitHub, import the repository in Vercel (framework: Vite), add the two `VITE_` variables, and deploy.
If only you will use the app: create your account, then turn off new sign-ups in Supabase Authentication settings.

## Phase 1 gate
- [ ] Sign in on your phone from the Vercel URL
- [ ] Add the app to your home screen
- [ ] A second account cannot read the first account's rows

Not built yet: offline data and sync, missions (Phase 2), automated RLS tests.
