# One Collab (OC)

**Book collabs. Lock deposits. Scan in together. Get paid — safely.**

One Collab protects both sides of a paid meetup. A promoter booking an artist (or anyone paying
someone for an in-person service) locks the payment in escrow up front. At the meetup, both
parties scan each other's QR code in the mobile app — the moment both check-ins land, the
payment is released to the collaborator. No ghosting, no scams.

## How it works

1. **Agree on the collab** — set the price, deposit, date, and location.
2. **Lock the deposit** — the booking party's funds move into OC escrow.
3. **Scan in together** — each party scans the other's unique QR code at the meetup.
4. **Payment releases** — both check-ins verified, escrow pays out instantly.
   Cancel any time before the meetup and the payer is refunded in full.

## Monorepo layout

| Package | Path | What it is |
| --- | --- | --- |
| `@oc/api` | `apps/api` | Node/Express API — JWT auth, bcrypt passwords, PostgreSQL, collabs, escrow, QR check-in |
| `@oc/web` | `apps/web` | Next.js onboarding website — landing page, signup/login, dashboard |
| `@oc/mobile` | `apps/mobile` | Expo (React Native) app — full collab flow with camera QR scan + QR display |

## Getting started

```bash
npm install          # installs all workspaces

npm run api          # API on http://localhost:4000
npm run web          # website on http://localhost:3000
npm run mobile       # Expo dev server (scan with Expo Go)
```

The mobile app auto-targets the API on your dev machine's LAN IP (port 4000) via the Metro
host. Override with `EXPO_PUBLIC_OC_API_URL`. The website uses `NEXT_PUBLIC_OC_API_URL`
(defaults to `http://localhost:4000`).

### Try the full flow

1. Sign up two accounts (every new account starts with **$5 on us** in wallet credit).
2. As the booking party: create a collab with the other account's email.
3. As the collaborator: accept it.
4. As the booking party: lock the deposit — funds move to escrow.
5. In the mobile app on two devices: one shows their QR, the other scans, then swap.
6. Watch the payment release into the collaborator's wallet. 🎉

## Tests & builds

```bash
npm run test:api     # API lifecycle tests (escrow, check-in, refunds, access control)
npm run build:web    # production website build
npx tsc --noEmit     # typecheck (run inside apps/mobile)
```

### Android signed release APK (local)

1. Copy `apps/mobile/android/keystore.properties.example` to
   `apps/mobile/android/keystore.properties` and fill your signing values.
2. Place the keystore file at the `storeFile` path from `keystore.properties`.
3. Build from `apps/mobile/android`:

```bash
./gradlew assembleRelease -x lintVitalAnalyzeRelease -x lintAnalyzeRelease -x lintRelease
```

The APK output path is:
`apps/mobile/android/app/build/outputs/apk/release/app-release.apk`.

## Real payments (Stripe Connect)

The API ships with a **payment provider abstraction** (`apps/api/src/payments/`):

- **No keys configured** → mock demo wallets (everything works offline).
- **`STRIPE_SECRET_KEY` set** → real Stripe Connect, fully in-app UX:
  - Card entry via **PaymentSheet** (mobile) / **Payment Element** (web) — users never leave OC.
  - "Lock deposit" creates a **PaymentIntent**; funds land in the platform balance (escrow).
  - Both QR check-ins → **Transfer** to the payee's Express account, minus the **3% OC platform fee** (`PLATFORM_FEE_PCT`).
  - Cancel → **Refund** to the payer's card.
  - Payees onboard once through Stripe's KYC flow — **embedded directly in the web dashboard**
    (Connect embedded components; no redirect) or an in-app browser sheet on mobile. OC never
    touches bank details.

### Setup

```bash
cp apps/api/.env.example apps/api/.env   # then paste your TEST keys from
                                         # https://dashboard.stripe.com/test/apikeys
npm run api
```

Test with card `4242 4242 4242 4242`, any future expiry/CVC. For webhook-driven status
(recommended), run `stripe listen --forward-to localhost:4000/api/webhooks/stripe` and put the
printed `whsec_...` in `.env`.

## Architecture notes

- **Auth**: bcrypt-hashed passwords (`BCRYPT_ROUNDS`, default 10) + signed JWTs
  (`JWT_SECRET`, 7-day expiry). Set a strong `JWT_SECRET` in production.
- **Database**: PostgreSQL. With no `DATABASE_URL` set, the API auto-boots a real embedded
  Postgres (npm-downloaded binaries, data in `apps/api/data/pg`) — zero setup for dev. In
  production, point `DATABASE_URL` at managed Postgres (Neon, Supabase, RDS…).
- **Money safety**: wallet moves are single atomic SQL updates with balance checks; check-ins
  take a row lock; payout release is claimed atomically so simultaneous final scans can't
  double-pay.

## Deployment

See [DEPLOYMENT.md](./DEPLOYMENT.md) — one-click Render blueprint for the API + Postgres,
Vercel for the website, EAS for mobile builds.

## MVP shortcuts (replace before production)

- No dispute flow or payout scheduling yet.
- No email verification or rate limiting yet.
