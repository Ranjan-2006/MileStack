# MileStack.dev

**Milestone-based escrow for freelance work.** A client funds each milestone up front. A freelancer delivers real work — a merged pull request or a manual handoff. The funds move only when the client approves, or when the review window runs out.

Built with Next.js 16, Supabase and Razorpay for HackOdisha 6.0.

---

## Table of contents

1. [Base idea](#1-base-idea)
2. [Problem statement](#2-problem-statement)
3. [Solution](#3-solution)
4. [Features](#4-features)
5. [Workflow](#5-workflow)
6. [System architecture](#6-system-architecture)
7. [Tech stack](#7-tech-stack)
8. [Project structure](#8-project-structure)
9. [Getting started](#9-getting-started)
10. [Limitations](#10-limitations)
11. [Problems faced](#11-problems-faced)
12. [Future scope](#12-future-scope)
13. [Credits](#13-credits)

---

## Screenshots

The landing page states the offer and the three steps in one screen.

<img src="docs/screenshots/landing-page.png" alt="MileStack landing page: ship work with clarity, get paid by milestone" width="100%" />

---

## 1. Base idea

Freelance work is usually paid in two bad ways. Either the client pays everything first and hopes for the work, or the freelancer works first and hopes for the money. MileStack splits the job into milestones and holds the money for each milestone in escrow.

The unit of trust is one milestone, not the whole project. A client can see exactly what was promised, what was delivered, and what is still owed.

## 2. Problem statement

- **Clients** fear paying for work that never arrives, or arrives in a shape they cannot use.
- **Freelancers** fear delivering work and then chasing payment, sometimes for weeks.
- **Both sides** argue over scope that was never written down, and over "is this done?".
- **Small jobs** cannot carry legal contracts or hourly tracking. They need a light agreement with a clear end state.
- **Existing escrow tools** are tied to marketplaces, not to a direct client–freelancer relationship.

## 3. Solution

MileStack gives the client and the freelancer one shared contract page with a milestone plan:

1. The client writes the scope and splits the budget into milestones.
2. Each milestone names how the work is checked: a GitHub pull request, or manual review.
3. The client funds a milestone through Razorpay. The money is marked as held in escrow.
4. The freelancer delivers and submits the milestone. A merged pull request can move it forward on its own.
5. The client approves and the funds are released to the freelancer, or asks for changes.
6. If the client stays silent, a countdown ends the review and releases the funds.
7. If either side disagrees, a dispute freezes the milestone and an operator decides.

A database guard rejects anything that skips a step, so a status can never jump from "not funded" to "released".

## 4. Features

### For clients
- A three-step contract builder: project scope, milestones, review.
- A shareable contract link. The client needs no account to fund a milestone.
- Payment through Razorpay Checkout, in test mode.
- A dashboard with project cards, milestone status, review countdowns, and escrow totals.
- Approve, request changes, or open a dispute on any milestone.
- A banner that lists every milestone waiting for review.

### For freelancers
- A dashboard with active projects, held funds, released payouts, and open disputes.
- Submit a milestone with a pull request or a manual handoff.
- Optional GitHub App connection, so pull requests can verify the work.
- Downloadable evidence links on every submission.

### Verification
- **GitHub pull request:** the milestone names an owner, a repository and a PR number. When the PR merges, a signed webhook moves the milestone to review and starts the countdown.
- **Manual review:** the freelancer submits the work, and the client decides.
- Input parsing accepts a full PR URL, `owner/repo#12`, or the parts typed one by one.

### Payments
- Razorpay order creation, Checkout payment, and signature verification.
- A signed webhook is the authority for a captured payment.
- Idempotent funding: a webhook retry cannot fund a milestone twice.
- A second captured payment for an already funded milestone is refunded to the payer, or flagged for an operator.
- Test mode only. The code refuses to release real money.

### Disputes
- Either side can open a dispute with a reason and evidence.
- The milestone and the project freeze. Deadlines stop moving.
- An admin page shows the full case: milestone terms, evidence, escrow rows, and the pull request changed-files view.
- The operator resolves in favour of the freelancer (release) or the client (refund).
- A failed resolution leaves the dispute open, so the operator can retry.

### Platform
- Supabase Auth with roles: `freelancer` and `client`.
- Row level security on every table, plus a separate service-role client for trusted writes.
- An admin allowlist in one environment variable, re-checked on every admin page and action.
- A cron route that releases overdue milestones and records the payout.
- Neutral, responsive design in a warm brand palette, dark green type on a cream field.

## 5. Workflow

### Client side
```
Sign up / log in
      │
      ▼
Create a project  ──►  Add milestones  ──►  Review the plan
                                                │
                                                ▼
                                    Share the contract link
                                                │
                                                ▼
                                    Fund each milestone (Razorpay)
```

### Milestone lifecycle

```
pending_deposit
      │  payment captured (verify route or signed webhook)
      ▼
funded_in_escrow
      │  PR merged (webhook) or freelancer submits (manual)
      ▼
ready_for_review  ─── 7-day countdown starts
      │   │
      │   └─ dispute raised ──► disputed ──► released
      │                                   └─► refunded
      ▼
released   (client approves, or the cron job releases at deadline)
```

| Status | Meaning |
| --- | --- |
| `pending_deposit` | Milestone agreed, no money yet. |
| `funded_in_escrow` | Payment captured, funds held. |
| `ready_for_review` | Work submitted, client has 7 days to respond. |
| `released` | Funds released to the freelancer. |
| `disputed` | Frozen for operator review. |
| `refunded` | Funds returned to the client. |

### Dispute path
```
Open dispute  ──►  Milestone and project frozen  ──►  Admin reviews evidence
                                                            │
                                          ┌─────────────────┴─────────────────┐
                                          ▼                                   ▼
                                  Release to freelancer               Refund to client
                                          └─────────────────┬─────────────────┘
                                                            ▼
                                              Project unfreezes: active or completed
```

## 6. System architecture

```
Browser (Next.js App Router, React 19)
   │
   ├── Server Components  ────► Supabase (Postgres + Auth), RLS on every table
   │
   ├── Server Actions     ────► validation → write → revalidatePath
   │      auth · projects · milestones · disputes
   │
   └── Route Handlers
          /api/razorpay/order        create a payment order
          /api/razorpay/verify       confirm a checkout payment
          /api/razorpay/webhook      signed capture event (authority)
          /api/webhooks/github       signed PR merge event
          /api/github/connect        start the GitHub App install
          /api/github/callback       store the installation
          /api/github/repositories   list repos for the picker
          /api/cron/auto-release     release overdue milestones

Shared server library
   lib/escrow.ts      fund a milestone (idempotent), handle duplicates
   lib/payouts.ts     release, refund, duplicate refund, dispute outcome
   lib/github.ts      App JWT, PR metadata, diff parsing, webhook signature
   lib/razorpay.ts    REST calls, order and refund helpers, signatures
   lib/verification.ts  parse and validate PR and file targets
   lib/admin.ts       operator allowlist gate
   lib/supabase/*     browser, server, and service-role clients
```

**Trust boundaries.** The browser never holds a secret. Two clients exist on the server: the cookie-bound client, which runs under RLS, and the service-role client, used only for writes that no user session can govern — funding through a public contract link, webhook transitions, payouts and cron.

**Database guards.** Migration `00003` adds triggers that reject direct status changes. Only these moves are allowed: `funded_in_escrow → ready_for_review` (manual or webhook), and any move that the shared payout and refund functions make. Milestone terms lock once money is in escrow.

**Idempotency.** Funding runs in one Postgres function, keyed by `razorpay_order_id`. Payouts and refunds record a lease row before the external call. A retried webhook, a double click, or an overlapping cron run cannot pay twice.

## 7. Tech stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16.4, App Router, React 19, TypeScript 5.9 |
| Styling | Tailwind CSS 3.4, `tailwindcss-animate`, custom brand tokens |
| UI parts | Radix UI primitives, `class-variance-authority`, `clsx`, `tailwind-merge`, Lucide icons |
| Auth | Supabase Auth, `@supabase/ssr` cookie sessions |
| Database | Supabase Postgres, row level security, PL/pgSQL functions and triggers |
| Payments | Razorpay Checkout and REST API, signed webhooks |
| Code checks | GitHub App (installation tokens), signed PR webhooks, GitHub REST diff reads |
| Jobs | A protected cron route (`CRON_SECRET`) |
| Tooling | npm, TypeScript `tsc --noEmit`, Supabase CLI |
| Deploy option | OpenNext for Cloudflare, Wrangler |

## 8. Project structure

```
app/
  page.tsx                  landing page
  dashboard/                client and freelancer dashboards, settings
  projects/new/             contract generator (three-step wizard)
  projects/[id]/            alias that redirects to the contract page
  contract/[projectId]/     public, shareable contract page
  admin/                    operator case list and dispute detail
  auth/                     login, signup, callback
  actions/                  server actions: auth, projects, milestones, disputes
  api/                      payment, webhook, GitHub and cron routes
components/
  site/                     navbar, footer
  dashboard/                project cards, milestone actions, forms, metrics
  projects/                 contract generator, repository picker, steps
  contract/                 contract view, fund button, copy link
  admin/                    dispute actions, diff viewer
  ui/                       small design-system parts
lib/
  escrow.ts payouts.ts github.ts razorpay.ts verification.ts admin.ts metrics.ts
  supabase/                 client, server, admin, env helpers
  utils.ts types.ts
supabase/migrations/        12 ordered SQL migrations
middleware.ts               session refresh and route protection
```

## 9. Getting started

### Requirements
- Node.js 20 or newer
- A Supabase project
- Razorpay test keys (optional, for the payment flow)
- A GitHub App (optional, for pull request verification)

### Install and run

```bash
npm install
# create .env.local and fill in the values listed below
npm run dev                  # http://127.0.0.1:3000
```

### Database

Run the migrations in order with the Supabase CLI, or paste them into the SQL editor:

```bash
supabase link --project-ref <your-project-ref>
supabase db push
```

### Environment variables

| Variable | Needed for |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | All Supabase access |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser and cookie sessions |
| `SUPABASE_SERVICE_ROLE_KEY` | Funding, payouts, webhooks, cron |
| `RAZORPAY_KEY_ID` | Order creation (must start with `rzp_test_` for simulated payouts) |
| `RAZORPAY_KEY_SECRET` | Order signature checks |
| `RAZORPAY_WEBHOOK_SECRET` | Payment webhook signature |
| `GITHUB_WEBHOOK_SECRET` | PR webhook signature, and the install state |
| `GITHUB_APP_ID` | GitHub App JWT |
| `GITHUB_APP_PRIVATE_KEY` | GitHub App JWT (use `\n` for newlines) |
| `GITHUB_APP_SLUG` | The install start route |
| `GITHUB_INSTALL_STATE_SECRET` | Signed install state (falls back to the webhook secret) |
| `GITHUB_TOKEN` | Optional read token for private repository diffs |
| `ADMIN_EMAILS` | Comma-separated operator emails for `/admin` |
| `CRON_SECRET` | The auto-release route |
| `PAYOUT_MODE` | Set to `simulated` to record payouts without moving money |

Pages show setup notices when a service is missing. You can browse the landing page and sign in without Razorpay or GitHub.

### Scripts

```bash
npm run dev        # start the dev server
npm run build      # production build
npm run start      # serve the production build
npm run typecheck  # tsc --noEmit
```

## 10. Limitations

- **Test payments only.** Razorpay test keys are required. A live key is refused for simulated payouts, and releases do not call a payout API.
- **No real money movement on release.** With `PAYOUT_MODE=simulated`, a release writes a ledger row. A real Route transfer needs more setup and KYC.
- **Design-file verification is not built.** The design-file check was removed from the interface. The database type is still there, so old rows stay readable.
- **No notifications.** No email or chat. Both sides check the dashboard.
- **Admin access is an email allowlist.** There is no admin role, no operator console for user management, and no audit log beyond the tables.
- **One currency.** Amounts are in Indian rupees.
- **No automated tests.** The typecheck and a manual pass over the flows are the current checks.
- **Single review window.** Seven days for every verified milestone.
- **A dispute needs a human.** The operator decides. There is no arbitration rule set.

## 11. Problems faced

- **Duplicate payments.** A client could pay a milestone twice after a retry. The fix is one atomic database function plus a duplicate-payment table, an automatic refund, and an operator flag when the refund fails.
- **Retried webhooks.** Gateways resend events. Every funding, release and refund path is idempotent by order id or lease row, not by hope.
- **Funding from a public link.** The payer may be anonymous, so RLS cannot allow the write. Funding runs only through the service-role client and a function that re-checks the milestone state.
- **Writes that skip the flow.** A direct `update` could move a milestone to `released`. Database triggers now reject any move the escrow flow did not make.
- **Disputes are two steps.** Money moves first, the dispute row flips second. If the first step fails, the case stays open and the operator retries, so a resolved case never hides a failed refund.
- **GitHub App tokens.** Installation tokens expire and repository access must match the milestone. The App install flow stores the installation id, and reads fall back to a plain token or unauthenticated access.
- **Diff rendering without a library.** The admin needs a real before-and-after view. The unified diff from the REST API is parsed into hunks on the server.
- **Session cookies in middleware.** Server Actions lost the session after a refresh. The middleware now revalidates the user on every request and forwards the refreshed cookies.
- **Scope creep in the design.** A design-file check was drafted before the API side existed. It was removed from the interface so no screen promises a check that cannot run.

## 12. Future scope

- **Real payouts.** Razorpay Route or another payout API, with KYC and a settlement report.
- **Design-file verification.** A full review flow for design work: file key, version check and an operator preview.
- **Email and in-app alerts.** "Milestone funded", "work submitted", "countdown ends in 24 hours".
- **Partial releases.** Release a share of a milestone when only part of the work is accepted.
- **Milestone templates.** Reusable milestone plans for common jobs.
- **Operator console.** Case queue, metrics, refund tools and a full audit trail.
- **Automated tests.** Unit tests for the guards, and end-to-end tests for funding, release and disputes.
- **More currencies and regions.** Local payment methods and tax invoices.
- **Signed dispute evidence.** Hash each evidence file and store the hash for later checks.

## 13. Credits

Built for **HackOdisha 6.0**.

- Interface and product: the MileStack team.
- Payments: [Razorpay](https://razorpay.com)
- Database, auth and storage: [Supabase](https://supabase.com)
- Code verification: [GitHub](https://github.com)
- Framework: [Next.js](https://nextjs.org), [Tailwind CSS](https://tailwindcss.com)
