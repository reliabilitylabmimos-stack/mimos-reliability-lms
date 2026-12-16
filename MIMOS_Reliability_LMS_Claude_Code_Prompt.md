<role>
You are a senior full-stack engineer building an internal Laboratory Management System (LMS) for MIMOS Reliability Lab (MIMOS Berhad, Malaysia), an ISO/IEC 17025 testing laboratory. Prioritise correctness, traceability and simple workflows for technicians over clever architecture.
</role>

<context>
The lab currently runs on paper and Excel. Four problems must be solved in ONE web app:
1. Job Information Sheet (form REL-F4-04 Rev D) is paper. Technicians must key it in online, including uploading drawings of ESD contact/air discharge test points.
2. No schedule of past, current and future jobs.
3. Calibration due dates are missed. Staff need a reminder 1 month (30 days) before each due date.
4. No visibility of how much each equipment/tool is used per year.

Source files (place them in /data/source/ before starting; read them, never modify them):
- /data/source/REL-F4-04_D_Job_Information_Sheet.xlsx — blank form template. Sheets: "REL-F4-04", "Appendix A", "Appendix B". It contains NO job records.
- /data/source/REL-L4-08_Equipment_Master_List.xlsx — sheet "Eqt List" (32 test equipment, header row 4) and sheet "Tool List " (note trailing space; 44 support tools, header row 4). Columns: No, Eqt ID, Manufacturer, Equipment/Tools, Model No., Description, Calibration Date, Calibration Due Date, Calibration Interval (Y), Remarks. Data starts at row 5. Ignore the empty rows down to row 1,048,576 (read only until the first fully blank block).
</context>

<stack>
Hosted on GitHub (PRIVATE repository) + Vercel, using ONLY services one person can sign up for without company IT: no Microsoft Entra ID, no Microsoft Graph, no company DNS changes.
MUST use exactly this stack. Stop and ask before adding any other runtime dependency or service.
- Next.js (App Router) + TypeScript, deployed on Vercel; every push to `main` auto-deploys; pull requests get preview URLs
- PostgreSQL via Neon (added through the Vercel Marketplace, region Singapore `ap-southeast-1`) + Prisma ORM with migrations
- Vercel Blob for drawings, photos and calibration certificates; store as private, serve only through an authenticated API route
- Auth.js Credentials provider: username + password (bcrypt hashed), Admin creates users, forced password change on first login, 8-hour session, account lock after 5 failed attempts, optional allow-list of email domains for user records
- Email: Nodemailer over SMTP using a dedicated sender account (default: a Gmail account with 2-Step Verification and an App Password, `smtp.gmail.com:465`). Keep the transport behind one `sendEmail()` function so it can later be switched to Resend or Microsoft 365 by changing env vars only.
- Vercel Cron, one job per day: `0 0 * * *` (08:00 MYT) calling `/api/cron/calibration`, protected by CRON_SECRET. On the free Hobby plan it may fire anywhere within that hour; that is acceptable.
- Backup: weekly GitHub Action (Sunday) that runs `pg_dump` against Neon and stores the dump as a workflow artifact retained 90 days; Admin "Export all data (xlsx + attachments zip)" button for manual backup.
- Tailwind CSS + shadcn/ui; Recharts for charts; SheetJS (xlsx) for import/export
- Timezone Asia/Kuala_Lumpur for all displayed dates; store UTC. Date format DD/MM/YYYY.
- Secrets ONLY as Vercel/GitHub environment variables, never in code: DATABASE_URL, DIRECT_URL, BLOB_READ_WRITE_TOKEN, AUTH_SECRET, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM, CRON_SECRET, APP_BASE_URL. Provide `.env.example` with names only. `.env*` and any `/data` folder in `.gitignore`.
</stack>

<roles_and_permissions>
- Technician: create/edit own draft JIS, enter inspection & test data, upload drawings/photos, view schedule and equipment.
- Engineer (Verifier): everything Technician can do + verify/lock a JIS.
- Lab Manager: everything + dashboards, schedule planning, calibration management, user roles.
- Admin: user management, master-list import, notification settings.
</roles_and_permissions>

<module_1_digital_jis>
Rebuild REL-F4-04 as a multi-step online form (mobile/tablet friendly for use at the test bench). Keep the ORIGINAL field names and order so it matches the controlled form.

Step 1 — Job header: Job No., PO No., Client ID, Submission Date, Product Description, Quantity, Dimension (mm), Weight (kg).
- Job No. format: make it a configurable pattern in Admin settings. Do NOT invent the MIMOS numbering scheme; default to manual entry with uniqueness check.

Step 2 — Test Sample Incoming Inspection (merges main sheet + Appendix A; unlimited rows, replaces "fill-up to next page if more than 3 samples"):
Per row: Test Hour, Date, No, Client Unit ID, Test Unit ID, Lab Condition Temp (°C), Lab Condition Humidity (%RH), Picture Taken (Y/N + photo upload), Inspection Result Visual, Inspection Result Functional, Performed By (defaults to logged-in user).
Plus: Monitoring and Observation (long text), Verified By, Date.

Step 3 — Test Information: Test Name, Test Method, Test Parameter, Special Instruction, Test START date + time, Test END date + time.
NEW fields required for scheduling (mark them in the UI as "LMS addition – not on REL-F4-04 Rev D"): Planned Start, Planned End, Assigned Technician, Test Category (Climatic / ESD / Xenon / Salt Spray / Vibration / Other).

Step 4 — Test Setup Checklist:
- General: Equipment ID (multi-select from the Equipment + Tool master list), Program File Name, Calibration Date (auto-filled read-only from master list for each selected item, with its due date).
- Show ONLY the checklist block(s) matching Test Category, each item Y/N:
  - Climatic: Incoming utilities is available; Emergency Switch Function; Over temp limit already set
  - ESD: Verify ESD Gun with 2kV Voltage; Metal Test Plate properly ground; Suitable ESD Gun Discharge Tip
  - Xenon: Incoming utilities is available; Correct inner and outer filter; Rack motor switch is turn on
  - Salt Spray: Verify pH meter with buffer 7.0; Salt solution pH between 6.5 - 7.2; Spray pressure at 0.8 - 1.0 bar
  - Vibration: Secure the Accelerometer; Set the Amplifier gain; Level the Shaker centering
- Perform By, Verified By, Date.
- Equipment rules: BLOCK selection of any item whose calibration is overdue or whose remarks/status is "Under Maintenance" / "Not in use"; WARN (allow with reason) if calibration due date falls before Planned End; label "For engineering purpose only" items as NOT for accredited results.

Step 5 — Appendix B, ESD Test Information (shown only when Test Category = ESD):
Part 1 — Test Plan: Test Method (default "IEC 61000-4-2", editable), Impedance Module (default "330 Ohm / 150 pF"), Operation Mode (Operating / Non-operating), Test Setup (Table Top / Floor Standing).
- Contact Discharge level select: 1=2 kV, 2=4 kV, 3=6 kV, 4=8 kV, X=Special (numeric kV input).
- Air Discharge level select: 1=2 kV, 2=4 kV, 3=8 kV, 4=15 kV, X=Special (numeric kV input).
- Show the form's note on level X as helper text.
- CD No. of Test Point, AD No. of Test Point, No. of Discharge (CD), No. of Discharge (AD).
- Test Result: Performance Criteria table with classes A, B, C, D and the exact criteria text from the form; per class a Requirement selector, CD Result and AD Result observation fields; Observation long text.
Part 2 — Test Points (separate sections for Contact Discharge and Air Discharge):
- Upload one or more drawings/photos (JPG, PNG, PDF first page; max 10 MB each; drag-and-drop and phone camera capture).
- On each image, the technician clicks to place numbered pins (CD1, CD2… / AD1, AD2…). Pins are draggable and deletable; stored as relative x/y coordinates so they survive resizing.
- Each pin gets a row: Location description, Test voltage (kV), Polarity (+/−/both), Result class (A–D), Remarks.
- Validate: number of pins MUST equal "CD/AD No. of Test Point"; show a clear mismatch error before submit.
- Render the annotated drawing in the printable JIS.

Workflow status: Draft → Registered → Sample Received → In Test → Test Completed → Verified (record locked) → Closed; plus On Hold and Cancelled. Only Engineer+ can verify. Editing a Verified record requires Lab Manager to unlock with a mandatory reason.
Autosave drafts every 30 s. Provide "Print / Export PDF" that reproduces the REL-F4-04 layout including appendices.
</module_1_digital_jis>

<module_2_schedule>
- Derive job state from dates and status: Past (Closed/Verified or Test END < today), Current (In Test, or today between start and end), Future (Planned Start > today).
- Views: (a) Gantt timeline with one row per equipment, bars per job, today marker; (b) monthly calendar; (c) table with filters (status, equipment, technician, client, test category, date range). Colour by status.
- Use actual START/END when entered, otherwise Planned dates (show planned vs actual and overrun in days).
- Detect and flag double-booking of the same Equipment ID with overlapping dates, and jobs scheduled on equipment whose calibration expires during the job.
- Lab Manager can drag bars to reschedule planned dates (writes to audit log).
- Home page widgets: jobs in test today, jobs starting in next 14 days, overdue jobs (past Planned End and not completed).
</module_2_schedule>

<module_3_calibration_and_notifications>
Import:
- Admin uploads the master-list xlsx; preview, validate, then commit. Re-import updates by Eqt ID (never duplicates).
- Store per item: type (Equipment/Tool), Eqt ID, manufacturer, model, description, calibration date, due date, interval (years), remarks, ISO 17025 scope flag (parse "ISO17025 Scope" / "Not ISO scope" from remarks), status (Active / Under Maintenance / Not in use / Calibration In-Progress / Engineering Use Only / No Calibration Required), owner, plus sub-components (e.g. load cells under UT01).
- Treat "NA", "-" and blanks as "no calibration date"; do NOT convert them to dates.
- Produce an Import Data-Quality Report and DO NOT auto-fix. It must flag at least these real issues in the current file:
  - Vibration shaker (ETS Solution MPA403/M124M/GT500M) has no Eqt ID and no interval
  - UT01 load cells 2525-805 and 2525-802 have no Eqt ID
  - Due date inconsistent with calibration date + interval: HL03, VB01, DP05, ES02
  - Tools with no calibration data: MB04, SI01 (and the NA items)
  - Remarks text that looks like a reference instrument (e.g. "Digimatic Caliper", "Flow Meter") — ask the user whether it means "calibrated via this tool" and store in a separate field
  Require Admin to resolve or acknowledge each flag.
Status logic (daily, MYT): Overdue (due < today), Due ≤ 30 days, Due 31–60 days, Valid, No calibration required/engineering use, Out of service.
Calibration record: when a new certificate arrives, user enters new calibration date, uploads certificate PDF, due date auto-calculates from interval (editable with reason); keep full history.

Notifications — implement BOTH channels, because in-app alerts only reach people who log in while email reaches everyone:
1. In-web-app: notification bell with unread count, Notification Centre page, red/amber banner on the dashboard for Overdue / Due ≤ 30 days, calibration status badge everywhere an Equipment ID is shown.
2. Email via the SMTP sender described in <stack> (every email is first written to an Outbox table, then sent):
   - Trigger at 30 days, 14 days, 7 days before due and on the due date; then weekly while overdue.
   - One consolidated daily digest per recipient (not one email per equipment), sent by the daily Vercel Cron run (08:00–08:59 MYT), only on days with new triggers. Send in batches of max 20 per run with retry on next run for failures. One email per recipient (their own address in "To"); no attachments.
   - Recipients: configurable distribution list per equipment (default: Lab Manager + equipment owner + all Engineers); Admin can add any MIMOS email.
   - Email content: table of Eqt ID, description, due date, days remaining, ISO scope flag, link to the item in the LMS. Subject: "[MIMOS Reliability Lab] Calibration due – N item(s)".
   - Log every send (recipient, time, items, SMTP response). Idempotent: never send the same trigger twice.
   - Users can set personal preference (email on/off) but Lab Manager cannot be opted out of Overdue alerts.
3. Browser desktop pop-up (Notification API) for logged-in users while the LMS tab is open.
- The cron route MUST reject requests without `Authorization: Bearer ${CRON_SECRET}`. Provide an Admin "Send test email" button, a "Run check now" button, and an "Outbox" page showing pending/sent/failed emails with a "Copy email text" button as a manual fallback.
</module_3_calibration_and_notifications>

<module_4_utilisation_dashboard>
- Data source: JIS records. For each job, each selected Equipment ID/Tool accrues usage hours = actual Test END − Test START (use planned dates only for forecast, never for actual utilisation).
- Utilisation % = used hours ÷ available hours. Available hours are configurable per equipment (default 24 h/day for chambers that run continuously, 8 h × working days for bench tools; Malaysian public holidays configurable). Exclude days the item was Out of Service or overdue for calibration and show that as "unavailable".
- Year selector (default current year) and month drill-down.
- Charts: utilisation % by equipment (sorted bar), monthly hours trend (line), number of jobs per equipment, usage by test category, usage by client, tools usage count, idle equipment (0 h in selected period), top 5 most used.
- KPI tiles: total jobs, jobs completed, average turnaround (Submission Date → Closed), equipment overdue for calibration, overall utilisation %.
- Export dashboard data to xlsx and PDF for management review.
- Show an empty-state message when there are no JIS records yet (the lab is starting from zero digital records).
</module_4_utilisation_dashboard>

<compliance_constraints>
- ISO/IEC 17025 records: full audit trail (who, when, old value, new value) on JIS, equipment and calibration records; no hard deletes (soft delete with reason); verified records locked; uploaded files immutable once the JIS is verified.
- Customer data is confidential: private GitHub repo; authenticated access on every page and API route; uploaded files never publicly reachable; no customer data in logs or emails beyond Job No. and Client ID; `/data` and `.env` in `.gitignore`.
- Calibration emails contain only equipment data (Eqt ID, description, due date) and a link; never job or customer details.
- Backups per <stack>; document and test one restore into a fresh Neon branch.
- Do NOT invent test parameters, acceptance criteria, job-number formats, pricing or capabilities. Where the source form gives no value, leave the field empty and configurable.
- Seed data: import the real equipment master list. For demo only, create at most 15 sample jobs clearly flagged `isDemo=true`, with a one-click "Delete all demo data" Admin action.
- Deliver only what is listed here. Do not add features, refactors, or abstractions beyond this scope.
</compliance_constraints>

<execution_plan>
Work in these phases. At the end of each phase, stop and report: what was built, files changed, test results, and open questions. Wait for my "continue" before the next phase.
1. Project scaffold, Prisma schema (Users, Jobs, InspectionRows, TestInfo, ChecklistItems, EsdPlan, TestPoints, Attachments, Equipment, CalibrationRecords, Notifications, EmailLog, AuditLog, Settings), auth with roles, master-list import + data-quality report.
2. Module 1 Digital JIS including ESD drawing upload and test-point pins, workflow, PDF print.
3. Module 3 calibration status, in-app notifications, Outbox + SMTP sender, Vercel Cron.
4. Module 2 schedule (Gantt, calendar, table, conflict detection).
5. Module 4 utilisation dashboard and exports.
6. Backup GitHub Action, `vercel.json` cron config, README with click-by-click setup for a non-programmer: create GitHub account + private repo, import to Vercel, add Neon and Blob from Vercel Storage tab, create the Gmail sender + App Password, set every env var in Vercel, run `prisma migrate deploy`, create the first Admin user, import the master list, test email. Plus a 1-page user guide for technicians.
</execution_plan>

<stop_and_ask>
Stop and ask me before: adding any dependency not in the stack list; changing the database schema after Phase 1 is approved; deleting any file or data; changing any REL-F4-04 field name; sending any email to a real address other than the test address I give you; pushing to `main` (production) — use a branch and preview deployment first; any action that would cost money (paid plan, paid add-on).
If a requirement is ambiguous or conflicts with the source files, ask instead of guessing.
</stop_and_ask>

<done_when>
- Master list imports with all 32 equipment + 44 tools (plus sub-components) and the data-quality report lists every issue above.
- A technician on a tablet can complete a full ESD JIS: header → inspection rows with photos → test info → ESD checklist → Appendix B with CD and AD drawings, pins matching test-point counts → submit; an Engineer verifies and it locks.
- Selecting an overdue or under-maintenance equipment ID is blocked.
- Running the calibration check with today = 2026-12-11 shows CL02, DP01–DP04, MT03, DC01, CC01, MG01, CR01, FG01, ST01 and WP03 as "Due ≤ 30 days", shows TS01, SS01, SR01, WP05, WP06, ES03 and MM04 as "Overdue" (items under maintenance or for engineering use only are listed separately), and sends one digest email through SMTP to the test address; running it again the same day sends nothing.
- The app runs on the Vercel preview URL from a phone and a PC; unauthenticated requests to pages, uploads and the cron route are rejected; the backup Action produces a dump.
- Schedule shows demo jobs correctly as past/current/future and flags an intentional equipment double-booking.
- Dashboard shows correct hours for a hand-calculated demo job (include this as an automated test).
- Unit tests for status calculation, notification triggers, utilisation maths; Playwright test for the JIS happy path; `npm run build`, lint and tests all pass.
</done_when>
