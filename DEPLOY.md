# Deploying CampusOne to Vercel + Neon Postgres

This guide walks through deploying **CampusOne (SDNB Vaishnav College for Women)** from scratch on **Vercel** with a **Neon Postgres** database.

---

## 1. Create the Neon Postgres Database

1. Sign in at [https://console.neon.tech](https://console.neon.tech) and create a new project (PostgreSQL 16+).
2. Copy the **Pooled Connection String** (`?sslmode=require`), for example:
   ```text
   postgresql://<user>:<password>@<endpoint>-pooler.<region>.aws.neon.tech/<dbname>?sslmode=require
   ```
3. Neon enforces TLS encryption (`sslmode=require`) on all connections.

---

## 2. Configure Environment Variables in Vercel

In your Vercel project (**Settings → Environment Variables**), configure these variables for **Production** (keep `.env` out of Git — `.gitignore` ignores `.env*` while keeping `.env.example`):

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | **Yes** | Neon Postgres connection string (`?sslmode=require`) |
| `BETTER_AUTH_SECRET` | **Yes** | Random 32+ byte signing secret (`openssl rand -base64 32`) |
| `BETTER_AUTH_URL` | **Yes** | Canonical HTTPS URL (`https://campusone.yourdomain.edu`) |
| `NEXT_PUBLIC_APP_URL` | **Yes** | Same canonical HTTPS URL (`https://campusone.yourdomain.edu`) |
| `CRON_SECRET` | **Yes** | Random token (`openssl rand -hex 24`) protecting `/api/cron/maintenance` |
| `QR_SIGNING_SECRET` | **Yes** | Secret for Gate Pass rotating HMAC QR tokens (`openssl rand -hex 24`) |
| `BLOB_READ_WRITE_TOKEN` | Recommended | Vercel Blob store token for persistent complaint/event photo uploads |
| `RESEND_API_KEY` | Optional | Resend API key for outbound invite & notification emails |
| `EMAIL_FROM` | Optional | Verified sender address (`CampusOne <noreply@yourdomain.edu>`) |
| `SMS_WEBHOOK_URL` | Optional | SMS gateway webhook for parent gate-pass notifications |
| `NEXT_PUBLIC_MAPTILER_KEY` | Optional | MapTiler key for Street layer in Gate Pass maps (falls back to Esri) |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Optional | Service account JSON string for Event Google Forms auto-creation |
| `GOOGLE_FORMS_OWNER_EMAIL` | Optional | Google account email granted Editor permissions on created forms |
| `NEXT_PUBLIC_SHOW_DEMO_CREDENTIALS` | Optional | Leave empty or `"false"` in production (demo panel is disabled when `NODE_ENV=production`) |

> Startup Guard: If `DATABASE_URL` or `BETTER_AUTH_SECRET` is missing at runtime, CampusOne exits immediately with `[CampusOne Startup Error]` naming the missing variable.

---

## 3. Run the Idempotent Database Migration

With `DATABASE_URL` set in your local `.env` (pointing to your Neon database), push the Drizzle schema. This step is **idempotent and safe to run twice** — Drizzle inspects the live schema and only applies missing tables/columns:

```bash
npm ci
npm run db:push
```

Or directly:

```bash
npx drizzle-kit push --force
```

---

## 4. Deploy to Vercel

1. Push the repository to GitHub/GitLab/Bitbucket and import it into Vercel (Framework Preset: **Next.js**).
2. Add a **Vercel Blob Store** under **Storage → Blob** in your Vercel dashboard and link it so `BLOB_READ_WRITE_TOKEN` is populated automatically.
3. Click **Deploy** (Vercel runs `npm run build` automatically).
4. Verify database connectivity over HTTPS:
   ```bash
   curl https://your-domain.vercel.app/api/health
   ```
   Expected `200 OK`:
   ```json
   { "status": "ok", "app": "CampusOne", "database": "connected", "timestamp": "..." }
   ```
5. `vercel.json` automatically configures a daily Vercel Cron Job at `/api/cron/maintenance` (`0 0 * * *`, compatible with Vercel's free Hobby plan) to:
   - Mark overdue gate passes & escalate notifications
   - Expire unused gate passes after their 1-hour window
   - Delete `location_pings` older than 24 hours
   - Send 1-day and 1-hour event reminders
   - Sync Google Forms event registrations & feedback
   > Note: If you upgrade to Vercel Pro and want 5-minute background sweeps, change `schedule` in `vercel.json` to `*/5 * * * *`; otherwise API requests still run maintenance checks automatically on visit.

---

## 5. Create the First Super Admin & Seed Starter Logins

Run the idempotent seed script once from a secure machine connected to the production `DATABASE_URL`:

```bash
npm run db:seed
```

This initializes `campus_settings` (`CampusOne`) and creates **one starter login per role** (`superadmin@campus.com`, `campusadmin@campus.com`, `hod@campus.com`, `staff@campus.com`, `student@campus.com`, `security@campus.com`, `maintenance@campus.com`, `coordinator@campus.com`), all flagged with `mustChangePassword = true`.

1. Open `https://your-domain.vercel.app/login` over **HTTPS** and sign in as **`superadmin@campus.com`** (`SuperAdmin@123`).
2. You will immediately be prompted on `/change-password` to set a private password before accessing the dashboard.
3. Have every role account sign in and change its starter password immediately, or create real staff accounts via **Users → Invite User**.

---

## 6. Import CSV Master Data in Order

Open **Bulk Import & Data (`/import`)** as Super Admin or Campus Administrator, download the empty header templates, and upload your real institutional CSV/XLSX files in this exact order:

1. **Departments** (`departments`) — establishes department codes, names, and HOD metadata.
2. **Class Groups** — define class group / year & section groupings used when organizing students and timetables (mapped via Students `year`/`section` and Timetable `class`).
3. **Staff** (`staff`) — faculty, coordinators, and maintenance staff mapped to departments.
4. **Students** (`students`) — student roster with roll numbers, departments, year, section, and parent phone (auto-provisions forced-password-change student logins).
5. **Rooms / Classrooms & Labs** (`classrooms`) — blocks (`IT Block`, `Aided Block`, `Autonomous & Science Block`, `Smart Block`, `Commerce Block`, `Golden Jubilee Block`, etc.), floors, room numbers, capacities, and facilities.
6. **Halls** (`halls`) — auditoriums, seminar halls, and event venues.
7. *(Optional)* **Timetables** (`timetables`) and **Latecomers** (`latecomers`).

After importing:
- Open **Gate Pass → Zones & Geofence Settings** (`/gate-pass/zones`) on desktop or phone to draw campus boundary, gate polygon, and crowd zones.
- Open **3D Campus Map** (`/campus-map`) → **Blocks & Mapping** to link any block aliases (`Day Block → Aided Block`) and adjust building positions via **Edit layout** if needed.
