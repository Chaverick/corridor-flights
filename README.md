# Corridor — Calm Country-to-City Live Flight Search

A calm, mobile-friendly live flight search web app hosted on **GitHub Pages** (`https://chaverick.github.io/corridor-flights/`) backed by a free **Cloudflare Worker** (`worker/src/index.ts`) querying **SerpApi Google Flights** live on demand.

## Features

- **1-Tap Live Google Flights Search Across Any Country × City:** Pick any Country/Region or search any City/IATA code worldwide on both **From** and **To**, set a **Target date** with independent **Earlier (`−m days`)** and **Later (`+n days`)** flexibility, and tap **Search flights** for live Google Flights results in ~2–3 seconds.
- **Single-Call Multi-Origin Fan-Out:** Passes up to 7 departure airports and 7 destination airports in one SerpApi call (automatically batching >7 airports into minimal chunks of 7 and deduplicating).
- **Saved Travel Presets (`localStorage`):** Compact inline preset switcher (`India → NYC`, `NYC → India`, `West India → NYC`, plus your own custom presets saved inline).
- **Midnight Wrap-Around Departure Window:** Handles late-night windows like `23:00–04:00` cleanly across midnight, with zero-extra-call early-AM linking across consecutive dates.
- **Round-Trip On-Demand Return Legs:** Displays outbound options first and loads matching live return legs only when clicked via SerpApi's `departure_token`.
- **Quota Protection & 45-Min Edge Cache:** Cloudflare edge cache (`caches.default`, 45m TTL per date) serves repeated or overlapping queries for **0 API calls**. Header shows real live remaining SerpApi searches via the 0-credit `/account.json` endpoint, and supports both a server-enforced monthly cap (`SERPAPI_MONTHLY_LIMIT=250`) and optional per-searcher personal SerpApi keys.
- **Zero-Call Client-Side Refinement & Direct Verification Links:** Filter by date chips, departure hub chips, stops, max trip duration, departure window, transit-visa hub exclusions (`LHR, CDG, FRA, AMS, YYZ`), or airlines, and switch between **Unified list** and **By departure city** with 0 extra API calls. Every card links directly to **Google Flights** and **Skyscanner**.
- **Warm Paper & Editorial Dark Aesthetic:** Styled to match [`Chaverick/Still-Rhythm`](https://github.com/Chaverick/Still-Rhythm) with `Newsreader` + `Inter`, tabular numerals, terracotta accents, sage badges, and persisted light/dark mode.

## Architecture

- **Frontend (`src/`):** Static Next.js export deployed automatically to GitHub Pages via `.github/workflows/deploy-pages.yml`.
- **Live Backend (`worker/`):** Cloudflare Worker holding `SERPAPI_API_KEY` as an encrypted secret, handling CORS, multi-origin batching, multi-date parallel queries, 45-min edge caching, and round-trip return-leg lookups.
