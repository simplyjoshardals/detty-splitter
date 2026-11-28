# Detty December 2026 Survival & Group Splitter

A free, no-signup web tool that prices a Lagos Detty December trip, splits it between a group in ₦, $ or £, and turns the result into a shareable link or a "damage receipt" image.

**Live demo: [detty-splitter.pages.dev](https://detty-splitter.pages.dev)** · [Repo](https://github.com/simplyjoshardals/detty-splitter)

> Status: live. Launched 28 Nov 2026.

## Demo

<!-- TODO: add the two clips to docs/demo/. Capture notes are in BUILD_PLAN §5. -->

**Edit and switch currency** (about 10 seconds): pick a preset, change one price, switch ₦ to $ to £. Shows that it is instant and that the tier stays the same.

![Editing prices and switching currency](docs/demo/instant.gif)

**The full loop** (about 20 seconds): edit, copy the link, open it on a second phone, export a receipt.

![Edit, share link, export receipt](docs/demo/full-loop.gif)

## What it does

- **Three presets** (Outside on a Budget, Soft Life Standard, Full IJGB / Baller Mode) fill five cost buckets: stay, events, tables, transport and food. Every bucket is unit price × quantity, and the numbers are round estimates, labelled as such, not quotes.
- **Shared or per person.** Each bucket is split across its own headcount, or charged to each person. A group size, "apply to all shared" and "reset to preset" are included.
- **₦ / $ / £ display** with editable exchange rates and an "as of" date. Amounts are stored in naira, so switching currency never compounds rounding.
- **Five result tiers**, chosen from the per-person total in naira, so changing the display currency never changes the tier.
- **Share link.** The whole calculation lives in the URL hash (`#v1-…`). Opening it gives the receiver an editable copy.
- **Receipt export.** A PNG drawn on a canvas, shared with the Web Share API where it works, then downloaded, then shown inline with "press and hold to save".
- **Sticky damage meter** with the running per-person and group totals, announced politely to screen readers.
- **Resume.** Your last calculation is kept in your own browser, with no account.
- **Accessibility.** Labelled inputs, visible focus, contrast ratios computed against WCAG AA, and automated axe and keyboard-only checks. Light and dark follow the system setting.

Built but switched off at launch: a promo card controlled by one flag and one URL.

Not in the app, on purpose: accounts, a database, participant names, "who owes whom" settlement, live exchange rates and real venue or brand names.

## Tech stack

| Piece | Why |
|---|---|
| Next.js 16 (App Router, static export), React 19 | One route, and `next/font` self-hosts fonts at build time. Heavier than a Vite SPA, so I kept the app to one route (see trade-offs). |
| TypeScript (strict) | Link input is untrusted, so types and validation matter. No `any`. |
| Tailwind CSS v4 + CSS variables | A small token set and hand-written components. No component library, since there are only a few controls. |
| `useReducer` + context | One screen and one small state object. All the maths is in pure functions outside React. |
| Canvas 2D | The receipt is text, lines and a stamp. This avoids DOM-to-image libraries, which are the likeliest failure on iOS Safari and in-app browsers, and adds no dependency. |
| Phosphor icons | One consistent icon set, loaded through `optimizePackageImports`. |
| Vitest, Testing Library, Playwright, axe | Unit and component tests for logic, one end-to-end flow with accessibility checks. |
| Cloudflare Pages | Free, global CDN, deploys from GitHub on push. Pages (not Workers static assets) because the `functions/` folder only deploys there. |
| Umami Cloud (free Hobby plan) | Cookieless, supports custom events. Cloudflare Web Analytics does not. |

## Architecture

```mermaid
flowchart LR
  subgraph CF["Cloudflare Pages (free)"]
    A["Static files: HTML, JS, CSS, fonts, og-image.png"]
    FN["Pages Functions: analytics relay (/m/lib, /api/send)"]
  end

  subgraph B["User's browser"]
    UI["UI (React)"]
    S["State store"]
    CALC["Calculation core (pure)"]
    CODEC["Share-link codec + validator"]
    LS[("localStorage (optional)")]
    REC["Receipt renderer (lazy-loaded, Canvas 2D)"]
    SH["Share / download adapter"]
    AN["track() adapter"]
  end

  PRE["Presets + tier data"]
  AT["Analytics service (Umami Cloud)"]
  WA["WhatsApp / X / OS share sheet"]

  A --> UI
  PRE --> S
  UI <--> S
  S --> CALC
  S <--> CODEC
  CODEC <-->|"URL hash"| UI
  S <--> LS
  UI --> REC --> SH --> WA
  UI --> AN --> FN --> AT
```

**Main flow.** The page loads as static files, and after that everything runs in the browser. A reducer holds the state, and pure functions compute line totals, per-person and group totals, and the tier. Share links go through a codec that validates a link before it can become state. The receipt renderer receives a display-ready view model, so the image can never disagree with the screen. The only server-side code is a pair of Cloudflare Pages Functions that relay analytics events.

**Load order.** On load the app uses the link in the URL hash if there is one, then your saved calculation, then the default scenario.

## Key engineering decisions and trade-offs

- **State in the URL hash, not the query string.** The hash is never sent to a server, so logs cannot see a group's numbers, static hosting needs no rewrite rules, and link previews are not affected. The cost is that previews cannot show a per-link total (every link shows the same static OG image).
- **A compact, versioned, human-readable link format (`v1`), with no compression.** The worst case I tested is 124 characters, so a compression dependency was not needed. The `v1` prefix lets the format change later without breaking old links.
- **Integer money.** Amounts are whole naira (cents or pence for $ and £), each line is rounded at display precision, and the displayed total is the sum of the displayed lines, so a receipt always adds up. The tier is chosen by comparing exact BigInt fractions, so floating point can never put a scenario in the wrong tier.
- **Canvas receipt, pre-rendered before the tap.** `navigator.share()` needs transient user activation, and iOS has been reported to lose it after async work. So the PNG is built in the background after about 500 ms without edits, and the Export tap uses the finished image. The renderer is a lazy chunk, so it adds nothing to first load.
- **Share only on phones and tablets.** Desktop share sheets are unreliable, so a mouse or trackpad goes straight to the download. This came out of the device spike (T2.2).
- **Hand-written controls.** The currency switch, route plates and steppers are native inputs. Number fields commit on blur or Enter, which fixed caret jumping while formatting separators.
- **Analytics through a same-origin relay.** Ad blockers and some networks block Umami's hostnames. Two Pages Functions fetch the tracker and forward events with fixed upstream URLs. This is the only server-side code in the project.
- **Next.js was kept despite the bundle.** First-load JS was measured at 179.7 KB gzipped at Slice 3, against a starting guess of about 150 KB. A bare Next.js page was 172.2 KB on its own, so the framework floor was the cause. I judged by real phone load time instead.
- **A CSP with `'unsafe-inline'` for scripts and styles.** A static export cannot use nonces. Everything else is `'self'`.

## Security approach

- **The URL hash is hostile input.** The decoder checks a character allow-list, a length cap of 300, the version, exact field counts, strict digit-only numbers with per-field digit caps, and exact enums. A structural problem rejects the whole link. An out-of-range number is clamped. Rejection loads a fresh calculation and shows a small notice.
- **Nothing from a link is ever rendered as HTML.** Values become numbers or enums and are shown as React text or drawn on a canvas.
- **No free-text fields,** which removes the main XSS and abuse route.
- **No secrets.** There is no backend to protect. The `NEXT_PUBLIC_*` values are public by design.
- **Headers.** A `_headers` file sets a Content-Security-Policy (`default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, and `blob:` images only for the inline export), applied and tested in the end-to-end suite.
- **Analytics relay.** It forwards only `content-type`, `user-agent`, `x-umami-*` and the visitor's IP. Cookies, referrer and origin are never forwarded, bodies over 16 KB are refused, and the upstream URLs are fixed. Events carry no amounts, headcounts, rates or share link.
- **Dependencies.** Runtime dependencies are pinned to exact versions.

## Run it locally

Requires Node and Yarn 4 (the repo pins `yarn@4.12.0` in `packageManager`).

```bash
yarn install
cp .env.example .env.local   # optional
yarn dev                     # http://localhost:3000
```

There is no database, so there are no seed steps.

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_CTA_ENABLED` | The CTA card is shown only when exactly `true` |
| `NEXT_PUBLIC_CTA_URL` | CTA link, which must be a valid `https://` URL |

These are public values inlined at build time. Never put secrets in them. Changing them needs a rebuild and redeploy. Other settings (site URL, default rates, analytics site ID, Search Console token) are plain constants in `config/index.ts`.

| Command | What it does |
|---|---|
| `yarn dev` | Start the dev server |
| `yarn build` | Static export to `out/` |
| `yarn lint` | Run ESLint |
| `yarn format` / `yarn format:check` | Format with Prettier, or fail if anything is not formatted (`*.md` is left alone, see `.prettierignore`) |
| `yarn test` | Unit and component tests (Vitest) |
| `yarn test:e2e` | End-to-end flow, axe checks, and a check of `robots.txt` and `sitemap.xml` (Playwright, Chromium) |

`yarn start` is not used: serve `out/` with any static file server.

## Tests

```bash
yarn test                         # Vitest: unit and component tests
yarn playwright install chromium  # once, before the first e2e run
yarn test:e2e                     # builds the site, serves out/, runs Playwright
```

- **Logic:** golden-number tests for the calculation core, number-input parsing, currency round trips, and tier lookup.
- **Share links:** 20 malformed and hostile link cases, each asserting its exact rejection code. There is also a round-trip test, a test that every strict prefix of a valid link is rejected, and a 6,000-input fuzz test that must never throw.
- **Components:** Testing Library, queried by role and label, with no snapshots.
- **End to end:** one flow against the production static export with the CSP applied. It fails on any console error, page error or failed font. It also includes axe checks in light and dark, a keyboard-only pass, and SEO checks.
- **Manual:** receipt export on a real iPhone and Android, because that cannot be automated reliably.

## Known limitations and what I'd build next

**Known limitations**

- Prices and exchange rates are hard-coded estimates with an "as of" date. They are editable, and there is no live-rate API.
- A comma-decimal keyboard types `1500,5`, which is read as 15005 (commas are always thousands separators).
- A link cut short by a chat app can still be valid if the cut leaves a shorter last number (a headcount of `10` cut to `1`). Detecting it needs a check character, and I accepted the gap for v1.
- At some group sizes the group total can be a few naira above the real bills (₦6,550,002 against ₦6,550,000 at group size 6). This follows the documented rounding rule: the per-person total is rounded first, then multiplied.
- In-app browsers (Instagram, TikTok, WhatsApp) can block both sharing and downloading. The app falls back to an inline image and shows an "open in browser" hint, which is based on a best-effort user-agent check.
- Umami's behaviour past the free plan's event cap is not documented, so the app does not depend on analytics working.
- First-load JS is above my starting budget (see trade-offs).

**What I'd build next**

- Per-link OG images that show the receiver's total
- Named participants and a "who owes whom" settle-up
- A live exchange-rate fetch with fallback to the defaults
- A "compare two scenarios" view
- More presets and cities

## Design

The idea is a **POS slip that just printed your December debit alert, on a danfo** (the yellow-and-black Lagos bus). The receipt is the hero, and everything on screen is what people post.

- **Palette:** danfo yellow `#FFC400` for fills, ink `#111111`, cream paper `#F4F1EA`, and red stamp ink `#C4271B`. The receipt stays cream in both themes, so exports look the same for everyone.
- **Type:** Bungee for words, Space Mono for body text and all numbers. Space Mono's ₦ looked like a `#` at small sizes, so a one-glyph subset of Space Grotesk (about 1 KB) draws it.
- **Signature pieces:** route plates for the presets, a black "damage meter" fare bar with yellow digits, a speckled red rubber-stamp tier verdict, and a debit-alert voice on the receipt.
- **Flat and fast:** borders, bands and one hard shadow. No blur, glow or gradients. Number inputs and steppers stay deliberately plain.

<!-- TODO: add these screenshots to docs/screenshots/ at about 390px wide, same theme and same preset (Soft Life Standard) in each. -->

| Screen | What to capture |
|---|---|
| ![Home](docs/screenshots/home.png) | **Home** on first load: danfo header, route plates and the live receipt. |
| ![Editing](docs/screenshots/edit.png) | **Editing:** a bucket with a price changed and an input hint showing (for example the max-value message). |
| ![Rates](docs/screenshots/rates.png) | **Rates panel** open, with a custom rate and the "Custom rates" tag. |
| ![Meter](docs/screenshots/meter.png) | **Damage meter** at the bottom while the page is scrolled to the buckets. |
| ![Receipt](docs/screenshots/receipt.png) | **Exported receipt PNG** with the tier stamp and balance line. |
| ![Dark mode](docs/screenshots/dark.png) | **Dark mode** of the home screen, to show the cream receipt staying cream. |
| ![Bad link](docs/screenshots/bad-link.png) | **Bad link notice:** open a tampered link and capture the "couldn't read that link" message. |

## Project structure

```
app/          Next.js routes and global styles
components/   Presentational UI
lib/          Pure logic: calc, money, input, share, receipt, export, storage, analytics, umami-proxy
functions/    Cloudflare Pages Functions: the analytics relay (tracker script and events)
state/        Reducer, actions, context provider
data/         Presets, tiers, bucket definitions
config/       Site URL, env-driven flags
tests/        Unit and component tests (Vitest)
e2e/          End-to-end flow and axe checks (Playwright)
public/       Static assets and the `_headers` file
```

## Analytics

Umami Cloud, off until you paste the website ID (a UUID, public by design) into `ANALYTICS_SITE_ID` in `config/index.ts`. With it empty, no script is added and nothing is sent. It sends only `receipt_export` (tier, currency, method), `link_copy` and `cta_click`, never amounts, headcounts, rates or the share link, and only from the host of `SITE_URL`, so local runs and previews do not count. The tracker script and its events go through this site's own origin (Cloudflare Pages Functions in `functions/`, relaying to Umami), so a block on Umami's hostnames does not stop them. Visitors whose browser sends Do Not Track are not counted. The relay exists only on the deployed Pages site, so `yarn dev` and `yarn serve out` have no `functions/` and the script request 404s there, which is harmless. Check it on the deployed site in Umami's Realtime view.

## Search Console

Off until you paste the ownership token into `GOOGLE_SITE_VERIFICATION` in `config/index.ts` (a plain constant, public by design). In Search Console add a **URL prefix** property for the exact `SITE_URL`, pick the **HTML tag** method, and copy only the `content` value of the tag it shows. Deploy, click Verify, then submit `sitemap.xml` under Sitemaps. Bing Webmaster Tools can import the verified site from Search Console. If `SITE_URL` ever changes, add and verify the new URL.

## Docs

The project was planned docs-first: [REQUIREMENTS](REQUIREMENTS.md) · [ARCHITECTURE](ARCHITECTURE.md) · [DATA_MODEL](DATA_MODEL.md) · [DESIGN](DESIGN.md) · [UI_PLAN](UI_PLAN.md) · [BUILD_PLAN](BUILD_PLAN.md)

## Deployment

Cloudflare Pages: build command `yarn build`, output directory `out`. Use Pages (connected to the repo), not Workers static assets: the `functions/` folder is the analytics relay and only Pages deploys it. Requests to those two routes count toward the Workers Free limit of 100,000 a day, while static files do not.