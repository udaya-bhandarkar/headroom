# Headroom

Local-first budget and expense tracker that shows what is left to spend this month. Data lives in this browser's IndexedDB and, when signed in, syncs to an account.

- `npm run dev`: run locally
- `npm run build`: static site in `dist/` (any static host works)
- `npm test`: money engine and sync tests

`src/engine.ts` holds all calculations, parsing and backup validation. The rest is interface: `shell.tsx` is the page frame, `ui.tsx` the shared pieces, and `views.tsx`, `dialogs.tsx` and `account.tsx` the screens. Colours live at the top of `src/style.css`. `figures.ts` holds numbers that several screens share.

Logos: `src/brands.ts` lists the shops. After adding one, run `scripts/logos.py` (needs Pillow) to redraw `src/logos.webp`.

The browser storage names still say `ledger-2027`, the app's first name. Changing them would hide existing data.

## Accounts and sync (in progress)

- `supabase/migrations/`: database table, access rules and functions. Apply in the Supabase SQL editor.
- `src/sync.ts`: offline-first sync rules. `src/store.ts` keeps the browser's copy; `src/cloud.ts` runs sync and reports its status.
- `src/auth.ts`: optional Google sign-in. The app works fully without it.
- `.env`: project URL and publishable key. Both are public; never put a secret key here.
