# Ledger 2027

Local-first budget and expense tracker for 2027. Data lives in this browser's IndexedDB; use Settings to download a backup.

- `npm run dev`: run locally
- `npm run build`: static site in `dist/` (any static host works)
- `npm test`: money engine tests

`src/engine.ts` holds all calculations, parsing and backup validation. The rest is interface.

## Accounts and sync (in progress)

- `supabase/migrations/`: database table, access rules and functions. Apply in the Supabase SQL editor.
- `src/sync.ts`: offline-first sync, not connected to the app yet.
- `src/auth.ts`: optional Google sign-in. The app works fully without it.
- `.env`: project URL and publishable key. Both are public; never put a secret key here.
