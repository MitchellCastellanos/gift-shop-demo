# Gift Shop Demo — storefront & order management

Bilingual (FR-CA default / EN-CA) e-commerce site and lightweight order-management system for a gift-basket business, built as a client project and published here as a **sanitized demo**: the brand, copy and data are fictional, and no client information is included. I designed and built it, with AI coding assistants helping on parts of the implementation; the business rules, review and testing are mine.

One Next.js app, one Postgres database. No traditional customer accounts: customers are identified operationally by **phone number**, can track an order with a private link, and can retrieve their history with a **passwordless email code**.

| | |
|---|---|
| Stack | Next.js 15 (App Router) · TypeScript · Tailwind CSS 3 · PostgreSQL (Neon) · Prisma 6 · Better Auth (admin only) · Zod · Lucide · libphonenumber-js |
| Email / images | Resend (or the dev adapter) · Cloudinary (or local `public/uploads` in dev) |
| Deploy | Vercel-compatible (see `docs/DEPLOYMENT.md`) |

> **Status:** complete application running in demo mode with a fictional Christmas dataset. Product photos are generated images; `bases/base-small.jpg` is a temporary placeholder.

## Quick start (local)

Requirements: Node 20+, PostgreSQL 14+.

```bash
npm install
cp .env.example .env          # then edit DATABASE_URL / secrets
npx prisma migrate deploy     # create the schema
ADMIN_PASSWORD='choose-a-long-password' npm run db:seed   # demo data + owner account (password is required, min. 12 chars)
npx tsx scripts/make-placeholders.ts   # only if public/images is missing
npm run dev                   # http://localhost:3000  (redirects to /fr)
```

- Storefront: `http://localhost:3000/fr` (or `/en`)
- Admin: `http://localhost:3000/admin` — owner login is `owner@example.com` (override with `ADMIN_EMAIL`) and the password you passed as `ADMIN_PASSWORD` when seeding; the seed refuses to run without one.
- With `EMAIL_PROVIDER=dev` (default, never active when `NODE_ENV=production`) verification codes are shown on screen and emails are stored in the `DevEmail` table instead of being sent.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run typecheck` · `npm run lint` | TypeScript / ESLint |
| `npm test` | Vitest (needs the `giftdemo_test` database, see below) |
| `npm run db:deploy` · `db:seed` | Migrations / demo seed |
| `scripts/e2e-reset.sh` then `node scripts/e2e.mjs` | Browser end-to-end suite on an isolated DB + port 3100 (writes `docs/E2E_RESULTS.md`; seeds with `ADMIN_PASSWORD`, default `e2e-owner-pass-123`, test DB only) |
| `node scripts/screens.mjs`, `node scripts/overflow.mjs <paths>` | Screenshots / horizontal-overflow check at 320/375/390/768 px |

Tests use a separate database: `createdb giftdemo_test && DATABASE_URL=postgresql://…/giftdemo_test npx prisma migrate deploy`. `vitest.config.ts` points at `postgresql://postgres@localhost:5432/giftdemo_test`; edit it for your setup.

## Tests and known limitations

- 72 Vitest integration tests (pricing, taxes, inventory lifecycle, delivery zones, checkout, order access) against a real PostgreSQL database; typecheck, lint, production build and an i18n key check run in GitHub Actions. The browser E2E suite is a manual/nightly workflow.
- Dependency audit: 0 critical. A few high-severity advisories remain in transitive dependencies of Prisma 6 (`effect`, `deepmerge-ts`) and a bundled `postcss`; fixing them needs a Prisma 7 / Next major upgrade that I have not done yet.
- Payments are manual (Interac / cash on delivery) by design; there is no card processing.
- No rate limiting on the public checkout endpoints beyond input validation and idempotency keys; a real deployment should add it at the edge.

## Documentation

- `docs/ARCHITECTURE.md` – structure & key decisions
- `docs/BUSINESS_RULES.md` – inventory lifecycle, pricing, schedule, delivery, payments, taxes
- `docs/CUSTOMER_IDENTITY.md` – phone-first model vs. verified access
- `docs/ADMIN_GUIDE.md` – plain-language owner guide
- `docs/DEPLOYMENT.md`, `docs/PRODUCTION_CHECKLIST.md`
- `docs/ASSUMPTIONS_AND_COSTS.md` – assumptions, open business decisions, external services & recurring costs
