# Corridor — Live US ↔ India Multi-Hub Flight Search

A calm, mobile-friendly live flight search web app for frequent **US ↔ India** travelers, hosted 100% on **GitHub Pages** (`https://chaverick.github.io/corridor-flights/`) with live Google Flights data powered by **SerpApi + GitHub Actions**.

## How It Works (Zero External Hosting Needed)

- **Live Multi-Hub Google Flights Fares:** [scripts/fetch-live-flights.mjs](scripts/fetch-live-flights.mjs) queries SerpApi's Google Flights API using single-call 7-airport fan-out (`DEL,BOM,AMD,BLR,HYD,MAA,CCU` ↔ `JFK,EWR`) across multiple dates and publishes a compact live snapshot (`public/data/flights-snapshot.json`).
- **Automated + On-Demand GitHub Actions:**
  - `.github/workflows/refresh-flights.yml` automatically refreshes live fares every 3 days (~60 calls/month out of SerpApi's 250/month free tier) using your encrypted `SERPAPI_API_KEY` GitHub Actions secret.
  - Trigger **Refresh Live Google Flights** on demand from GitHub Actions anytime to fetch live fares for any custom start date (1–5 consecutive dates, one-way or round-trip).
  - `.github/workflows/deploy-pages.yml` builds the static export and deploys automatically to GitHub Pages.
- **Zero-Call Client-Side Filtering & Saved Presets:**
  - Compact inline preset switcher (`India → NYC`, `NYC → India`, `West India → NYC`, plus custom presets saved in `localStorage`).
  - Toggle airports inline, switch `USD $` ↔ `INR ₹`, filter midnight wrap-around departures (`23:00–04:00` + next-day `00:00–04:00`), exclude transit-visa hubs (`LHR, CDG, FRA, AMS, YYZ`), sort by best balance / cheapest / fastest, or switch between **Unified list** and **By departure city** — all instantaneously with 0 API calls.
  - Every itinerary card includes direct 1-click **Open on Google Flights** and **Check on Skyscanner** links.
- **Warm Paper & Editorial Dark Aesthetic:** Designed to match [`Chaverick/Still-Rhythm`](https://github.com/Chaverick/Still-Rhythm) with `Newsreader` + `Inter`, tabular numerals, terracotta accents, sage badges, and persisted light/dark mode.

## Local Development

```bash
npm install
SERPAPI_API_KEY=your_key npm run fetch-flights
npm run dev
```
