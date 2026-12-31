# Headroom

A budget app built around one number: what is left to spend this month.

**[Open Headroom](https://headroom-budget.vercel.app)**. It works without an account, and nothing leaves your browser unless you sign in.

![The Today page: left to spend, each day's spending, and the bills still to come](docs/screens/today.png)

*Every name and amount in these pictures is made up.*

## What it does

**Left to spend** is this month's salary, less what you plan to save, less what you have spent. The salary counts from the 1st, savings come off once, and every month starts fresh.

**Budget.** Give each category a monthly limit, for one month or from now on. Earlier months keep the limit they had.

![The Budget page: every category with its limit, what was spent and what is left](docs/screens/budget.png)

**Bills and pay** record themselves when their date arrives. Pay can fall on the last working day, and bank holidays in England are allowed for.

![The Bills page: a month calendar of bills and pay](docs/screens/bills.png)

**Savings goals** can follow a plan, month by month, and say whether it reaches the target in time.

![The Goals page: three goals with their progress and monthly savings](docs/screens/goals.png)

**The year** shows spending by category, month by month.

![The Year page: spending by category for each month](docs/screens/year.png)

**On a phone** it is the same app, and it opens offline from the Home Screen.

<img src="docs/screens/phone.png" width="280" alt="Headroom on a phone">

## Try it

1. Open [Headroom](https://headroom-budget.vercel.app) and enter your pay.
2. Press <kbd>N</kbd> to add something you bought. Start typing a shop, and its name and logo fill in.
3. Open Budget and set a limit or two. What is left shows in the sidebar.

You can also import a file from your bank, save a backup, or sign in with Google to use it on more than one device.

## Works with Claude

Headroom and its sister app [Legroom](https://github.com/udaya-bhandarkar/legroom), a planner, share one connector. With it, Claude can add spending, change limits and answer "how much is left this month?" using Headroom's own calculation. The connector's code is in Legroom.

## How it is built

React, TypeScript, Vite and Tailwind. Supabase for sign-in and sync, hosted on Vercel.

- **Works offline first.** The browser's own copy is the real one, and sync joins edits made on two devices without losing either. The rules are in `src/sync.ts`.
- **Money is whole pence.** All calculations are plain functions in `src/engine.ts`, `src/goals.ts` and `src/figures.ts`, away from the screens.
- **Tested against the real database rules.** The tests run the actual migration on a local copy of Postgres, with two pretend devices.

## Run it

```bash
npm install
npm run dev
npm test
```

| Where | What |
| --- | --- |
| `src/shell.tsx`, `src/views.tsx`, `src/dialogs.tsx`, `src/account.tsx` | The screens |
| `src/store.ts`, `src/cloud.ts`, `src/auth.ts` | The browser's copy, sync and Google sign-in |
| `src/brands.ts`, `scripts/logos.py` | Shop names and logos. After adding a shop, run the script (it needs Pillow) |
| `supabase/migrations/` | The table, its access rules and functions. Apply it in the Supabase SQL editor |
| `.env` | The project's address and publishable key. Both are public; never put a secret key here |

The browser storage names still say `ledger-2027`, the app's first name. Changing them would hide existing data.

Shop names and logos belong to their owners and are only used to show where money was spent.
