# EMS: connected HR operations, hire to retire

A full-stack HR system built with **React + Vite**, **Node.js + Express** and **MongoDB**.
It covers the whole employee lifecycle (hiring, onboarding, leave, payroll, offboarding) as
**one connected workflow**, not separate forms. Every change is recorded, notified and pushed
live to every open browser tab.

## The problem

Small HR teams often keep people data in separate tools or spreadsheets: one for leave,
one for payroll, one for hiring. Nothing talks to anything else:

- Approving leave doesn't update attendance or the payroll.
- A hired candidate has to be typed in again as an employee.
- Nobody notices that a passport expires next month.
- Headcounts are typed by hand and drift from reality.

EMS started like that: eleven separate CRUD screens. It was rebuilt so that **one action
updates everything it affects**, and the dashboard always tells the truth.

## What it does

| Area | What happens |
|---|---|
| **Hire** | Recruitment board (drag candidates through stages). **Hire** creates the employee, an onboarding checklist with due dates, and links the candidate. No retyping. |
| **Onboard** | Checklist status follows the ticks. Hand over a laptop from the equipment step. Overdue steps raise reminders. Finishing makes the employee **Active**. |
| **Leave** | Days are counted as working days (weekends and company holidays skipped). Balances per type, overlap checks, and a team-coverage warning. Approval fills attendance; cancelling removes it. Employee status switches to *On Leave* automatically. A company setting decides what happens when a request goes **over the balance**: only admins may approve it, it isn't allowed, or the extra days become unpaid (and payroll deducts them). Another setting decides **who approves**: any manager, only the person's own managers (following the reporting line upwards), or their manager first and then an admin. |
| **Approvals** | One inbox: pending leave, overdue onboarding steps, expiring or expired documents, and documents to verify. |
| **Salary history** | Each person's pay is a history of changes (joining pay, increments, promotions, corrections), each from the 1st of a month. Payroll reads it, so the first payslip needs no typing. A raise recalculates unpaid payslips; paid months never change. Only admins see pay; employees see their own in **My space**. |
| **Payroll** | **Generate payroll** for a month in one click, from each person's salary. Deductions for unpaid leave and unexplained absences are shown per line, plus company-wide deductions set in Settings (e.g. Provident Fund 12% of basic up to a monthly maximum, or a fixed professional tax). Leavers get a pro-rated final month. Payslips print to PDF from the browser. |
| **Money** | Pick the company currency (₹, $, €, £ and more) and number format (1,25,000 or 125,000 or 125.000) once in Settings; every amount follows. |
| **Email notifications** | Optional, over any SMTP server: the HR inbox by email for admins and managers, and personal emails for employees (leave decided, task assigned, payslip ready). Nobody is emailed about their own action; anyone can switch emails off in their account menu. |
| **Offboard** | Checklist built from what the person holds: one "return asset" item per laptop or phone, plus exit interview, handover, archive and final settlement. Completing it makes them **Inactive** and frees their assets. |
| **Documents & assets** | Expiry tracking with 30-day warnings. Asset assign and return with full history (who, when, condition). |
| **Employee 360°** | One page per person: details, leave balances, attendance, payslips, assets, documents, reviews, tasks and their personal activity timeline. |
| **Dashboard** | "Needs your attention" links, today at a glance (who's off, joining and leaving), approvals waiting, task progress and a live activity feed. |
| **Activity log** | Every change ("Approved Priya Sharma's 3 days of Casual leave"), filterable by module, employee, date and words, with cursor-based paging. |
| **Live updates** | Approve something in one tab and the bell, toasts, dashboard and lists update in every other tab within a second. |
| **Analytics** | Headcount trend, joiners and leavers, people per department, contract mix, leave by type, attendance, payroll cost and tasks per team for 3, 6 or 12 months. Every chart has a table view. |
| **Reports** | Eight ready-made reports (directory, headcount, attendance, leave, payroll register, tasks, document expiry, assets) with filters kept in the URL, a totals row, **Download CSV** and print to PDF. |
| **Announcements** | Post news for everyone or one team, by category; pin important posts; search and filter. Posting raises a notification. |
| **CSV import and export** | Admins import up to 500 people from a spreadsheet: every row is checked first (missing fields, taken emails, unknown departments, future dates…) and nothing is saved until all rows are valid. **Download CSV** exports the people on screen, and the file can be imported back. |
| **Sign-in and roles** | Admin, Manager and Employee logins. Managers see everything but payroll and approve leave; employees get **My space**: their own leave, tasks, attendance, documents, salary, payslips and announcements, and they keep their phone, address and emergency contact up to date themselves. The activity log records who did what. |

Also included: Departments (counts calculated from real data, never typed), Tasks
(board with drag-and-drop or a list), Attendance (per-day sheet), Performance reviews,
a Calendar (holidays, leave, joining dates) and Settings (leave allowances, holidays, working days).

Help & Support has short guides for each workflow, an FAQ, and a live status check of the
API and the live-update connection.

The interface uses the [Inter](https://rsms.me/inter/) typeface, self-hosted under the SIL
Open Font License (`frontend/public/fonts/Inter-LICENSE.txt`).

## Architecture

```text
 Browser (React + Vite)                         Server (Express)                     MongoDB
 ─────────────────────                          ────────────────                     ───────
 pages/ ─► services/*.js ── REST (JSON) ──────► routes ─► controllers ─► services ─► models
   ▲                                                                       │
   │                                                                       ▼ publish("leave.approved")
   │                                                           events.js (Node EventEmitter)
   │                                                            │           │            │
   │                                                     ActivityLog   Notification   liveStream
   └──────── Server-Sent Events  (GET /api/stream) ◄────────────────────────────────────┘

 jobs.js: every hour (setInterval): leave → employee status, overdue onboarding steps, document expiry
```

**Key ideas**

- **Business rules live in `backend/src/services/`.** Controllers only translate HTTP.
  Pure rule files (`leaveRules.js`, `payrollRules.js`, `onboardingRules.js`, …) have no
  database access, so they are unit-tested directly.
- **Domain events.** A service announces what happened (`publish('leave.approved', …)`).
  Listeners turn that into an activity entry, a notification and a live push. The leave
  code doesn't know notifications exist.
- **Live updates with Server-Sent Events.** Built into browsers and Express, so there is no
  WebSocket library. Pages subscribe with `useLiveRefresh(['leave', 'employees'])`.
- **One source of truth for people.** Records keep the business key (`EMP004`) plus a copy of
  the name and department for fast lists. The server fills these copies in and updates them
  when an employee is renamed or moves department.
- **IDs from the server** (`EMP-`, `TSK-`, `DOC-`, …) using an atomic counter, so deleting
  a record never causes a duplicate ID.
- **Scheduled jobs with Node timers.** They run once at start-up, then hourly.
- **Sign-in with Node built-ins.** Passwords are hashed with `crypto.scrypt`; the session is
  an HMAC-signed, httpOnly cookie. One permissions table (`services/permissions.js`) drives
  the route guards, which live events each person receives, and what the UI shows.
- **No new dependencies.** Backend runtime: `express`, `mongoose`, `cors`, `dotenv`.
  Frontend: `react`, `react-router-dom`, `lucide-react`. Unit tests use Node's built-in
  `node --test`; the only test-only extras are `mongodb-memory-server` (API tests) and
  Playwright (the browser test).
- **All or nothing for multi-step actions.** Hiring, adding a salary, ticking an offboarding
  item, importing a CSV and approving leave each change several collections. On a MongoDB
  replica set (Atlas, or the API tests) they run in one transaction, and their live events,
  notifications and emails go out only after it commits. On a single local MongoDB server,
  which can't do transactions, they run without one and fall back to undoing the earlier
  steps by hand if a later one fails (`services/transactions.js`).
- **Frontend:** a small UI kit (`components/common/`: Button, Modal, DataTable, toasts,
  confirm dialog, EmployeePicker…) following [`docs/design-system.md`](docs/design-system.md).
  Pages are code-split with `React.lazy`.

## Run it locally

Requirements: **Node.js 20+** and **MongoDB** running on `127.0.0.1:27017`.

```bash
# 1. Backend
cd backend
npm install
cp .env.example .env   # then set AUTH_SECRET (the file says how to make one)
npm run dev            # http://localhost:5000/api/health

# 2. Frontend (second terminal)
cd frontend
npm install
npm run dev            # http://localhost:5173
```

The frontend calls `http://localhost:5000/api` by default. Set `VITE_API_URL` to point it
elsewhere (see `frontend/.env.example`).

**First run:** with no accounts yet, the app shows *Create the first admin account*. Only
one admin can be created this way; after that, admins add everyone else under
**Users & access** (key icon, top right).

Locked out? Reset or create an admin from the command line (the password is read from
the environment so it never lands in your shell history as an argument):

```bash
cd backend
EMS_ADMIN_PASSWORD='a-long-new-password' npm run create-admin -- --email you@example.com --name "Your Name"
```

**Email notifications (optional).** Add your SMTP server to `backend/.env` (see the
`SMTP_*`, `MAIL_FROM` and `APP_URL` lines in `backend/.env.example`), then check it:

```bash
cd backend
npm run email:test -- you@example.com
```

Without `SMTP_HOST` nothing is emailed. `SMTP_HOST=console` prints each email to the
server's terminal instead, handy for trying it out.

**Upgrading a database made before salary histories?** Payroll now takes pay only from
each person's salary history. Rebuild the histories from existing payslips once:

```bash
cd backend
npm run migrate:salaries             # shows what it would create; changes nothing
npm run migrate:salaries -- --apply  # creates it (running it again changes nothing)
```

### Roles

| | Admin | Manager | Employee |
|---|:-:|:-:|:-:|
| Dashboard, approvals, analytics, reports, activity log | ✓ | ✓ (no payroll figures) | |
| Employees, departments, recruitment, onboarding, offboarding, documents, assets | edit | view | |
| Approve or reject leave | ✓ | ✓ (not their own) | |
| Tasks, attendance, performance reviews | ✓ | edit, no deletes | own tasks: status only |
| Payroll and salaries | ✓ | | own processed payslips and salary history |
| Announcements | post | read | read (everyone + their team) |
| Settings, Users & access, deleting records | ✓ | | |
| **My space**: own leave (request, withdraw), balances, tasks, payslips, equipment | if linked to an employee record | same | ✓ |

The server enforces all of this; the UI only hides what a role can't use. An employee
login must be linked to an employee record. Switching a login off, changing its role or
setting a new password signs that person out everywhere at once.

Employees with history (leave, payslips, assets…) can't be deleted: **Archive** them
instead (Inactive, login switched off), or use **Start offboarding** for someone leaving.
Only a record added by mistake can be deleted.

**Deploying:** set `NODE_ENV=production` and a real `AUTH_SECRET`, serve over HTTPS, and
keep the frontend and API on one site (e.g. one domain, with `/api` proxied) so the
`SameSite=Lax` cookie works. Split across sites, set `COOKIE_SAMESITE=None`.

### Demo data (separate database)

A ready-made company with 16 people in 6 departments and three weeks of history (leave,
attendance, two payroll months, hires, an expiring passport, someone leaving). It goes into
its **own database, `ems_demo`**, and never touches `ems`. The script refuses any database
whose name doesn't contain "demo".

```bash
cd backend
npm run seed:demo      # (re)builds ems_demo through the real API; safe to run again
npm run demo           # demo backend on http://localhost:5055

cd frontend
npm run dev:demo       # frontend wired to the demo backend (.env.demo)
```

The seed creates three logins, all with the password `ems-demo-2026` (demo only):

| Email | Role |
|---|---|
| `neha.kapoor@acme-demo.in` | Admin (HR head) |
| `arjun.mehta@acme-demo.in` | Manager |
| `priya.sharma@acme-demo.in` | Employee |

Sign in as each in a separate browser (or a private window) to see what each role gets.

To try the import, sign in as the admin, open **Employees → Import CSV** and choose a file
from [`samples/`](samples/README.md): `employees-sample.csv` (50 valid people) or
`employees-with-errors.csv` (one deliberate mistake per row). Everyone in them is made up;
`npm run samples` in `backend` writes them again.

## Tests

```bash
cd backend  && npm test      # 169 unit tests: leave day counting, balances, the over-balance
                             # policy, approval rules, payroll maths, company deductions,
                             # money formats, salary history rules, onboarding/offboarding
                             # status, document expiry, IDs, activity paging, analytics,
                             # password hashing, session tokens, the permissions table,
                             # field allowlists, the CSV reader, import row checks, the
                             # sample files, email recipients and sending through a fake
                             # SMTP server, that every API route has a permission guard,
                             # approval chains, contact details and date filters
cd backend  && npm run test:api   # 13 API tests (about 2 minutes): the real app against a
                             # private MongoDB replica set it starts itself; sign-in,
                             # roles, CSRF, CSV import, salaries, leave policy, leave
                             # approval chains, self-service, money, email, analytics
                             # totals, date filters, and transactions (a failed hire
                             # leaves nothing behind)
cd frontend && npm run lint && npm run build
cd frontend && npm run e2e   # browser test of the 3-minute demo below (about 3 minutes)
```

`npm run test:api` downloads MongoDB (about 100 MB) the first time. `npm run e2e` needs
Chromium once (`npx playwright install chromium`) and MongoDB running on `127.0.0.1:27017`;
it builds its own database, `ems_demo_e2e`, from the demo seed and starts its own servers
on ports 5056 and 5174, so it never touches your data or a dev server you have open. On a
failure it keeps a screenshot and a trace (`npx playwright show-trace test-results/…/trace.zip`).

GitHub Actions (`.github/workflows/ci.yml`) runs all of it on every push to `main` and every
pull request, and uploads the Playwright report when the browser test fails.

Each phase was also checked in a headless browser: every route at desktop and phone
width (no JavaScript errors, no sideways scrolling), plus end-to-end scenarios such as
"apply → approve → attendance, calendar and balance update".

## 3-minute demo script

Use the demo data (`npm run seed:demo`). Open the app in **two browser windows** side by side.

1. **Dashboard (20 s).** "Needs your attention" summarises the work. *Today at a glance*
   shows who's off, who's joining and who's leaving. Point at the live activity feed.
2. **Hire (40 s).** Recruitment → drag a card to another stage. On **Riya Bose** (Selected)
   click **Hire** → pick a joining date → save. Open Onboarding: her checklist exists with
   due dates. In the second window the bell rings and the dashboard's "people onboarding"
   count changes by itself.
3. **Leave (40 s).** Approvals → **Ananya Rao's** Annual leave shows "After approval: 15 left" →
   **Approve**. Then show the effects: her 360° profile balance, the days filled in
   Attendance, and the leave on the Calendar. One click, four modules updated.
4. **Payroll (30 s).** Payroll → October: Fatima's line shows "2 unpaid leave" and Arjun's
   "1 absent", deducted automatically. Open a row (**View**) → **Print payslip** for a PDF.
   Then open **Rahul Verma's** profile → *Salary*: his history, and an agreed raise that
   starts next month (marked Upcoming).
5. **Offboard (30 s).** Offboarding → **Aditya Kulkarni**: a "Return … laptop" item was added
   because he holds one. Tick the items ("Final settlement" creates his pro-rated last
   payslip). On the last tick he becomes Inactive and the laptop is Available again
   (check Assets → history).
6. **Audit (20 s).** Activity log → filter *Employee: Aditya Kulkarni* → his whole story,
   newest first. "Every change is traceable, and nothing here needed a page refresh."

Talking points if asked: why events instead of direct calls, why SSE instead of WebSockets,
how copies of names are kept consistent, and why business rules are pure functions with tests.

## Project structure

```text
backend/
  src/
    app.js               Express app: middleware, listeners, routes
    server.js            starts it: database, port, scheduled jobs, shutdown
    models/              Mongoose schemas (Employee, Leave, Payroll, Offboarding, ActivityLog, …)
    controllers/         HTTP in/out
    services/            business rules, events, listeners, live stream, scheduled jobs
    middleware/          sign-in, permission guards, CSRF check, central error handler
  scripts/               repair-data (one-off), seed-demo, demo-server, create-admin,
                         generate-samples, migrate-salaries, send-test-email
  test/                  node --test unit tests
  test/api/              API tests (real app + mongodb-memory-server)
frontend/
  e2e/                   Playwright browser test of the demo
  src/
    pages/               one file per screen (lazy-loaded)
    components/          common UI kit + feature components (tasks, activity, payroll, …)
    services/            API calls (apiClient.js holds the base URL)
    utils/               formatting and small pure helpers
    styles/              design tokens, layout, kit and feature CSS
docs/
  design-system.md       colours, type, spacing and components
samples/                 made-up employee CSV files for trying the import
```

## Known limitations

- Sign-in is email and password only: no single sign-on, two-factor or "forgot password"
  email (an admin sets a new password instead). The failed-login limit is kept in memory.
- "Today" is the server's local calendar day. If the server runs in another time zone than
  its users (most cloud hosts use UTC), start it with e.g. `TZ=Asia/Kolkata`.
- Live updates and the failed-login limit assume a single server process (both are in memory).
- Pay: company deductions are simple rules (a percentage of earned basic or gross, with an
  optional monthly maximum, or a fixed amount). Income-tax slabs and employer contributions
  aren't calculated: put each person's tax in their regular deductions. Back pay for a raise
  that should have started in an already-paid month (arrears), bonuses and one-off payments
  aren't supported yet. Changing the currency doesn't convert any amount.
- Leave: unused days don't carry over to the next year, allowances aren't reduced for people
  who join mid-year, and everyone of a type has the same allowance.
- Big companies: Attendance loads one day, the Calendar one month and Leave one year at a
  time, and Analytics counts attendance and payroll in the database. Other lists (Employees,
  Tasks, Documents, Assets, Onboarding) still load in one go, up to 5,000 records; the API
  pages them (`?page=&limit=`), but those screens don't use it yet.
- Email: waiting emails are kept in memory, so a restart drops any not yet sent (a failed
  one is retried once after a minute).
