# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

오늘 한바퀴 (walking route planner, not tied to any region): a client-only React 19 + Vite app (plain JavaScript, no TypeScript, no backend). Users add places by Kakao keyword search or map click; the app orders them by walking time and links each segment to Kakao Map directions. UI text and user-facing errors are in Korean.

## Commands

```bash
npm run dev       # dev server at http://localhost:5173/rootmate/
npm run lint
npm run build
npm run preview
npm run deploy    # builds, then publishes dist/ to GitHub Pages (gh-pages)
```

There is no test framework or test script; verify changes with lint, build and the running app.

The app needs `.env` with `VITE_KAKAO_MAP_APP_KEY` (a Kakao JavaScript key). The current origin must also be registered as a Web platform in the Kakao Developers console with Kakao Map enabled, or the SDK fails to load. Keep `.env` out of git.

`base: '/rootmate/'` in `vite.config.js` matches the GitHub Pages path (`homepage` in `package.json`). Deployment is run locally, so the key comes from the local `.env`.

## Architecture

`App.jsx` owns the only source of truth for user input, the `places` array, and connects two independent hooks to presentational components:

- `useWalkingRouteOptimization({ currentLocation, places })` produces the ordered route, path and totals.
- `useKakaoMap(...)` owns the imperative Kakao SDK objects (map, markers, overlays, polyline) and draws whatever the route hook returns. It also provides keyword search. The SDK is injected at runtime by `utils/kakaoMap.js`, not bundled.

**Route pipeline** (hook → `utils/walkingRoute.js`): an OSRM `table` request gives a duration matrix, the order is computed client-side (nearest neighbor + 2-opt), then a single `route` request with all waypoints gives per-leg values and the path. With a current location it is the start; without one, the first added place is fixed as the start, so there is one leg fewer than places.

`App.jsx` passes the route hook only unvisited places, and as `currentLocation` the `routeOrigin`: the more recent of the user-chosen `start` (`locatedAt`) and the last visited place (`visitedAt`). Geolocation is used as the start only when the user picks it (`start.source === 'current'`, coordinates not persisted). If `start` is one of the unvisited places (same `id`), `routeOrigin` is `null` and that place is moved to the front instead. With no `start`, the first added place is the start. Share links do not include the start.

`utils/course.js` persists `places` and `start` to `localStorage` and encodes/decodes share links (`#course=<base64url>`, names and coordinates only). Both are untrusted input and are validated there. A shared course never overwrites a non-empty list without the user confirming in the banner.

Invariants to preserve:

- A computed result is stored together with the `places` and `currentLocation` it came from and is used only while both are identical references. Otherwise the hook derives a fallback (all places, unordered, `null` distances shown as `-`), so stale routes never reach the UI. Update `places` immutably.
- The routing server is the public FOSSGIS foot server, limited to about 1 request per second and requiring OpenStreetMap attribution (shown in `RoutePanel`). Keep requests going through the throttled, abortable `fetchJson`. Do not switch to `router.project-osrm.org`: it returns driving results even for the `foot` profile.
- Only `RouteError` messages are shown to users; other errors are replaced by a generic Korean message.
- The map is created asynchronously, so effects that draw on it must depend on `mapReady`.

`utils/route.js` also contains straight-line distance optimization (`optimizePlaces` and related) that the current pipeline does not use; it does use `getMatrixDuration` and `getSegmentGuideUrl` from that file. The README statement that ordering is based on straight-line distance is outdated.
