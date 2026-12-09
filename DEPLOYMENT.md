# Deploying One Collab

Three pieces, three hosts (all have free tiers):

| Piece | Host | Result |
| --- | --- | --- |
| API + PostgreSQL | [Render](https://render.com) | `https://oc-api-xxxx.onrender.com` |
| Website | [Vercel](https://vercel.com) | `https://one-collab.vercel.app` (or your domain) |
| Mobile app | [Expo EAS](https://expo.dev) | installable builds / app stores |

Total time: ~30 minutes. You only need accounts on the three services (sign in with GitHub for all of them).

---

## 0. Push the repo to GitHub

Create an empty repo at https://github.com/new (e.g. `one-collab`, private is fine), then:

```bash
git remote add origin https://github.com/YOUR-USERNAME/one-collab.git
git push -u origin master
```

## 1. API + Postgres on Render

1. In Render: **New → Blueprint**, select your `one-collab` repo.
   [render.yaml](./render.yaml) provisions everything: a free PostgreSQL instance and the
   API web service, with `DATABASE_URL` wired up and a strong `JWT_SECRET` auto-generated.
2. After the first deploy, open the `oc-api` service → **Environment** and set:
   - `WEB_BASE_URL` → your Vercel URL (step 2; come back after)
   - `CORS_ORIGIN` → same value
   - `STRIPE_SECRET_KEY` / `STRIPE_PUBLISHABLE_KEY` → your keys (test keys until launch)
3. Verify: `https://YOUR-API.onrender.com/api/health` → `{"ok":true}`.

> Free-tier note: Render's free web services sleep after idle periods (first request takes
> ~30s to wake) and the free Postgres has retention limits. Upgrade both before real users.

## 2. Website on Vercel

1. In Vercel: **Add New → Project**, import the `one-collab` repo.
2. Set **Root Directory** to `apps/web` (Vercel auto-detects Next.js and the npm workspace).
3. Add one environment variable:
   - `NEXT_PUBLIC_OC_API_URL` = `https://YOUR-API.onrender.com`
4. Deploy. Then go back to Render and fill in `WEB_BASE_URL` + `CORS_ORIGIN` with this URL.

Custom domain: add it in Vercel → Domains (e.g. `onecollab.app`), and update
`WEB_BASE_URL`/`CORS_ORIGIN` accordingly.

## 3. Stripe webhook (production)

In the [Stripe dashboard](https://dashboard.stripe.com/webhooks): **Add endpoint** →
`https://YOUR-API.onrender.com/api/webhooks/stripe`, subscribe to `payment_intent.succeeded`,
and put the signing secret in Render as `STRIPE_WEBHOOK_SECRET`.

## 4. Mobile app with EAS

```bash
npm install -g eas-cli
cd apps/mobile
eas login
```

Verify [eas.json](./apps/mobile/eas.json) sets `EXPO_PUBLIC_OC_API_URL` to your live API URL
(currently `https://api.one-collab.app`). Then:

```bash
eas build --profile preview --platform android   # installable APK for testing
eas build --profile production --platform all    # store-ready builds
eas submit                                        # upload to App Store / Play Store
```

(App store accounts: Apple Developer $99/yr, Google Play $25 one-time.)

## 5. Going live with real money

1. Activate your Stripe account (business details, bank account).
2. Swap `sk_test_`/`pk_test_` for live keys in Render; create a live-mode webhook.
3. Upgrade Render plans so the API never sleeps and Postgres is backed up.
4. Recommended before launch: email verification, rate limiting, and a dispute/no-show flow.
