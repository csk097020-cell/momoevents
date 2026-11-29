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
4. **Copy two values** from **Project Settings → API** (or the **Connect** button):
   - **Project URL**, which looks like `https://abcd.supabase.co`
   - The **anon / publishable** key. This one is safe to share and goes in the app.
   - Never copy the **service_role / secret** key anywhere.

## 2. GitHub (where the app is published)

In the `momoevents` repo:

1. **Settings → Pages →** under *Build and deployment*, set **Source** to **GitHub Actions**.
2. **Settings → Secrets and variables → Actions → Variables** tab → **New repository variable**. Add two:
   - `VITE_SUPABASE_URL` = your Project URL
   - `VITE_SUPABASE_ANON_KEY` = the anon / publishable key
3. **Actions** tab → **Publish the app** → **Run workflow**. After about a minute, the app is live at the link above.

Until both variables are added, the publish step is simply skipped, so you won't get any failed-build emails.

## Good to know

- **Host sign-in** uses an emailed link. Supabase's built-in email sends only a few emails per hour, which is fine for now. Before launch, connect a real email sender under **Authentication → Emails → SMTP** (Resend has a free plan).
- **Free plan storage** is 1 GB, which is roughly 2,000–3,000 framed photos and videos. Photos are about 300 KB each, and 10-second videos about 2–3 MB each.
- **Payments (Stripe) come later.** Every event has a `paid` field that is currently always "yes". Turning payments on means adding a checkout step to the review screen and having Stripe set `paid`. The rest of the app stays the same.
- **The album closes** 30 days after the event for guests, and the host can still download everything. Deleting the files automatically after it closes is a follow-up task.
