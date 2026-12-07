# CampusOne — SDNB Vaishnav College for Women

**CampusOne** is an integrated Campus Operations Management platform built with **Next.js 16 (App Router + Turbopack)**, **TypeScript**, **Tailwind CSS**, **Better Auth**, **Drizzle ORM**, **Neon Postgres**, and **Three.js**.

## Modules & Features

1. **Foundation, 8 Role Dashboards & Invite Flow** — Role-based access (`SUPER_ADMIN`, `CAMPUS_ADMIN`, `HOD`, `FACULTY_STAFF`, `STUDENT`, `SECURITY`, `MAINTENANCE`, `EVENT_COORDINATOR`), forced first-login password change, audit logs, and live notification bell.
2. **Bulk Import & Master Data CRUD (`/import`)** — CSV/XLSX bulk import wizard (10,000+ rows, header mapping, preview validation, duplicate handling, undo batch) for Departments, Students, Staff, Latecomers, Classrooms, Halls, and Timetables.
3. **Latecomer Management (`/latecomers`)** — Roll/QR arrival logging, ID card collection/return workflow, repeat-latecomer HOD alerts, PDF/Excel reports.
4. **Classroom Information (`/classrooms`)** — Real-time timetable & booking Free/Busy status by Block → Floor → Room with smart search.
5. **Hall Booking (`/halls`)** — Conflict-free venue reservations, HOD approval/decline queue, monthly calendar.
6. **Gate Pass & Geo-Fenced Live Map (`/gate-pass`)** — Rotating HMAC QR passes, GPS gate-fence verification, overdue escalation, live crowd map.
7. **Event Management (`/events`)** — Proposals, HOD approval, optional Google Forms + student-only built-in forms, QR attendance check-in, post-event feedback, custom PDF certificates (`/verify-certificate/[code]`), and mixed-department exam seating charts.
8. **Complaint Management (`/complaints`)** — Faculty/Staff submission with camera/gallery photo capture, category/department auto-routing, maintenance resolution timeline, and PDF/Excel reports.
9. **3D Campus Map (`/campus-map`)** — Interactive Three.js aerial campus map of SDNB Vaishnav College (landmarks A–N, Central Garden, Auditorium, Football Ground, Stadium, Hostel, Parking, Canteen, Library, Admin Block), live crowd heatmaps, floor explosion, block linking, and drag-and-drop layout editor.

## Local Development

```bash
npm install
cp .env.example .env
# Fill DATABASE_URL and BETTER_AUTH_SECRET in .env
npm run db:push
npm run db:seed
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Production Deployment

See [DEPLOY.md](./DEPLOY.md) for Neon Postgres + Vercel deployment instructions, migrations, Vercel Cron Jobs, and CSV import order.
