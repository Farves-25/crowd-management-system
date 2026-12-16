# Crowd Management System

Dashboard for monitoring venue crowds: live occupancy, footfall, dwell time, demographics, visitor
entries and real-time alerts.

Built with Angular 22 (signals, signal forms), Tailwind CSS, Angular Material (site select, date
picker), Chart.js and socket.io-client. The UI follows the provided Figma design.

## Getting started

```bash
npm install
npm start            # http://localhost:4200
npm run build        # dist/crowd-management/browser
```

Test accounts: `test@test.com` / `1234567890`, `dummy@example.com` / `1234567890`.

The backend URL is in `src/app/core/config.ts`.

## Structure

```
src/app/
  core/       auth, API client, socket, selected site/date, timezone helpers
  features/   login, shell (sidebar, top bar, alerts), dashboard, entries
  shared/     chart wrapper, icons, page header, language toggle
```

## Notes

- **Timezones**: days are always the site's own day, not the browser's. The API gets UTC ms.
- **Comparisons**: today is compared with the same hours yesterday, a past day with the full day before.
- **Live Occupancy**: comes from the `live_occupancy` socket event. Until the first event
  arrives it shows the latest hourly average. Past days show the peak instead.
- **Loading**: the analytics API can be slow, so each card loads on its own and past days are cached.
- **Auth**: the JWT is kept in `sessionStorage`. A 401 or an expired token signs the user out.
- **En / ع** switches the layout to right-to-left; the text stays in English.

## Deployment

Static build with SPA redirects for Netlify (`public/_redirects`) and Vercel (`vercel.json`).
