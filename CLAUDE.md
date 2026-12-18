# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

오늘 한바퀴 (walking route planner, not tied to any region): a React 19 + Vite app (plain JavaScript, no TypeScript). There is no server code; the optional login and course board talk directly to Supabase. Users add places by Kakao keyword search or map click; the app orders them by walking time and links each segment to Kakao Map directions. UI text and user-facing errors are in Korean.

## Commands

```bash
npm run dev       # dev server at http://localhost:5173/rootmate/
npm run lint
npm run build
npm run preview
npm test          # vitest run (src/**/*.test.js)
npm run deploy    # builds, then publishes dist/ to GitHub Pages (gh-pages)
```

Vitest covers only the route ordering (`src/utils/walkingRoute.test.js`, checked against brute force); verify everything else with lint, build and the running app.

The app needs `.env` with `VITE_KAKAO_MAP_APP_KEY` (a Kakao JavaScript key). The current origin must also be registered as a Web platform in the Kakao Developers console with Kakao Map enabled, or the SDK fails to load. Keep `.env` out of git.

`base: '/rootmate/'` in `vite.config.js` matches the GitHub Pages path (`homepage` in `package.json`). Deployment is run locally, so the key comes from the local `.env`.

## Architecture

`App.jsx` owns the only source of truth for user input, the `places` array, and connects two independent hooks to presentational components:

- `useWalkingRouteOptimization({ currentLocation, places })` produces the ordered route, path and totals.
- `useKakaoMap(...)` owns the imperative Kakao SDK objects (map, markers, overlays, polyline) and draws whatever the route hook returns. It also provides keyword search. The SDK is injected at runtime by `utils/kakaoMap.js`, not bundled.

**Layout**: the map fills the screen (`app-shell` is fixed, the page never scrolls). Over it float `SearchBar` (results cover the map while open), the `CourseSheet` bottom sheet (`peek` / `half` / `full`, dragged by its header; from 900px wide it is a fixed left panel) and the `Dock`, which switches `view` (`plan`, `mine`, `explore`; kept in `sessionStorage` `rootmate:view` so the Kakao login return lands on the same view). `CourseSheet` is the single list: visited places in visit order, then the route with per-leg Kakao directions; tapping a number marks it visited, and start, end, pin, focus and remove live in the `PlaceMenu` dialog. `CoursesPanel` stays mounted and shows its account/saved part for `mine` and the board for `explore`. `useKakaoMap` reads `getFitPadding` so fitted routes are not hidden under the sheet or panel. Elements that set `display` need an explicit `[hidden]` rule.

**Courses and login**: links, saved courses and the board share one format (`toCourseData` / `parseCourse` in `utils/course.js`). `CoursesPanel` combines three hooks: `useAccount` (Kakao login through Supabase Auth, nickname), `useSavedCourses` (named courses in the account when logged in, otherwise in `localStorage` `rootmate:courses`) and `useBoardCourses` (public board). Queries live in `utils/courseBoard.js`, tables in `supabase/schema.sql`. `supabase` in `utils/supabase.js` is `null` unless `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are set, and login and board are then hidden. Access is enforced only by the grants and RLS in the schema; `owner_id` is never client-supplied. Publishing needs a nickname and copies a saved course to `courses` under the same id, so deleting the saved course also removes it from the board. A separately chosen start is private: it is kept in saved courses but never published. Login uses PKCE because the URL hash belongs to share links, and overrides `scope` to `profile_nickname` because Supabase otherwise also requests the email, which Kakao refuses for apps without that permission. Courses opened from the saved list or the board go through `openCourse`, share links through `openSharedCourse`. Both use the same `pendingCourse` banner, which asks before replacing a non-empty list. Saved courses kept in `localStorage` can be moved into the account after login (`moveLocalToAccount`). The client attaches the login token to every request, so a token the server rejects (`PGRST301`/`PGRST303`, e.g. after a JWT key change) breaks even the public board: `utils/courseBoard.js` then signs out locally once, retries the board query anonymously, and `useAccount` shows an expiry message. Account deletion is the `delete_account()` RPC, which deletes the `auth.users` row and relies on `on delete cascade` for every user table, so new user-owned tables must cascade from `auth.users` too. It does not unlink the Kakao app connection.

`supabase/schema.sql` is applied by hand in the Supabase SQL Editor (README has the full Supabase and Kakao login setup). There are no migrations, and it uses plain `create`, so a change to an existing database needs its own `alter` statements. The length and count limits in `constants/course.js` must match the checks in the schema.

**Route pipeline** (hook → `utils/walkingRoute.js`): an OSRM `table` request gives a duration matrix, the order is computed client-side (exact Held-Karp search for up to 12 places; above that, or when no complete order avoids unreachable segments, nearest neighbor from the 8 nearest first stops, each improved by 2-opt and Or-opt with O(1) deltas, unreachable legs counted as a large finite penalty). Do not raise `EXACT_SEARCH_MAX_PLACES`: cost grows as 2^n. Before ordering, the hook rejects places unreachable from the start (`findUnreachableIndexes`) with a `RouteError` naming them. Adding places stops at `MAX_COURSE_PLACES` (100, the course format limit), and a table request over 100 points is refused up front because that is the OSRM default table limit, then a single `route` request with all waypoints gives per-leg values and the path. With a current location it is the start; without one, the first added place is fixed as the start, so there is one leg fewer than places.

`App.jsx` passes the route hook only unvisited places, and as `currentLocation` the `routeOrigin`: the more recent of the user-chosen `start` (`locatedAt`) and the last visited place (`visitedAt`). Geolocation is used as the start only when the user picks it (`start.source === 'current'`, coordinates not persisted). If `start` is one of the unvisited places (same `id`), `routeOrigin` is `null` and that place is moved to the front instead. With no `start`, the first unvisited place is the start. Share links do not include the start.

The user can also pick one unvisited place as the end (`endId`, `localStorage` `rootmate:end`) and pin others to a position (`pins`, `{ id: course position }` counting from 1 and including visited places, `localStorage` `rootmate:pins`). Neither is shared or saved with courses; the walking order of a shared course already reflects them. `App.jsx` turns both into `fixedPositions` (`{ id: index in the hook's route }`, the end at the last index) and drops pins that are out of range, collide, or point at the start; pins are ignored while `keepOrder` is on. It also puts fixed places after the free ones, so that without a start the first free place becomes the start. The hook passes them to `optimizePlacesByDurationMatrix` as per-stop slots: Held-Karp only lets a fixed place take its own slot (exact when at most 12 free and 15 total places), and the heuristic builds around fixed slots and skips 2-opt/Or-opt moves that would shift one. Choosing an end or a pin turns off `keepOrder`; a place is at most one of start, end and pinned. Route numbers in `CourseSheet` and on the map pins count visited places too, so they match pin positions.

`utils/course.js` persists `places` and `start` to `localStorage` and encodes/decodes share links (`#course=<base64url>`, names and coordinates, plus a `keepOrder` flag when the places are in walking order; older links are a bare array without it). Opening a `keepOrder` link sets the persisted `keepOrder` state, which makes the route hook skip ordering and follow the `places` order until the user asks to reorder. Both are untrusted input and are validated there. A shared course never overwrites a non-empty list without the user confirming in the banner.

Invariants to preserve:

- A computed result is stored together with the `places`, `currentLocation`, `fixedPositions` and `keepOrder` it came from and is used only while all are identical. Otherwise the hook derives a fallback (all places, unordered, `null` distances shown as `-`), so stale routes never reach the UI. Update `places` immutably.
- The routing server is the public FOSSGIS foot server, limited to about 1 request per second and requiring OpenStreetMap attribution (shown in `CourseSheet`). Keep requests going through the throttled, abortable `fetchJson`, which retries a `429` twice with longer waits, and cuts off a request after 15 s with no answer (the server sometimes accepts connections but never replies) or a network failure and retries it once before a `RouteError` saying the server is not responding. A cancelled calculation is never retried. The throttle state is per page load, so rapid reloads can still hit the limit. Do not switch to `router.project-osrm.org`: it returns driving results even for the `foot` profile.
- The URL hash is shared: `#course=` share links and OAuth error returns. The `hashchange` handler must ignore anything that is not a share link. `utils/supabase.js` reads the OAuth return (`?code=`, `error`) at module load, before the client rewrites the URL.
- Only `RouteError` messages are shown to users; other errors are replaced by a generic Korean message.
- The map is created asynchronously, so effects that draw on it must depend on `mapReady`.

`utils/route.js` also contains straight-line distance optimization (`optimizePlaces` and related) that the current pipeline does not use; it does use `getMatrixDuration` and `getSegmentGuideUrl` from that file.
