# Crowd Management System

A responsive single-page dashboard for monitoring venue crowds: live occupancy, footfall, dwell time,
demographics and visitor entry/exit records, with real-time alerts over Socket.IO.

Built with **Angular 22** (standalone components, signals, zoneless change detection), **Tailwind CSS v4**, **Angular Material** (site select, date picker), **Chart.js** and
**socket.io-client**. The UI follows the provided Figma prototype (Login, Overview, Crowd Entries, Alerts).

## Features

| Screen | What it does |
| --- | --- |
| **Login** | Email + password (masked, with show/hide toggle), outlined floating-label fields, client-side validation, inline server errors, redirect to the dashboard on success. |
| **Overview** | Live Occupancy, Today's Footfall and Avg Dwell Time cards with trend vs the same time yesterday; hourly Overall Occupancy chart with a red **LIVE** marker at the current time; gender split doughnut; male vs female timeline. |
| **Crowd Entries** | Paginated visitor table: name, sex, entry, exit and dwell time (`--` while the visitor is still inside). Prev/next, page numbers, and the `...` button opens a jump-to-page input. |
| **Real-time** | Socket.IO `live_occupancy` events drive the Live Occupancy card. `alert` events (entry/exit, zone, severity) light the bell's red dot and appear in the Alerts drawer, newest first, for the selected site. |

Also:

- **Site selector**: every site from `/api/sites`; the choice is remembered.
- **Date selector**: defaults to *today* and lets you browse any earlier day. Days are always computed in
  the **site's own timezone**, not the browser's.
- **Progressive loading**: each card renders as soon as its own request returns, and comparisons load in
  a second wave. Analytics for past windows are cached in memory, so revisiting a site or day is instant.
- **Auto refresh**: today's data refreshes every 5 minutes while the tab is visible. There is also a
  manual Refresh button.
- Loading skeletons, empty states, per-section error banners with Retry, and a notice when the backend is slow.
- **En / ع** toggle (as in the design) switches the layout to right-to-left (RTL). Text stays in English; the choice is remembered.
- Collapsible sidebar on desktop and a slide-in drawer below 1080 px. Responsive down to phone width.

## Security

- All app routes are protected by an auth guard. Signed-in users are kept away from `/login`.
- The JWT is stored in `sessionStorage` (scoped to the tab) and is **never logged**.
- An HTTP interceptor attaches `Authorization: Bearer ...` only to backend requests.
- The session ends automatically at the token's `exp` time. Any `401` also signs the user out and
  returns them to the login page with a notice. Signing out clears the API cache, alerts and socket.

## Getting started

```bash
npm install
npm start            # http://localhost:4200
npm run build        # production build -> dist/crowd-management/browser
```

Staging test accounts: `test@test.com` / `1234567890`, `dummy@example.com` / `1234567890`.

The backend URL is set in `src/app/core/config.ts`.

## Project structure

```
src/app/
  core/
    config.ts            API base URL and constants
    models.ts            API + socket types
    auth.service.ts      login, session, expiry
    auth.interceptor.ts  bearer token, 401 handling
    auth.guard.ts        authGuard / guestGuard
    api.service.ts       typed REST client + cache for settled windows
    socket.service.ts    Socket.IO client, alert / live_occupancy normalisation
    context.service.ts   sites, selected site, selected day (site timezone)
    time.ts              timezone-correct day windows and formatting
  features/
    login/               login screen
    shell/               sidebar, top bar, alerts panel, toasts
    dashboard/           KPIs and charts
    entries/             paginated entries table
  shared/
    chart.ts             Chart.js wrapper component
    icon.ts              inline SVG icons
```

## API usage

| Endpoint | Used for |
| --- | --- |
| `POST /api/auth/login` | Sign in, returns a JWT |
| `GET /api/sites` | Site selector (name, timezone, zones) |
| `POST /api/analytics/footfall` | Footfall for the day and for the comparison window |
| `POST /api/analytics/dwell` | Avg dwell time for the day and for the comparison window |
| `POST /api/analytics/occupancy` | Hourly occupancy for the day and the previous day |
| `POST /api/analytics/demographics` | Hourly male/female, plus the gender split |
| `POST /api/analytics/entry-exit` | Crowd Entries table (`pageNumber`, `pageSize`) |
| Socket.IO `alert`, `live_occupancy` | Alerts panel, toasts, Live Occupancy card |

All analytics requests send `fromUtc`/`toUtc` as UTC epoch milliseconds.

## Notes and assumptions

- **Comparisons**: for today, metrics are compared against the *same elapsed window* yesterday
  (for example 00:00-14:30 today vs 00:00-14:30 yesterday), so the numbers compare like with like.
  For past days, the full day is compared with the full previous day.
- **Live Occupancy**: uses the latest `live_occupancy` socket value for the site, summing per-zone counts
  when events are per zone. Until the first event arrives, it falls back to the latest hourly average from
  the occupancy API. For a past day the card shows the **peak** hourly occupancy instead.
- **Socket payloads** are described only in prose, so the client accepts common field names
  (`action`/`type`, `zoneName`/`zone`, `occupancy`/`count`, ...) and both object and JSON-string payloads.
- **Staging data**: the staging simulator is not running at the moment, so *today* shows zeros. Recorded
  history covers **14 - 30 Oct 2026**. Pick one of those dates to see the dashboard with real data.
- The staging analytics endpoints take a few seconds per request, which is why the dashboard loads
  progressively and caches past windows.

## Deployment

The build output (`dist/crowd-management/browser`) is a static site. SPA fallbacks are already included:

- **Netlify**: `public/_redirects` (build command `npm run build`, publish directory `dist/crowd-management/browser`)
- **Vercel**: `vercel.json` (framework preset *Angular*, or the output directory above)
