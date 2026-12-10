# Deploying Parley: Supabase + Vercel

This takes about 20 minutes. You'll need free accounts on [Supabase](https://supabase.com), [Vercel](https://vercel.com) and GitHub. Stripe is optional (step 5).

---

## 1. Create the Supabase project

1. In the Supabase dashboard click **New project**. Pick a name (e.g. `parley-demo`), a strong database password and the region closest to your users. Wait ~2 minutes for it to provision.
2. Open **Project Settings → API** (called **API Keys** in newer dashboards) and copy:
   - **Project URL** → `NEXT_PUBLIC_SUPABASE_URL`
   - **anon / publishable** key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - **service_role / secret** key → `SUPABASE_SERVICE_ROLE_KEY` (server only — never expose it in the browser)

## 2. Apply the database migrations

The five files in `supabase/migrations/` create the tables, indexes, RLS policies, RPC functions, Storage buckets and Realtime configuration. Apply them **in filename order**.

**Option A — SQL editor (no tools needed)**

1. Dashboard → **SQL Editor → New query**.
2. Paste the contents of `20261210000001_schema.sql`, click **Run**. Repeat for `…02_rls.sql`, `…03_functions.sql`, `…04_storage_realtime.sql`, `…05_explicit_grants.sql`. (Migration 5 makes the app work whether or not "Grant API access to new tables automatically" was ticked when the project was created — leave the defaults.)
3. Check **Table Editor**: you should see `profiles`, `conversations`, `conversation_members`, `messages`, `blocks`, `reports` — each with an "RLS enabled" badge. **Storage** should list `avatars` (public) and `chat-images` (private).

**Option B — Supabase CLI**

```bash
npx supabase login
npx supabase init            # creates supabase/config.toml; keep the existing migrations folder
npx supabase link --project-ref <your-project-ref>
npx supabase db push         # applies supabase/migrations/*.sql
```

> Want to verify the security rules before pushing? `DATABASE_URL=postgres://… npm run test:db` runs all migrations plus 39 RLS assertions against any local Postgres 15+ (it creates and drops a throw-away database).

## 3. Configure Auth

1. **Authentication → URL Configuration**
   - **Site URL:** `http://localhost:3000` for now (you'll change it to the Vercel URL in step 4).
   - **Redirect URLs:** add `http://localhost:3000/**` and, later, `https://<your-app>.vercel.app/**`.
2. **Authentication → Sign In / Providers → Email:** keep **Confirm email** enabled.
3. **Authentication → Email Templates → Confirm signup:** replace the link so verification works even if the email is opened in a different browser:

   ```html
   <h2>Confirm your email</h2>
   <p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/profile">Verify my email</a></p>
   ```

   (The default `{{ .ConfirmationURL }}` link also works — `/auth/confirm` accepts both styles.)
4. Supabase's built-in email service is rate-limited and meant for testing. For a public demo, set up custom SMTP (**Authentication → Emails → SMTP Settings**) with a provider such as Resend, Postmark or SendGrid. Demo accounts don't need email at all.

## 4. Run locally, seed, then deploy to Vercel

### 4a. Local check + demo data

```bash
cp .env.example .env.local     # paste the three Supabase values from step 1
npm install
npm run seed                   # creates the demo users, conversations and a sample report
npm run dev                    # open http://localhost:3000 and sign in with demo@example.com / parley-demo-2026
```

`npm run seed` is safe to re-run — it deletes and recreates only the demo accounts. Re-run it whenever visitors leave the demo messy.

### 4a (no Node needed). Seed from the SQL Editor

`supabase/seed.sql` does the same as `npm run seed` + `npm run test-accounts` in one go. Paste it into **SQL Editor → New query**, replace `CLAVE_DEMO` (with `parley-demo-2026`), `CLAVE_PERSONAL` (your own password) and `TU_CORREO` (your email) in the settings block, and click **Run**. If Supabase warns about a destructive operation (the script deletes and recreates only its own demo accounts), confirm. Safe to re-run.

### 4a-bis. Your own test accounts (your personal email)

```bash
npm run test-accounts -- you@gmail.com --dry-run                    # preview
npm run test-accounts -- you@gmail.com --password "Choose-A-Pass-26"
```

This creates three **already-verified** accounts using "+" aliases, so anything sent to them lands in your inbox:

| Account | Email | Role |
| --- | --- | --- |
| Tester One | `you@gmail.com` | user |
| Tester Two | `you+parley2@gmail.com` | user (use it in a second window) |
| Tester Admin | `you+admin@gmail.com` | admin |

It also opens a chat between Tester One and Tester Two (and with Maya and Liam if the seed has run). Re-running only resets the password; data is kept. If your email provider doesn't support "+" aliases, pass three addresses: `--emails a@…,b@…,c@…`.

To test the **real sign-up + verification email** flow, register one more alias from the app's sign-up page (e.g. `you+signup@gmail.com`) — the verification link arrives in your inbox.

### 4b. Push to GitHub

```bash
git init && git add -A && git commit -m "Parley chat demo"
git branch -M main
git remote add origin git@github.com:<you>/parley.git
git push -u origin main
```

`.env.local` is git-ignored — never commit keys.

### 4c. Import into Vercel

1. Vercel dashboard → **Add New… → Project** → import your GitHub repository. Framework preset **Next.js** is detected automatically; keep the default build settings.
2. Under **Environment Variables** add:

   | Name | Value |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | from step 1 |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | from step 1 |
   | `SUPABASE_SERVICE_ROLE_KEY` | from step 1 (only needed for Stripe webhooks) |
   | `NEXT_PUBLIC_SITE_URL` | `https://<your-app>.vercel.app` |
   | `NEXT_PUBLIC_PREMIUM_ENABLED` | `false` (or `true` after step 5) |

3. Click **Deploy**. When it's live, note the URL.
4. Back in Supabase → **Authentication → URL Configuration**: set **Site URL** to `https://<your-app>.vercel.app` and add `https://<your-app>.vercel.app/**` to Redirect URLs.
5. If you changed `NEXT_PUBLIC_SITE_URL` after the first deploy, **redeploy** (public env vars are baked in at build time).
6. Put the live URL at the top of `README.md`, and optionally regenerate the screenshots from it: `pip install playwright && python -m playwright install chromium && npm run screenshots -- https://<your-app>.vercel.app`.

## 5. (Optional) Stripe Premium in test mode

1. In the [Stripe dashboard](https://dashboard.stripe.com) make sure **Test mode** is on. Copy the **secret key** (`sk_test_…`). The app refuses live keys.
2. **Developers → Webhooks → Add endpoint**
   - URL: `https://<your-app>.vercel.app/api/stripe/webhook`
   - Events: `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`
   - Copy the **signing secret** (`whsec_…`).
3. **Settings → Billing → Customer portal:** click **Save** once (activates the "Manage subscription" portal in test mode).
4. In Vercel add `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, set `NEXT_PUBLIC_PREMIUM_ENABLED=true` (and optionally `STRIPE_PRICE_ID` if you created a recurring price — otherwise a $4.99/month price is created inline). Redeploy.
5. Test: **Premium → Upgrade with Stripe**, pay with card `4242 4242 4242 4242`, any future expiry, any CVC. After the redirect the badge appears within a few seconds.

Local webhook testing: `stripe listen --forward-to localhost:3000/api/stripe/webhook` and use the `whsec_…` it prints.

## 6. Smoke test checklist

- [ ] Login page shows the demo credentials; **Demo user** signs in.
- [ ] Open a private window, sign in as `maya@example.com`, send a message → it appears instantly in the other window, unread badge increments.
- [ ] Typing in one window shows **typing…** in the other.
- [ ] Ticks go ✓ → ✓✓ → blue ✓✓ when the other window opens the chat.
- [ ] Send a photo (JPG/PNG/WebP/GIF ≤ 5 MB); a 10 MB file is rejected with a friendly message.
- [ ] Click **Go offline**, send two messages (clock icon + "Reconnecting/You're offline" banner), go back online → both are delivered once, in order.
- [ ] `admin@example.com` sees **Admin** with metrics, the user list and one open report whose conversation can be reviewed.
- [ ] Toggle dark mode; check the layout on a phone.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| "Invalid email or password" for demo accounts | Run `npm run seed` against the same project your env vars point to. |
| Messages only appear after refresh | Check **Database → Publications → supabase_realtime** includes `messages` and `conversation_members` (migration 4 adds them). |
| Typing indicator never shows | Migration 4 creates the `realtime.messages` policies for private channels; make sure it ran without errors. |
| Verification link goes to localhost | Update **Site URL** in Supabase Auth and `NEXT_PUBLIC_SITE_URL` in Vercel, then redeploy. |
| Photo upload fails with 403 | Re-run migration 4 (storage policies) and confirm the `chat-images` bucket exists. |
| Premium badge never appears | Check the webhook's delivery log in Stripe; the signing secret must match `STRIPE_WEBHOOK_SECRET`. |
