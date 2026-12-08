#!/usr/bin/env node
/**
 * Corridor Live Flights Fetcher (SerpApi Google Flights)
 *
 * Runs locally (`npm run fetch-flights`) or inside GitHub Actions to publish
 * fresh live Google Flights snapshots to `public/data/flights-snapshot.json`
 * for static GitHub Pages hosting.
 */

import fs from "node:fs";
import path from "node:path";

const SERPAPI_SEARCH_URL = "https://serpapi.com/search.json";
const SERPAPI_ACCOUNT_URL = "https://serpapi.com/account.json";

const INDIA_HUBS = ["DEL", "BOM", "AMD", "BLR", "HYD", "MAA", "CCU"];
const NYC_HUBS = ["JFK", "EWR"];

const MAX_ITINERARIES_PER_ORIGIN_PER_DATE = 22;
const OUTPUT_PATH = path.resolve(process.cwd(), "public/data/flights-snapshot.json");

function addDays(isoDate, days) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function diffDays(startIso, endIso) {
  const [sy, sm, sd] = startIso.split("-").map(Number);
  const [ey, em, ed] = endIso.split("-").map(Number);
  return Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / 86400000);
}

function defaultStartDate() {
  const now = new Date();
  now.setUTCDate(now.getUTCDate() + 21);
  return now.toISOString().slice(0, 10);
}

function splitDateTime(raw, fallbackDate) {
  if (!raw) return { date: fallbackDate, time: "00:00" };
  const match = raw.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{1,2}:\d{2})/);
  if (!match) return { date: fallbackDate, time: "00:00" };
  const [h, m] = match[2].split(":");
  return { date: match[1], time: `${h.padStart(2, "0")}:${m}` };
}

function extractAirlineCode(flightNumber) {
  if (!flightNumber) return "";
  const m = String(flightNumber).trim().match(/^([A-Z0-9]{2})\b/i);
  return m ? m[1].toUpperCase() : "";
}

function chunkArray(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function inferPriceLevel(price, insights) {
  if (!insights?.typicalPriceRange || !Number.isFinite(price)) {
    return insights?.priceLevel ?? null;
  }
  const [low, high] = insights.typicalPriceRange;
  if (price <= low) return "low";
  if (price >= high) return "high";
  return "typical";
}

function applyRelativePriceLevels(itineraries) {
  const prices = itineraries
    .map((f) => f.price)
    .filter((p) => Number.isFinite(p) && p > 0)
    .sort((a, b) => a - b);
  if (prices.length < 5) return itineraries;
  const lowCutoff = prices[Math.floor(prices.length * 0.2)];
  const highCutoff = prices[Math.floor(prices.length * 0.8)];
  return itineraries.map((item) => {
    if (item.priceLevel) return item;
    const inferred =
      item.price <= lowCutoff ? "low" : item.price >= highCutoff ? "high" : "typical";
    return { ...item, priceLevel: inferred };
  });
}

function pruneForMobile(itineraries) {
  // Keep up to MAX_ITINERARIES_PER_ORIGIN_PER_DATE balanced across cheapest, fastest, and late-night per hub/date
  const byBucket = new Map();
  for (const item of itineraries) {
    const bucketKey = `${item.searchDate}|${item.originCode}`;
    if (!byBucket.has(bucketKey)) byBucket.set(bucketKey, []);
    byBucket.get(bucketKey).push(item);
  }

  const kept = [];
  for (const list of byBucket.values()) {
    const byPrice = [...list].sort(
      (a, b) => a.price - b.price || a.totalDurationMinutes - b.totalDurationMinutes
    );
    const byFast = [...list].sort(
      (a, b) => a.totalDurationMinutes - b.totalDurationMinutes || a.price - b.price
    );
    const lateNight = list
      .filter((f) => {
        const h = Number(f.departureTime.split(":")[0] || 99);
        return h >= 22 || h <= 4;
      })
      .sort((a, b) => a.price - b.price);

    const picked = new Map();
    for (const src of [lateNight.slice(0, 10), byPrice.slice(0, 12), byFast.slice(0, 8)]) {
      for (const item of src) {
        if (picked.size >= MAX_ITINERARIES_PER_ORIGIN_PER_DATE) break;
        picked.set(item.id, item);
      }
    }
    kept.push(...picked.values());
  }
  return kept;
}

function normalizeItinerary(raw, { currency, searchDate, returnDate, isBestFlight, insights, googleUrl }) {
  const rawLegs = raw.flights ?? [];
  if (rawLegs.length === 0) return null;

  const legs = rawLegs.map((leg) => ({
    departureAirportCode: (leg.departure_airport?.id ?? "").toUpperCase(),
    departureAirportName: leg.departure_airport?.name ?? "",
    departureTime: leg.departure_airport?.time ?? `${searchDate} 00:00`,
    arrivalAirportCode: (leg.arrival_airport?.id ?? "").toUpperCase(),
    arrivalAirportName: leg.arrival_airport?.name ?? "",
    arrivalTime: leg.arrival_airport?.time ?? `${searchDate} 00:00`,
    durationMinutes: leg.duration ?? 0,
    airline: leg.airline ?? "Airline",
    airlineCode: extractAirlineCode(leg.flight_number),
    flightNumber: leg.flight_number ?? "",
    airplane: leg.airplane ?? undefined,
    legroom: leg.legroom ?? undefined,
    overnight: leg.overnight ?? undefined,
  }));

  const firstLeg = legs[0];
  const lastLeg = legs[legs.length - 1];
  const dep = splitDateTime(firstLeg.departureTime, searchDate);
  const arr = splitDateTime(lastLeg.arrivalTime, dep.date);
  const arrivalDayOffset = Math.max(0, diffDays(dep.date, arr.date));

  const layovers = (raw.layovers ?? []).map((l) => ({
    airportCode: (l.id ?? "").toUpperCase(),
    airportName: l.name ?? "",
    durationMinutes: l.duration ?? 0,
    overnight: l.overnight ?? undefined,
  }));

  const airlines = Array.from(new Set(legs.map((l) => l.airline).filter(Boolean)));
  const flightNumbers = legs.map((l) => l.flightNumber).filter(Boolean);
  const price = typeof raw.price === "number" ? raw.price : 0;
  if (price <= 0) return null;
  const totalDurationMinutes =
    raw.total_duration ??
    legs.reduce((s, l) => s + l.durationMinutes, 0) +
      layovers.reduce((s, l) => s + l.durationMinutes, 0);

  const id = [
    searchDate,
    firstLeg.departureAirportCode,
    lastLeg.arrivalAirportCode,
    dep.date,
    dep.time,
    flightNumbers.join("-"),
    price,
  ].join("|");

  return {
    id,
    searchDate,
    returnDate: returnDate ?? undefined,
    originCode: firstLeg.departureAirportCode,
    destinationCode: lastLeg.arrivalAirportCode,
    departureDate: dep.date,
    departureTime: dep.time,
    arrivalDate: arr.date,
    arrivalTime: arr.time,
    arrivalDayOffset,
    totalDurationMinutes,
    stops: Math.max(0, legs.length - 1),
    airlines,
    flightNumbers,
    legs,
    layovers,
    price,
    currency,
    priceLevel: inferPriceLevel(price, insights),
    carbonEmissionsKg: raw.carbon_emissions?.this_flight
      ? Math.round(raw.carbon_emissions.this_flight / 1000)
      : undefined,
    isBestFlight,
    isNextDayDeparture: false,
    googleFlightsUrl: googleUrl ?? undefined,
  };
}

async function fetchSerpApiAccount(apiKey) {
  const res = await fetch(`${SERPAPI_ACCOUNT_URL}?api_key=${encodeURIComponent(apiKey)}`);
  const data = await res.json();
  if (!res.ok || data.error) {
    throw new Error(data.error || `SerpApi account check failed (HTTP ${res.status})`);
  }
  return {
    planName: data.plan_name ?? "Free Plan",
    searchesPerMonth: data.searches_per_month ?? 250,
    thisMonthUsage: data.this_month_usage ?? 0,
    planSearchesLeft: data.plan_searches_left ?? 0,
    totalSearchesLeft: data.total_searches_left ?? 0,
  };
}

async function fetchWithRetry(url, maxAttempts = 2) {
  let lastData = null;
  let lastStatus = 0;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const res = await fetch(url);
    lastStatus = res.status;
    lastData = await res.json();
    if (res.ok && !lastData.error) {
      return { ok: true, status: res.status, data: lastData };
    }
    if (attempt < maxAttempts) {
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  return { ok: false, status: lastStatus, data: lastData };
}

async function fetchCorridorDate({
  apiKey,
  origins,
  destinations,
  outboundDate,
  returnDate,
  tripType,
  stops,
  maxDurationMinutes,
  currency,
}) {
  const oChunks = chunkArray(origins, 7);
  const dChunks = chunkArray(destinations, 7);
  const itineraries = [];
  let insights = null;
  let callsUsed = 0;
  const warnings = [];

  for (const oChunk of oChunks) {
    for (const dChunk of dChunks) {
      const params = new URLSearchParams({
        engine: "google_flights",
        api_key: apiKey,
        departure_id: oChunk.join(","),
        arrival_id: dChunk.join(","),
        outbound_date: outboundDate,
        type: tripType === "round_trip" ? "1" : "2",
        currency,
        hl: "en",
        gl: currency === "INR" ? "in" : "us",
        show_hidden: "true",
      });

      if (tripType === "round_trip" && returnDate) {
        params.set("return_date", returnDate);
      }
      if (stops > 0) params.set("stops", String(stops));
      if (maxDurationMinutes > 0) params.set("max_duration", String(maxDurationMinutes));

      const { ok, status, data } = await fetchWithRetry(`${SERPAPI_SEARCH_URL}?${params.toString()}`, 2);
      if (!ok) {
        warnings.push(`${oChunk.join(",")}→${dChunk.join(",")} (${outboundDate}): ${data?.error || status}`);
        continue;
      }

      callsUsed += 1;
      const rawInsights = data.price_insights;
      const parsedInsights = rawInsights
        ? {
            lowestPrice: rawInsights.lowest_price,
            priceLevel:
              rawInsights.price_level === "low" ||
              rawInsights.price_level === "typical" ||
              rawInsights.price_level === "high"
                ? rawInsights.price_level
                : null,
            typicalPriceRange: rawInsights.typical_price_range,
          }
        : null;

      if (
        parsedInsights &&
        (!insights || (parsedInsights.lowestPrice ?? Infinity) < (insights.lowestPrice ?? Infinity))
      ) {
        insights = parsedInsights;
      }

      const googleUrl = data.search_metadata?.google_flights_url;
      for (const raw of data.best_flights ?? []) {
        const item = normalizeItinerary(raw, {
          currency,
          searchDate: outboundDate,
          returnDate,
          isBestFlight: true,
          insights: parsedInsights,
          googleUrl,
        });
        if (item) itineraries.push(item);
      }
      for (const raw of data.other_flights ?? []) {
        const item = normalizeItinerary(raw, {
          currency,
          searchDate: outboundDate,
          returnDate,
          isBestFlight: false,
          insights: parsedInsights,
          googleUrl,
        });
        if (item) itineraries.push(item);
      }
    }
  }

  const seen = new Set();
  const deduped = [];
  for (const item of itineraries) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      deduped.push(item);
    }
  }

  return {
    itineraries: applyRelativePriceLevels(deduped),
    insights,
    callsUsed,
    warnings,
  };
}

function buildWrapAroundClones(itineraries, dates) {
  const dateSet = new Set(dates);
  const clones = [];
  for (const item of itineraries) {
    if (item.isNextDayDeparture) continue;
    const prevDate = addDays(item.searchDate, -1);
    if (!dateSet.has(prevDate)) continue;
    const hour = Number(item.departureTime.split(":")[0] || 99);
    if (hour >= 0 && hour <= 5) {
      clones.push({
        ...item,
        id: `${item.id}|wrap-${prevDate}`,
        searchDate: prevDate,
        isNextDayDeparture: true,
      });
    }
  }
  return clones;
}

async function main() {
  const apiKey = (process.env.SERPAPI_API_KEY_NEW || process.env.SERPAPI_API_KEY || "").trim();
  if (!apiKey) {
    console.error("Error: SERPAPI_API_KEY environment variable is required.");
    process.exit(1);
  }

  const direction = (process.env.DIRECTION || "both").trim();
  const startDate = (process.env.START_DATE || defaultStartDate()).trim();
  const numDates = Math.max(1, Math.min(5, Number(process.env.NUM_DATES || 3)));
  const tripType = process.env.TRIP_TYPE === "round_trip" ? "round_trip" : "one_way";
  const tripLengthDays = Math.max(1, Number(process.env.TRIP_LENGTH_DAYS || 14));
  const stops = [0, 1, 2].includes(Number(process.env.STOPS)) ? Number(process.env.STOPS) : 2;
  const maxDurationMinutes = process.env.MAX_DURATION_HOURS
    ? Math.round(Number(process.env.MAX_DURATION_HOURS) * 60)
    : Number(process.env.MAX_DURATION_MINUTES || 1800);
  const currency = process.env.CURRENCY === "INR" ? "INR" : "USD";
  const monthlyLimit = Math.max(1, Number(process.env.MONTHLY_LIMIT || 250));
  const mergeDatesMode = process.env.MERGE_EXISTING_DATES === "true";

  const customOrigins = process.env.ORIGINS
    ? process.env.ORIGINS.split(/[\s,]+/).map((s) => s.trim().toUpperCase()).filter((s) => s.length === 3)
    : null;
  const customDests = process.env.DESTINATIONS
    ? process.env.DESTINATIONS.split(/[\s,]+/).map((s) => s.trim().toUpperCase()).filter((s) => s.length === 3)
    : null;

  const dates = Array.from({ length: numDates }, (_, i) => addDays(startDate, i));

  const preAccount = await fetchSerpApiAccount(apiKey);
  const effectiveLeft = Math.min(
    preAccount.totalSearchesLeft,
    Math.max(0, monthlyLimit - preAccount.thisMonthUsage)
  );
  console.log(
    `SerpApi account: ${preAccount.planName} | ${preAccount.thisMonthUsage}/${preAccount.searchesPerMonth} used | ${preAccount.totalSearchesLeft} left (cap: ${monthlyLimit})`
  );

  let existingSnapshot = null;
  if (fs.existsSync(OUTPUT_PATH)) {
    try {
      existingSnapshot = JSON.parse(fs.readFileSync(OUTPUT_PATH, "utf8"));
    } catch {
      existingSnapshot = null;
    }
  }

  const corridors = {
    ...(existingSnapshot?.corridors ?? {}),
  };

  // Prune any oversized existing corridor so output stays fast on mobile
  for (const k of Object.keys(corridors)) {
    if (corridors[k]?.itineraries) {
      const baseOnly = corridors[k].itineraries.filter(
        (i) => !i.isNextDayDeparture && i.price > 0
      );
      const pruned = applyRelativePriceLevels(pruneForMobile(baseOnly));
      corridors[k].itineraries = [
        ...pruned,
        ...buildWrapAroundClones(pruned, corridors[k].searchedDates ?? []),
      ];
    }
  }

  const jobs = [];
  if (customOrigins && customOrigins.length > 0 && customDests && customDests.length > 0) {
    const customKey = `${customOrigins.join(",")}->${customDests.join(",")}`;
    jobs.push({
      key: customKey,
      origins: customOrigins,
      destinations: customDests,
    });
  } else {
    if (direction === "both" || direction === "india_to_nyc") {
      jobs.push({
        key: "india_to_nyc",
        origins: customOrigins ?? INDIA_HUBS,
        destinations: customDests ?? NYC_HUBS,
      });
    }
    if (direction === "both" || direction === "nyc_to_india") {
      jobs.push({
        key: "nyc_to_india",
        origins: customOrigins ?? NYC_HUBS,
        destinations: customDests ?? INDIA_HUBS,
      });
    }
  }

  const neededCalls = jobs.length * dates.length;
  if (neededCalls > effectiveLeft) {
    console.error(
      `Aborted: need ${neededCalls} API calls, but only ${effectiveLeft} remaining under monthly limit.`
    );
    process.exit(1);
  }

  let totalCallsThisRun = 0;

  for (const job of jobs) {
    console.log(
      `Fetching ${job.key}: ${job.origins.join(",")} → ${job.destinations.join(",")} across ${dates.join(", ")} (${tripType})...`
    );

    const existing = mergeDatesMode ? corridors[job.key] : null;
    const fetchedBase = [];
    let bestInsights = existing?.priceInsights ?? null;
    const allWarnings = [];
    let jobCalls = 0;

    for (const d of dates) {
      const retDate = tripType === "round_trip" ? addDays(d, tripLengthDays) : undefined;
      const result = await fetchCorridorDate({
        apiKey,
        origins: job.origins,
        destinations: job.destinations,
        outboundDate: d,
        returnDate: retDate,
        tripType,
        stops,
        maxDurationMinutes,
        currency,
      });

      jobCalls += result.callsUsed;
      totalCallsThisRun += result.callsUsed;
      fetchedBase.push(...result.itineraries);
      allWarnings.push(...result.warnings);
      if (
        result.insights &&
        (!bestInsights ||
          (result.insights.lowestPrice ?? Infinity) < (bestInsights.lowestPrice ?? Infinity))
      ) {
        bestInsights = result.insights;
      }
      console.log(`  ${d}: ${result.itineraries.length} itineraries (${result.callsUsed} call)`);
    }

    const mergedDates = mergeDatesMode && existing?.searchedDates
      ? Array.from(new Set([...existing.searchedDates, ...dates])).sort()
      : dates;

    const existingNonOverlapping =
      mergeDatesMode && existing?.itineraries
        ? existing.itineraries.filter(
            (i) => !i.isNextDayDeparture && !dates.includes(i.searchDate)
          )
        : [];

    const combinedBase = pruneForMobile([...existingNonOverlapping, ...fetchedBase]);
    const wrapClones = buildWrapAroundClones(combinedBase, mergedDates);

    corridors[job.key] = {
      origins: job.origins,
      destinations: job.destinations,
      searchedDates: mergedDates,
      tripType,
      tripLengthDays: tripType === "round_trip" ? tripLengthDays : undefined,
      stops,
      maxDurationMinutes,
      currency,
      itineraries: [...combinedBase, ...wrapClones],
      priceInsights: bestInsights,
      warnings: Array.from(new Set(allWarnings)),
      apiCallsUsed: jobCalls,
      fetchedAt: new Date().toISOString(),
    };
  }

  const postAccount = await fetchSerpApiAccount(apiKey);

  const snapshot = {
    version: 1,
    updatedAt: new Date().toISOString(),
    usdToInrRate: 85.0,
    monthlyLimit,
    callsUsedLastRun: totalCallsThisRun,
    account: postAccount,
    corridors,
  };

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(snapshot));
  const kb = Math.round(fs.statSync(OUTPUT_PATH).size / 1024);
  console.log(
    `Saved compact live snapshot to ${OUTPUT_PATH} (${kb} KB, ${totalCallsThisRun} API calls used; ${postAccount.totalSearchesLeft}/${postAccount.searchesPerMonth} remaining).`
  );
}

main().catch((err) => {
  console.error("Live flight fetch failed:", err);
  process.exit(1);
});
