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
| `@oc/api` | `apps/api` | Node/Express API — auth, collabs, escrow, QR check-in (in-memory + JSON persistence) |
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

1. Sign up two accounts (every demo account starts with a **$500 mock wallet**).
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

## MVP shortcuts (replace before production)

- Mock wallet/escrow instead of a real payment processor (designed to swap in Stripe
  PaymentIntents + Connect transfers).
- Plain-text passwords and in-memory tokens — use bcrypt + signed JWTs.
- JSON-file persistence — use Postgres.
- No dispute flow, KYC, or payout scheduling yet.
