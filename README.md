# MIMOS Reliability Lab – Laboratory Management System (LMS)

Internal web app for the MIMOS Reliability Lab (ISO/IEC 17025):

- **Digital Job Information Sheet** (REL-F4-04 Rev D) – tablet-friendly form, ESD drawings with test-point pins, workflow, print / PDF.
- **Schedule** – timeline, month calendar and table; flags double-booking and calibration that expires during a job.
- **Calibration reminders** – 30 / 14 / 7 days before the due date, on the due date, then weekly while overdue. In the app, and as one daily e-mail digest.
- **Utilisation dashboard** – hours per equipment, KPIs, Excel / PDF export.

Technicians: see the one-page guide in [`docs/technician-guide.md`](docs/technician-guide.md).

---

## Setup, click by click

You do this **once**. It takes about an hour. You need a PC with a web browser and this project folder.

**Accounts you will create** (all have a free tier):

| Service | What it is for |
|---|---|
| GitHub | Stores the code (private) and runs the weekly backup |
| Vercel | Runs the website; holds the passwords ("environment variables") |
| Neon (added inside Vercel) | The database, in Singapore |
| Vercel Blob (added inside Vercel) | Private storage for photos, drawings and certificates |
| Gmail | The sender address for reminder e-mails |

> **Costs – read before you start.** Vercel's free **Hobby** plan is meant for personal, non-commercial use. An internal MIMOS system may need the **Pro** plan (paid, per member per month). Check this with your IT/procurement team before production use. Neon and Vercel Blob free tiers are enough to start; their usage is shown in the Vercel dashboard. Nothing in this guide turns on a paid feature by itself.

### Step 1 – GitHub account and private repository

1. Go to <https://github.com/signup> and create an account (use the lab's work e-mail). Turn on two-factor authentication when asked (**Settings → Password and authentication**).
2. Click **+** (top right) → **New repository**.
3. Name: `mimos-reliability-lms`. Select **Private**. Do **not** tick "Add a README". Click **Create repository**.
4. Keep that page open: it shows the repository address, like `https://github.com/<your-account>/mimos-reliability-lms.git`.
5. On this PC, open **PowerShell** in the project folder and run (replace the address):

   ```powershell
   git add .
   git commit -m "MIMOS Reliability LMS"
   git branch -M main
   git remote add origin https://github.com/<your-account>/mimos-reliability-lms.git
   git switch -c preview
   git push -u origin preview
   ```

   A browser window asks you to sign in to GitHub the first time. The code goes to a branch called **preview** first; it is copied to **main** (production) only after you have tested it (Step 11).

   Never committed (already excluded by `.gitignore`): the `.env` file with passwords, the `data/` folder with the master-list file, and local test files.

### Step 2 – Vercel project

1. Go to <https://vercel.com/signup> → **Continue with GitHub**.
2. **Add New… → Project** → find `mimos-reliability-lms` → **Import**. (If it is not listed: **Adjust GitHub App Permissions** → allow this repository.)
3. Framework preset: **Next.js** (detected automatically). Leave the build settings as they are.
4. Click **Deploy**. The first deploy **fails** because the database is not connected yet – that is expected.

### Step 3 – Database (Neon) and file storage (Blob)

In the Vercel project, open the **Storage** tab.

**Neon database**

1. **Create Database → Neon (Serverless Postgres) → Continue**.
2. Region: **Singapore (aws-ap-southeast-1)**. Plan: Free. Name: `mimos-lms`. **Create**.
3. Connect it to the project for **Production** and **Preview**. Tick **"Create database branch for deployment" → Preview** if offered – then every preview gets its own copy of the database and cannot damage production data.
4. Vercel adds variables such as `DATABASE_URL` and `DATABASE_URL_UNPOOLED` automatically.

**Blob storage**

1. **Create Database → Blob → Continue**.
2. Name: `mimos-lms-files`. Access: **Private**. Region: **Singapore** if offered. **Create**, connect to **Production** and **Preview**.
3. Vercel adds `BLOB_STORE_ID` and `BLOB_WEBHOOK_PUBLIC_KEY` automatically (older stores add `BLOB_READ_WRITE_TOKEN` instead). Either works. **Redeploy** afterwards so the app sees them.

### Step 4 – Gmail sender and App Password

1. Create a Gmail account used only for sending, e.g. `mimos.rel.lms@gmail.com` (<https://accounts.google.com/signup>).
2. In that account: **Manage your Google Account → Security → 2-Step Verification** → turn it on.
3. Then open <https://myaccount.google.com/apppasswords>, name it `LMS`, **Create**. Copy the 16-letter password (spaces do not matter). You only see it once.
4. The App Password belongs to **this** account: `SMTP_USER` must be this exact address (Step 5).

### Step 5 – Environment variables (passwords and settings)

Vercel → project → **Settings → Environment Variables**. Add each one below, ticking **Production** and **Preview** (and **Development** is not needed).

| Name | Value |
|---|---|
| `DATABASE_URL` | Added by Neon in Step 3 – leave it. |
| `DIRECT_URL` | Copy the value of `DATABASE_URL_UNPOOLED` (click the eye icon → copy). |
| `BLOB_STORE_ID` (or `BLOB_READ_WRITE_TOKEN`) | Added by Blob in Step 3 – leave it. |
| `AUTH_SECRET` | A long random text. On this PC run `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` and paste the result. |
| `CRON_SECRET` | Another random text, made the same way. |
| `SMTP_HOST` | `smtp.gmail.com` |
| `SMTP_PORT` | `465` |
| `SMTP_USER` | The Gmail address from Step 4. |
| `SMTP_PASS` | The 16-letter App Password from Step 4. |
| `EMAIL_FROM` | `MIMOS Reliability Lab <the Gmail address>` |
| `APP_BASE_URL` | The address of the site, e.g. `https://mimos-reliability-lms.vercel.app` (Vercel → project → **Domains**). Used for links in e-mails. |

Changing the e-mail provider later (e.g. Microsoft 365 or Resend) only means changing the five `SMTP_*`/`EMAIL_FROM` values – no code changes.

### Step 6 – Deploy (this also creates the database tables)

1. Vercel → **Deployments** → the failed deployment → **⋯ → Redeploy**.
2. During the build Vercel runs `prisma migrate deploy`, which creates or updates the database tables. You can see it in the build log ("All migrations have been successfully applied").
3. When the status is **Ready**, open the URL: you see the LMS sign-in page.

The site runs in Vercel's Singapore region (`vercel.json`), next to the database. The daily calibration check is scheduled in `vercel.json` (`0 0 * * *` = 08:00 Malaysia time; on the free plan it may run any time within that hour).

### Step 7 – Create the first Admin user

This is done once, from this PC, against the production database.

1. Vercel → **Settings → Environment Variables** → `DATABASE_URL` (Production) → copy the value.
2. In PowerShell in the project folder (one line each; replace the placeholders):

   ```powershell
   $env:DATABASE_URL = "<paste the production DATABASE_URL>"
   npm run create-admin -- admin "Your Full Name" you@mimos.my
   Remove-Item Env:DATABASE_URL
   ```

3. It prints a **temporary password**. Sign in on the website with username `admin` and that password; you must choose a new password immediately (at least 10 characters, letters and numbers).
4. Add the other users in the app: **Users → Add user** (each gets a temporary password to pass on in person).

### Step 8 – Import the equipment master list

1. Sign in as Admin → **Master-list import**.
2. Choose `REL-L4-08_Equipment_Master_List.xlsx`. The file is read in your browser; only the rows are sent.
3. Review the **Data-quality report**: resolve or acknowledge every flag, confirm the "calibrated via" items, then **Commit**. Expect 32 equipment, 44 tools and the sub-components (load cells under UT01).
4. Re-importing a newer master list later updates items by Eqt ID; it never creates duplicates.

### Step 9 – Test e-mail and calibration reminders

1. **Notification settings → Send test email** to your own address. Check the inbox (and spam folder). The **Outbox** page shows every e-mail and the server's reply.
2. Give users an e-mail address (**Users**) – reminders go to Lab Managers, Admins, Engineers and the item's owner.
3. **Run check now** runs the daily check immediately. Running it again the same day sends nothing new.
4. Each user can switch reminder e-mails off under **🔔 → My notifications** (Lab Managers always get Overdue e-mails), and turn on desktop pop-ups.
5. Enter this year's Malaysian public holidays under **Public holidays** (used by the utilisation dashboard).

### Step 10 – Backups (weekly) and a restore test

**Weekly backup**

1. GitHub → repository → **Settings → Secrets and variables → Actions → New repository secret**.
   Name `DIRECT_URL`, value: the production `DATABASE_URL_UNPOOLED` from Vercel. **Add secret**.
2. **Actions** tab → enable workflows if asked → **Weekly database backup → Run workflow**. After ~2 minutes it shows a green tick; the run page lists an artifact `lms-db-<date>` (the database dump). It then runs every Monday 02:00 MYT and keeps each dump for 90 days.
3. The backup covers the database (all records and the audit trail). Photos, drawings and certificates stay in Vercel Blob storage.

**Restore test (do this once after the first backup, and after major changes)**

1. Neon console (Vercel → Storage → `mimos-lms` → **Open in Neon**) → **Branches → Create branch**, name `restore-test`.
2. In that branch: **Databases → New database**, name `restore_test`. Copy its **direct** (not pooled) connection string from **Connection details**.
3. GitHub → **Settings → Secrets → Actions** → new secret `RESTORE_TEST_URL` = that connection string.
4. **Actions → Restore test → Run workflow**. A green tick and a table of record counts (users, equipment, jobs, …) means the backup restores correctly.
5. Delete the `restore-test` branch in Neon afterwards.

To restore production for real, contact whoever maintains the system; the same `pg_restore` command in `.github/workflows/restore-test.yml` is used against a new Neon branch, which is then made the primary branch.

### Step 11 – Preview first, then production

- Everything is tested on the **preview** branch first: Vercel builds a **Preview** deployment for it automatically (Vercel → Deployments; the URL is only for signed-in Vercel team members).
- Check it from a phone and a PC: sign in, open a JIS, the schedule and the dashboard.
- When it is right, publish to production: GitHub → **Pull requests → New** → `preview` into `main` → **Create** → **Merge**. Vercel deploys `main` as Production.

---

## Daily operation

| Who | Where |
|---|---|
| Technicians | **JIS** (new sheet, tablet friendly), **Schedule**, **Equipment**, **Dashboard** |
| Engineers | + edit any JIS, cancel jobs, close a verified JIS |
| Lab Managers | + **verify and lock** a JIS, unlock a verified JIS (with reason), drag jobs on the schedule, record calibrations, equipment status/owner/availability, public holidays, user roles |
| Admins | + users, master-list import, notification settings, Outbox, settings, demo data |

Demo data: **Settings → Demo data** creates 12 sample jobs (DEMO-01…12) to try the schedule and dashboard; **Delete all demo data** removes them permanently. Real jobs are never touched.

## Security and records (ISO/IEC 17025)

- Every page and API needs a signed-in user; the cron route needs `CRON_SECRET`. Sessions end after 8 hours; 5 wrong passwords lock the account.
- Uploaded files are private and only served to signed-in users.
- Every change to a JIS, equipment or calibration record is logged (who, when, old value, new value). Nothing is hard-deleted except demo data; removals need a reason. A verified JIS is locked; its files cannot change.
- Reminder e-mails contain only equipment data (Eqt ID, description, due date) and a link.
- Passwords and keys exist only in Vercel/GitHub settings and the local `.env` file (never committed).

## For developers

Requirements: Node.js 22+ (tested on 26), Git.

```powershell
npm install
copy .env.example .env          # then fill in values
npx prisma dev -n mimos-lms --detach   # local database; put its URL in DATABASE_URL and DIRECT_URL
npx prisma migrate deploy
npm run create-admin -- admin "Local Admin"
npm run dev                     # http://localhost:3000
```

Without `BLOB_STORE_ID` / `BLOB_READ_WRITE_TOKEN`, uploads go to `.local-blob/`; without `SMTP_HOST`, e-mails are recorded in the Outbox but not sent.

| Command | What it does |
|---|---|
| `npm run typecheck` / `npm run lint` | Type and lint checks |
| `npm test` | Unit tests (calibration status, triggers, utilisation maths, …) |
| `npm run build && npm run test:e2e` | Browser tests on desktop and tablet (local database only; never sends e-mail) |

Stack: Next.js (App Router, TypeScript), Prisma + Neon Postgres, Auth.js, Vercel Blob (private), Nodemailer (SMTP), Tailwind CSS, Recharts, SheetJS. Times are stored in UTC and shown in Malaysia time (DD/MM/YYYY).
