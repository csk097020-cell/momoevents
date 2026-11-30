# Setting up Momentary Momentos Events

You do this once. Everything happens in your web browser, and none of it needs a Mac.
Your live link will be **https://csk097020-cell.github.io/momoevents/**

## 1. Supabase (the database and photo storage)

Use a **new project** in your Supabase organization, separate from the MoMo app's project.

1. **Create the tables.** Open the project, then **SQL Editor → New query**. Paste in everything from `supabase/setup.sql` and click **Run**. You should see "Success. No rows returned."
2. **Let guests join without an account.** Go to **Authentication → Sign In / Providers**, turn on **Allow anonymous sign-ins**, then **Save**.
3. **Tell sign-in links where to go.** Go to **Authentication → URL Configuration**:
   - **Site URL:** `https://csk097020-cell.github.io/momoevents/`
   - **Redirect URLs:** add `https://csk097020-cell.github.io/momoevents/**`
4. **Let hosts make an account right away.** Go to **Authentication → Sign In / Providers → Email**, turn **Confirm email** off, then **Save**. (Turn it back on once you've connected a real email sender, below.)
5. **Copy two values** from **Project Settings → API** (or the **Connect** button):
   - **Project URL**, which looks like `https://abcd.supabase.co`
   - The **anon / publishable** key. This one is safe to share and goes in the app.
   - Never copy the **service_role / secret** key anywhere.

## 2. GitHub (where the app is published)

The Supabase URL and publishable key are already in `src/main.js`.
In the `momoevents` repo, go to **Settings → Pages**, and under *Build and deployment* set **Source** to **GitHub Actions**. After that, every change pushed to `main` publishes itself within a minute or two.

## Good to know

- **Host accounts** use an email and password. Email is only needed for "Forgot your password?" (and confirming new accounts, if Confirm email is on). Supabase's built-in email sends only a few emails per hour, which is fine for now. Before launch, connect a real email sender under **Authentication → Emails → SMTP** (Resend has a free plan).
- **Free plan storage** is 1 GB, which is roughly 2,000–3,000 framed photos and videos. Photos are about 300 KB each, and 10-second videos about 2–3 MB each.
- **Payments (Stripe) come later.** Every event has a `paid` field that is currently always "yes". Turning payments on means adding a checkout step to the review screen and having Stripe set `paid`. The rest of the app stays the same.
- **The album closes** 30 days after the event for guests, and the host can still download everything. Deleting the files automatically after it closes is a follow-up task.
