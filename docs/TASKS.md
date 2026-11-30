# Task checklist

Tracks progress against the phases in the [master plan](website_mobile_testing_platform_master_plan.md).

## Phase 0: Definition and technical validation

- [x] Repository scaffolded and documented (README, env example, architecture notes, this checklist)
- [ ] Confirm target users, scope, and pricing assumptions
- [ ] Confirm device matrix and OS versions (see Decisions)
- [ ] Choose worker infrastructure (self-hosted emulators vs device cloud)
- [ ] Define security boundaries for untrusted URLs and APKs
- [ ] Write API contracts and acceptance criteria for Phase 2

## Phase 1: Frontend prototype

- [x] Landing page and pricing page
- [x] App shell with navigation, profile menu basics, and plan badge
- [x] Dashboard with recent jobs, quick actions, and usage meter
- [x] Website testing workspace: URL validation, device selector, simulated viewport
- [x] APK upload checks: extension and size, no upload
- [x] Optimization studio with sample scores, labelled as lab sample data
- [x] Reports table and profile/billing placeholders
- [x] Pro avatar ring derived from status, with reduced-motion fallback
- [x] Mock data labelled on every screen that uses it
- [ ] Sign-in, sign-up, password recovery, and account verification pages (needs Phase 2 auth)
- [ ] Accessibility review pass with a screen reader and keyboard only
- [ ] Responsive review at 375 px width on real screens
- [x] Run `npm run lint`, `npx tsc --noEmit`, and `npm run build` (all pass)
- [ ] Unit tests for `entitlements.ts` and the URL validation helper

## Phase 2: Website testing MVP (in progress)

- [x] Authentication: sign-up, email verification, sign-in with lockout, sessions, password reset,
  sign-out, and server-side route protection. Development storage is in memory only; see
  [AUTH_AND_SUBSCRIPTION.md](AUTH_AND_SUBSCRIPTION.md) and `src/lib/auth/`.
- [ ] Persistent database and production mail provider (blocked on plan decision 8 and a mail provider choice)
- [ ] Google sign-in and two-factor authentication (optional in the spec)
- [x] Website testing runs: URL checks that refuse private and local targets (also on every redirect and
  sub-request), headless Chromium runs with viewport and touch emulation, screenshots, console errors,
  failed and HTTP-error requests, and per-user run history. Source in `src/lib/testing/`.
- [x] Capture a bug: from a live session, freezes a full-resolution screenshot plus the page's console errors, uncaught
  errors, failed requests, and HTTP errors (newest 50 of each). The tester adds a title and notes and downloads a
  Markdown report and the PNG. Nothing is stored on the server. Source: `captureBug` in
  `src/lib/testing/browser-sessions.ts`, `src/lib/testing/bug-report.ts`, `POST /api/browser-sessions/:id/bug`.
- [x] Rotate device and Throttle network (Pro only): the session menu's "Rotate to landscape" turns a phone or tablet on its side
  (the live browser is resized and its screencast restarted at the new size, and the drawn device is redrawn wide; laptops and
  desktops cannot rotate, and the photo frames are portrait so a rotated device is drawn instead). "Throttle network" holds the
  page to No throttling, Fast 4G, Fast 3G, Slow 3G or Offline through Chromium's network emulation, so it cannot be used on the
  Mac Safari versions (WebKit). Both can be chosen before a test starts (the browser opens that way, so the first load is
  throttled) or changed live. A Free account sees a "Pro" badge and the upgrade prompt, and the plan is checked on the server
  for every start and every change. Source: `src/lib/testing/network.ts`, `updateBrowserSession` in
  `src/lib/testing/browser-sessions.ts`, `POST /api/browser-sessions/:id/settings`, `src/components/device-lab/device-detail.tsx`.
- [x] DevTools Elements tab (Pro only): the first tab of the DevTools panel shows the live page's DOM as a tree (up to 1,500
  nodes and 40 levels deep; larger pages are cut off and the tab says so), with the opening and closing tags coloured as in
  Chrome, `<html>` and `<body>` open by default, a filter box (tag, attribute or text), arrow-key navigation, and a breadcrumb.
  Selecting an element shows its box model, attributes, computed styles and markup (with a copy button), and outlines it over
  the live picture on the device. "Select an element" (the arrow-in-square button) turns the next click on the device into a
  pick instead of a click on the page. The tree refreshes every 4 seconds while the tab is showing, and an unchanged page
  costs a few bytes (a fingerprint is compared on the server). Read-only: it cannot edit the DOM or styles, and it does not
  show iframe or shadow DOM contents. The plan is checked on the server for every read. Source: `src/lib/testing/elements.ts`,
  `getElements` and `getElementDetails` in `src/lib/testing/browser-sessions.ts`, `GET /api/browser-sessions/:id/elements`,
  `src/components/device-lab/devtools-elements.tsx`.
- [x] DevTools (Pro only): the session menu's DevTools item opens a Chrome-style panel for the live page: a Console tab
  (level menu, filter, source `file:line`, collapsible stack traces) and a Network tab (type filters, Name/Status/Type/
  Size/Time/Waterfall columns, a Headers pane with the General section, and a requests/transferred/finish status bar).
  It follows the OS light or dark setting, can be resized by dragging its top edge, and shows the newest 200 console
  messages and requests. Not in it: Sources, other tabs, request and response headers or bodies, the
  initiator column, and a console prompt. A Free account sees a "Pro" badge and the
  upgrade prompt instead. The plan is checked on the server for every read, so the panel cannot be switched on from the
  browser alone. Source: `src/lib/testing/devtools.ts`, `GET /api/browser-sessions/:id/devtools`,
  `src/components/device-lab/devtools-panel.tsx`.
- [x] AI phase 1 ([AI_FEATURES.md](AI_FEATURES.md)): foundation in `src/lib/ai/` (provider, redaction, monthly credits, cache),
  "Draft with AI" in the bug capture panel (`POST /api/ai/bug-draft`) and "Explain" on failing DevTools rows
  (`POST /api/ai/explain`). Needs `ANTHROPIC_API_KEY`. Not yet done: the AI allowance in the dashboard and profile usage
  meters, and the pricing-page copy.
- [x] Save captured bugs to the account: "Save to account" in the bug capture panel posts to `POST /api/bugs`, and the Bugs page (`/bugs`) lists, opens, resolves, edits and deletes them, with the Markdown report and screenshot downloads. Up to 30 per user, held in memory like the other stores. Source: `src/lib/bugs/store.ts`, `src/app/api/bugs/`, `src/components/bugs/`.
- [ ] Send saved bugs to an issue tracker
- [x] Saved sites: the address-bar star and the dashboard panel keep up to 50 addresses (`src/lib/sites/`, `/api/sites`), and `/test?url=…&device=…` and `/optimize?url=…` prefill the form (they never start a run).
- [x] Search and jump-to box (Ctrl+K), dashboard score trends per audited page, and test-again shortcuts on the Reports page.
- [ ] Run history persisted in the database and shown on the reports page (reports still use mock data)
- [ ] Projects
- [ ] Browser worker with isolation, timeouts, and cleanup
- [ ] Screenshots and console/network evidence
- [ ] Job queue, status updates, cancellation, report history

## Phases 3 to 6

See the master plan, section 13. Not started.

## Decisions to finalize (plan section 16)

These are still open. The prototype uses placeholders where noted.

1. Product name. Prototype uses "Emulix" (folder name). The plan lists "Emulab" as a placeholder. Check trademark and domain.
2. Free device count. Prototype uses 3 (`DEVICE_PROFILES` with `minPlan: "free"`).
3. Limits (audits, APK uploads, APK size, storage, concurrency). Prototype uses placeholders in `PLAN_LIMITS`.
4. Pro pricing, billing provider, trial policy, cancellation. Not set; no prices shown.
5. Initial browser/OS/device matrix. Android profiles are placeholders with no validated OS version.
6. Self-hosted Android emulators vs device-cloud provider.
7. Native iOS testing at MVP (plan default: defer).
8. Backend language, database, queue, storage, hosting.
9. Report retention and sharing rules.
10. Team workspaces at launch (plan default: defer).

## Known gaps in this working copy

- `npm install` reports 5 high-severity audit findings. Not yet reviewed (`npm audit`).
- A `.git` directory was copied in from the scaffold tool. The project folder was not a git repo
  before, so remove it if you do not want version control here.
