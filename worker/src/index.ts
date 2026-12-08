/**
 * Corridor Live Flights Cloudflare Worker
 *
 * Secure serverless proxy between Corridor (GitHub Pages) and SerpApi Google Flights.
 * - Keeps SERPAPI_API_KEY encrypted server-side (supports optional per-searcher x-serpapi-key header)
 * - Batches >7 airports automatically into minimal 7-airport calls
 * - Searches multi-date (-m / +n) windows in parallel with 45-minute Cloudflare Edge caching per date
 * - Handles midnight wrap-around departures (23:00-04:00) cleanly with minimal API calls
 * - Supports on-demand round-trip return leg lookups via departure_token
 * - Exposes 0-credit /api/account live quota balance endpoint
 */

interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}

export interface Env {
  SERPAPI_API_KEY?: string;
  SERPAPI_MONTHLY_LIMIT?: string;
  ALLOWED_ORIGINS?: string;
  CORRIDOR_FEEDBACK?: KVNamespaceLike;
}

const SERPAPI_SEARCH_URL = "https://serpapi.com/search.json";
const SERPAPI_ACCOUNT_URL = "https://serpapi.com/account.json";
const CACHE_TTL_SECONDS = 45 * 60; // 45 minutes
const MAX_AIRPORTS_PER_CALL = 7;
const MAX_DATES_PER_SEARCH = 7;
const FEEDBACK_KV_KEY = "pins:v1";
const MAX_FEEDBACK_PINS = 250;

interface DepartureWindow {
  enabled: boolean;
  startHour: number;
  endHour: number;
  includeNextDayEarlyMorning: boolean;
}

interface SearchPayload {
  origins: string[];
  destinations: string[];
  outboundDates: string[];
  tripLengthDays?: number;
  tripType: "one_way" | "round_trip";
  stops: 0 | 1 | 2;
  maxDurationMinutes: number | null;
  layoverMinMinutes: number | null;
  layoverMaxMinutes: number | null;
  departureWindow: DepartureWindow;
  excludeConnections: string[];
  includeAirlines: string[];
  excludeAirlines: string[];
  travelClass: 1 | 2 | 3 | 4;
  carryOnBags: number;
  currency: "USD" | "INR";
}

interface ReturnPayload {
  departureToken: string;
  originCode: string;
  destinationCode: string;
  outboundDate: string;
  returnDate: string;
  travelClass: 1 | 2 | 3 | 4;
  currency: "USD" | "INR";
  carryOnBags: number;
  stops: 0 | 1 | 2;
  maxDurationMinutes: number | null;
  excludeConnections: string[];
}

function corsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get("Origin") ?? "";
  const allowed = (env.ALLOWED_ORIGINS ?? "https://chaverick.github.io,http://localhost:3000")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const matchedOrigin = allowed.includes(origin) ? origin : allowed[0] ?? "*";
  return {
    "Access-Control-Allow-Origin": matchedOrigin,
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, x-serpapi-key",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function jsonResponse(
  body: unknown,
  status: number,
  request: Request,
  env: Env
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(request, env),
    },
  });
}

function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function diffDays(startIso: string, endIso: string): number {
  const [sy, sm, sd] = startIso.split("-").map(Number);
  const [ey, em, ed] = endIso.split("-").map(Number);
  return Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / 86400000);
}

function chunkArray<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function normalizeIataList(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input) {
    const code = String(raw ?? "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z]/g, "");
    if (code.length === 3 && !seen.has(code)) {
      seen.add(code);
      out.push(code);
    }
  }
  return out;
}

function normalizeAirlineList(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input) {
    const clean = String(raw ?? "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_]/g, "");
    if (clean.length >= 2 && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

function splitDateTime(raw: string | undefined, fallbackDate: string) {
  if (!raw) return { date: fallbackDate, time: "00:00" };
  const m = raw.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{1,2}:\d{2})/);
  if (!m) return { date: fallbackDate, time: "00:00" };
  const [h, min] = m[2].split(":");
  return { date: m[1], time: `${h.padStart(2, "0")}:${min}` };
}

function extractAirlineCode(flightNumber: string | undefined): string {
  if (!flightNumber) return "";
  const m = flightNumber.trim().match(/^([A-Z0-9]{2})\b/i);
  return m ? m[1].toUpperCase() : "";
}

function resolveApiKey(request: Request, env: Env): {
  apiKey: string | null;
  source: "personal" | "server" | null;
  serverKeyConfigured: boolean;
} {
  const serverKey = env.SERPAPI_API_KEY?.trim() || null;
  const personalKey = request.headers.get("x-serpapi-key")?.trim() || null;
  if (personalKey && personalKey.length > 8) {
    return { apiKey: personalKey, source: "personal", serverKeyConfigured: Boolean(serverKey) };
  }
  if (serverKey) {
    return { apiKey: serverKey, source: "server", serverKeyConfigured: true };
  }
  return { apiKey: null, source: null, serverKeyConfigured: false };
}

async function fetchSerpAccount(apiKey: string, source: "personal" | "server") {
  const res = await fetch(`${SERPAPI_ACCOUNT_URL}?api_key=${encodeURIComponent(apiKey)}`);
  const data = (await res.json()) as Record<string, unknown>;
  if (!res.ok || data.error) {
    throw new Error(String(data.error ?? `Account check failed (${res.status})`));
  }
  return {
    planName: String(data.plan_name ?? "Free Plan"),
    searchesPerMonth: Number(data.searches_per_month ?? 250),
    thisMonthUsage: Number(data.this_month_usage ?? 0),
    planSearchesLeft: Number(data.plan_searches_left ?? 0),
    totalSearchesLeft: Number(data.total_searches_left ?? 0),
    source,
  };
}

interface NormalizedItinerary {
  id: string;
  searchDate: string;
  returnDate?: string;
  originCode: string;
  destinationCode: string;
  departureDate: string;
  departureTime: string;
  arrivalDate: string;
  arrivalTime: string;
  arrivalDayOffset: number;
  totalDurationMinutes: number;
  stops: number;
  airlines: string[];
  flightNumbers: string[];
  legs: Array<{
    departureAirportCode: string;
    departureAirportName: string;
    departureTime: string;
    arrivalAirportCode: string;
    arrivalAirportName: string;
    arrivalTime: string;
    durationMinutes: number;
    airline: string;
    airlineCode: string;
    flightNumber: string;
    airplane?: string;
    legroom?: string;
    overnight?: boolean;
  }>;
  layovers: Array<{
    airportCode: string;
    airportName: string;
    durationMinutes: number;
    overnight?: boolean;
  }>;
  price: number;
  currency: "USD" | "INR";
  priceLevel: "low" | "typical" | "high" | null;
  carbonEmissionsKg?: number;
  isBestFlight?: boolean;
  isNextDayDeparture?: boolean;
  departureToken?: string;
  googleFlightsUrl?: string;
}

interface PriceInsights {
  lowestPrice?: number;
  priceLevel?: "low" | "typical" | "high" | null;
  typicalPriceRange?: [number, number];
}

function normalizeItinerary(
  raw: Record<string, unknown>,
  opts: {
    currency: "USD" | "INR";
    searchDate: string;
    actualDate: string;
    returnDate?: string;
    isBestFlight: boolean;
    isNextDayDeparture: boolean;
    insights: PriceInsights | null;
    googleUrl?: string;
  }
): NormalizedItinerary | null {
  const rawLegs = (raw.flights as Array<Record<string, unknown>>) ?? [];
  if (rawLegs.length === 0) return null;
  const price = typeof raw.price === "number" ? raw.price : 0;
  if (price <= 0) return null;

  const legs = rawLegs.map((leg) => {
    const depAirport = (leg.departure_airport as Record<string, string>) ?? {};
    const arrAirport = (leg.arrival_airport as Record<string, string>) ?? {};
    const fn = String(leg.flight_number ?? "");
    return {
      departureAirportCode: (depAirport.id ?? "").toUpperCase(),
      departureAirportName: depAirport.name ?? "",
      departureTime: depAirport.time ?? `${opts.actualDate} 00:00`,
      arrivalAirportCode: (arrAirport.id ?? "").toUpperCase(),
      arrivalAirportName: arrAirport.name ?? "",
      arrivalTime: arrAirport.time ?? `${opts.actualDate} 00:00`,
      durationMinutes: Number(leg.duration ?? 0),
      airline: String(leg.airline ?? "Airline"),
      airlineCode: extractAirlineCode(fn),
      flightNumber: fn,
      airplane: leg.airplane ? String(leg.airplane) : undefined,
      legroom: leg.legroom ? String(leg.legroom) : undefined,
      overnight: Boolean(leg.overnight) || undefined,
    };
  });

  const firstLeg = legs[0];
  const lastLeg = legs[legs.length - 1];
  const dep = splitDateTime(firstLeg.departureTime, opts.actualDate);
  const arr = splitDateTime(lastLeg.arrivalTime, dep.date);
  const arrivalDayOffset = Math.max(0, diffDays(dep.date, arr.date));

  const layovers = ((raw.layovers as Array<Record<string, unknown>>) ?? []).map((l) => ({
    airportCode: String(l.id ?? "").toUpperCase(),
    airportName: String(l.name ?? ""),
    durationMinutes: Number(l.duration ?? 0),
    overnight: Boolean(l.overnight) || undefined,
  }));

  const airlines = Array.from(new Set(legs.map((l) => l.airline).filter(Boolean)));
  const flightNumbers = legs.map((l) => l.flightNumber).filter(Boolean);
  const totalDurationMinutes =
    typeof raw.total_duration === "number"
      ? raw.total_duration
      : legs.reduce((s, l) => s + l.durationMinutes, 0) +
        layovers.reduce((s, l) => s + l.durationMinutes, 0);

  let priceLevel: "low" | "typical" | "high" | null = opts.insights?.priceLevel ?? null;
  if (opts.insights?.typicalPriceRange) {
    const [lo, hi] = opts.insights.typicalPriceRange;
    priceLevel = price <= lo ? "low" : price >= hi ? "high" : "typical";
  }

  const carbon = raw.carbon_emissions as Record<string, number> | undefined;
  const id = [
    opts.searchDate,
    opts.isNextDayDeparture ? "nd" : "d0",
    firstLeg.departureAirportCode,
    lastLeg.arrivalAirportCode,
    dep.date,
    dep.time,
    flightNumbers.join("-"),
    price,
  ].join("|");

  return {
    id,
    searchDate: opts.searchDate,
    returnDate: opts.returnDate,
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
    currency: opts.currency,
    priceLevel,
    carbonEmissionsKg: carbon?.this_flight ? Math.round(carbon.this_flight / 1000) : undefined,
    isBestFlight: opts.isBestFlight,
    isNextDayDeparture: opts.isNextDayDeparture,
    departureToken: raw.departure_token ? String(raw.departure_token) : undefined,
    googleFlightsUrl: opts.googleUrl,
  };
}

function applyRelativePriceLevels(items: NormalizedItinerary[]): NormalizedItinerary[] {
  const prices = items
    .map((f) => f.price)
    .filter((p) => p > 0)
    .sort((a, b) => a - b);
  if (prices.length < 5) return items;
  const lowCutoff = prices[Math.floor(prices.length * 0.2)];
  const highCutoff = prices[Math.floor(prices.length * 0.8)];
  return items.map((item) => {
    if (item.priceLevel) return item;
    return {
      ...item,
      priceLevel:
        item.price <= lowCutoff ? "low" : item.price >= highCutoff ? "high" : "typical",
    };
  });
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function callSerpApiWithEdgeCache(
  paramsObj: Record<string, string>,
  apiKey: string,
  cachePrefix: string
): Promise<{ data: Record<string, unknown>; cached: boolean }> {
  // Build deterministic cache key WITHOUT the secret api_key
  const sortedEntries = Object.entries(paramsObj).sort(([a], [b]) => a.localeCompare(b));
  const hash = await sha256Hex(`${cachePrefix}:${JSON.stringify(sortedEntries)}`);
  const cacheUrl = new Request(`https://corridor-cache.internal/${cachePrefix}/${hash}`);
  const cache = caches.default;

  const cachedRes = await cache.match(cacheUrl);
  if (cachedRes) {
    const data = (await cachedRes.json()) as Record<string, unknown>;
    return { data, cached: true };
  }

  const query = new URLSearchParams({ ...paramsObj, api_key: apiKey });
  let lastData: Record<string, unknown> = {};
  let lastStatus = 500;

  // Retry once on transient empty Google Flights response (SerpApi does not charge for errors)
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await fetch(`${SERPAPI_SEARCH_URL}?${query.toString()}`, {
      headers: { Accept: "application/json" },
    });
    lastStatus = res.status;
    lastData = (await res.json()) as Record<string, unknown>;
    if (res.ok && !lastData.error) {
      const toCache = new Response(JSON.stringify(lastData), {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": `public, max-age=${CACHE_TTL_SECONDS}`,
        },
      });
      await cache.put(cacheUrl, toCache);
      return { data: lastData, cached: false };
    }
    const errMsg = String(lastData.error ?? "");
    // Only retry transient empty responses, never auth or quota errors
    if (attempt < 2 && errMsg.toLowerCase().includes("hasn't returned any results")) {
      await new Promise((r) => setTimeout(r, 1200));
      continue;
    }
    break;
  }

  throw new Error(String(lastData.error ?? `SerpApi request failed (HTTP ${lastStatus})`));
}

async function handleSearch(payload: SearchPayload, apiKey: string, source: "personal" | "server", env: Env) {
  const origins = normalizeIataList(payload.origins);
  const destinations = normalizeIataList(payload.destinations);
  if (origins.length === 0 || destinations.length === 0) {
    return { status: 400, body: { error: "Select at least one origin and one destination airport." } };
  }

  const validDates = Array.from(
    new Set(
      (payload.outboundDates ?? []).filter(
        (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)
      )
    )
  )
    .sort()
    .slice(0, MAX_DATES_PER_SEARCH);

  if (validDates.length === 0) {
    return { status: 400, body: { error: "Please pick at least one valid departure date." } };
  }

  const tripType = payload.tripType === "round_trip" ? "round_trip" : "one_way";
  const tripLengthDays = Math.max(1, Math.round(Number(payload.tripLengthDays ?? 14)));
  const stops = payload.stops === 1 || payload.stops === 2 ? payload.stops : 0;
  const maxDurationMinutes =
    typeof payload.maxDurationMinutes === "number" && payload.maxDurationMinutes > 0
      ? Math.round(payload.maxDurationMinutes)
      : null;
  const layoverMinMinutes =
    typeof payload.layoverMinMinutes === "number" && payload.layoverMinMinutes >= 0
      ? Math.round(payload.layoverMinMinutes)
      : null;
  const layoverMaxMinutes =
    typeof payload.layoverMaxMinutes === "number" && payload.layoverMaxMinutes > 0
      ? Math.round(payload.layoverMaxMinutes)
      : null;
  const excludeConnections = normalizeIataList(payload.excludeConnections);
  const includeAirlines = normalizeAirlineList(payload.includeAirlines);
  const excludeAirlines = includeAirlines.length > 0 ? [] : normalizeAirlineList(payload.excludeAirlines);
  const travelClass = [1, 2, 3, 4].includes(payload.travelClass) ? payload.travelClass : 1;
  const carryOnBags = payload.carryOnBags ? Math.min(2, Math.max(0, payload.carryOnBags)) : 0;
  const currency: "USD" | "INR" = payload.currency === "INR" ? "INR" : "USD";

  const win = payload.departureWindow ?? {
    enabled: false,
    startHour: 0,
    endHour: 23,
    includeNextDayEarlyMorning: false,
  };
  const wrapAround = win.enabled && win.startHour > win.endHour;
  const includeNextDay = wrapAround && win.includeNextDayEarlyMorning;

  // Enforce monthly cap for server key via free 0-credit account check
  const serverLimit = Math.max(1, Number(env.SERPAPI_MONTHLY_LIMIT ?? 250));
  if (source === "server") {
    try {
      const acct = await fetchSerpAccount(apiKey, "server");
      if (acct.thisMonthUsage >= serverLimit || acct.totalSearchesLeft <= 0) {
        return {
          status: 429,
          body: {
            code: "QUOTA_REACHED",
            error: `Monthly SerpApi limit reached (${acct.thisMonthUsage}/${serverLimit} used). Add your own free SerpApi key in Quota settings to keep searching.`,
          },
        };
      }
    } catch {
      // Allow call to proceed if account check temporarily fails
    }
  }

  const originChunks = chunkArray(origins, MAX_AIRPORTS_PER_CALL);
  const destChunks = chunkArray(destinations, MAX_AIRPORTS_PER_CALL);
  const dateSet = new Set(validDates);

  interface BatchJob {
    origins: string[];
    destinations: string[];
    searchDate: string;
    queryDate: string;
    returnDate?: string;
    isNextDay: boolean;
    outboundTimes?: string;
  }

  const jobs: BatchJob[] = [];
  for (const d of validDates) {
    const retDate = tripType === "round_trip" ? addDays(d, tripLengthDays) : undefined;
    for (const oChunk of originChunks) {
      for (const dChunk of destChunks) {
        jobs.push({
          origins: oChunk,
          destinations: dChunk,
          searchDate: d,
          queryDate: d,
          returnDate: retDate,
          isNextDay: false,
        });

        // For midnight wrap-around: if date+1 is NOT already in our consecutive dates (or if round-trip),
        // fetch an explicit next-day 00:00-endHour batch; otherwise reuse date+1's early-AM flights for 0 extra calls!
        if (includeNextDay) {
          const nextDay = addDays(d, 1);
          const alreadyFetchingNextDay = tripType === "one_way" && dateSet.has(nextDay);
          if (!alreadyFetchingNextDay) {
            const endHour = Math.min(23, Math.max(1, win.endHour));
            jobs.push({
              origins: oChunk,
              destinations: dChunk,
              searchDate: d,
              queryDate: nextDay,
              returnDate: retDate,
              isNextDay: true,
              outboundTimes: `0,${endHour}`,
            });
          }
        }
      }
    }
  }

  async function executeBatchJob(job: BatchJob): Promise<{
    job: BatchJob;
    data: Record<string, unknown>;
    cached: boolean;
  }[]> {
    const buildParams = (
      oList: string[],
      dList: string[],
      opts?: { dropBags?: boolean; dropTimes?: boolean }
    ): Record<string, string> => {
      const p: Record<string, string> = {
        engine: "google_flights",
        departure_id: oList.join(","),
        arrival_id: dList.join(","),
        outbound_date: job.queryDate,
        type: tripType === "round_trip" ? "1" : "2",
        travel_class: String(travelClass),
        currency,
        hl: "en",
        gl: currency === "INR" ? "in" : "us",
        show_hidden: "true",
      };
      if (job.returnDate) p.return_date = job.returnDate;
      if (stops > 0) p.stops = String(stops);
      if (maxDurationMinutes) p.max_duration = String(maxDurationMinutes);
      if (layoverMinMinutes !== null || layoverMaxMinutes !== null) {
        p.layover_duration = `${layoverMinMinutes ?? 30},${layoverMaxMinutes ?? 1440}`;
      }
      if (excludeConnections.length > 0) p.exclude_conns = excludeConnections.join(",");
      if (includeAirlines.length > 0) p.include_airlines = includeAirlines.join(",");
      else if (excludeAirlines.length > 0) p.exclude_airlines = excludeAirlines.join(",");
      if (carryOnBags > 0 && !opts?.dropBags) p.bags = String(carryOnBags);
      if (job.outboundTimes && !opts?.dropTimes) p.outbound_times = job.outboundTimes;
      return p;
    };

    try {
      const { data, cached } = await callSerpApiWithEdgeCache(
        buildParams(job.origins, job.destinations),
        apiKey,
        "gf-search"
      );
      return [{ job, data, cached }];
    } catch (firstErr) {
      const msg = firstErr instanceof Error ? firstErr.message : "";
      const isEmptyResult = msg.toLowerCase().includes("hasn't returned any results");
      if (!isEmptyResult) throw firstErr;

      // Fallback 1: If bags=1 or outbound_times was set, retry once without them (failed empty calls cost 0 SerpApi credits)
      if (carryOnBags > 0 || job.outboundTimes) {
        try {
          const { data, cached } = await callSerpApiWithEdgeCache(
            buildParams(job.origins, job.destinations, { dropBags: true, dropTimes: true }),
            apiKey,
            "gf-search"
          );
          return [{ job, data, cached }];
        } catch {
          // Continue to split fallback below
        }
      }

      // Fallback 2: Google Flights occasionally fails on dense 4-7 airport multi-hub queries
      // (either many origins like India→NYC or many destinations like NYC→India).
      // Automatically split the denser side into 2 smaller chunks and merge results cleanly.
      const splitOrigins = job.origins.length >= 4 && job.origins.length >= job.destinations.length;
      const splitDests = !splitOrigins && job.destinations.length >= 4;
      if (splitOrigins || splitDests) {
        const subJobs: BatchJob[] = splitOrigins
          ? (() => {
              const mid = Math.ceil(job.origins.length / 2);
              return [
                { ...job, origins: job.origins.slice(0, mid) },
                { ...job, origins: job.origins.slice(mid) },
              ];
            })()
          : (() => {
              const mid = Math.ceil(job.destinations.length / 2);
              return [
                { ...job, destinations: job.destinations.slice(0, mid) },
                { ...job, destinations: job.destinations.slice(mid) },
              ];
            })();

        const subOutcomes = await Promise.allSettled(
          subJobs.map(async (subJob) => {
            const { data, cached } = await callSerpApiWithEdgeCache(
              buildParams(subJob.origins, subJob.destinations, { dropBags: true }),
              apiKey,
              "gf-search"
            );
            return { job: subJob, data, cached };
          })
        );
        const succeeded = subOutcomes
          .filter(
            (r): r is PromiseFulfilledResult<{ job: BatchJob; data: Record<string, unknown>; cached: boolean }> =>
              r.status === "fulfilled"
          )
          .map((r) => r.value);
        if (succeeded.length > 0) return succeeded;
      }

      throw firstErr;
    }
  }

  const results = await Promise.allSettled(jobs.map((job) => executeBatchJob(job)));

  const allItineraries: NormalizedItinerary[] = [];
  const warnings: string[] = [];
  const fatalErrors: string[] = [];
  let mergedInsights: PriceInsights | null = null;
  let apiCallsUsed = 0;
  let cachedBatches = 0;

  for (const outcome of results) {
    if (outcome.status === "rejected") {
      const msg = outcome.reason instanceof Error ? outcome.reason.message : "Search batch failed";
      fatalErrors.push(msg);
      continue;
    }

    for (const { job, data, cached } of outcome.value) {
      if (cached) cachedBatches += 1;
      else apiCallsUsed += 1;

      const rawIns = data.price_insights as Record<string, unknown> | undefined;
      const insights: PriceInsights | null = rawIns
        ? {
            lowestPrice: typeof rawIns.lowest_price === "number" ? rawIns.lowest_price : undefined,
            priceLevel:
              rawIns.price_level === "low" ||
              rawIns.price_level === "typical" ||
              rawIns.price_level === "high"
                ? rawIns.price_level
                : null,
            typicalPriceRange: Array.isArray(rawIns.typical_price_range)
              ? (rawIns.typical_price_range as [number, number])
              : undefined,
          }
        : null;

      if (insights && !job.isNextDay) {
        if (
          !mergedInsights ||
          (insights.lowestPrice &&
            (!mergedInsights.lowestPrice || insights.lowestPrice < mergedInsights.lowestPrice))
        ) {
          mergedInsights = insights;
        }
      }

      const meta = data.search_metadata as Record<string, string> | undefined;
      const gUrl = meta?.google_flights_url;

      for (const raw of (data.best_flights as Array<Record<string, unknown>>) ?? []) {
        const norm = normalizeItinerary(raw, {
          currency,
          searchDate: job.searchDate,
          actualDate: job.queryDate,
          returnDate: job.returnDate,
          isBestFlight: true,
          isNextDayDeparture: job.isNextDay,
          insights,
          googleUrl: gUrl,
        });
        if (norm) allItineraries.push(norm);
      }

      for (const raw of (data.other_flights as Array<Record<string, unknown>>) ?? []) {
        const norm = normalizeItinerary(raw, {
          currency,
          searchDate: job.searchDate,
          actualDate: job.queryDate,
          returnDate: job.returnDate,
          isBestFlight: false,
          isNextDayDeparture: job.isNextDay,
          insights,
          googleUrl: gUrl,
        });
        if (norm) allItineraries.push(norm);
      }
    }
  }

  // Zero-extra-call consecutive-date early-morning linking when one-way + wrap-around enabled
  if (includeNextDay && tripType === "one_way" && validDates.length > 1) {
    const endHour = Math.min(23, Math.max(1, win.endHour));
    const clones: NormalizedItinerary[] = [];
    for (const item of allItineraries) {
      if (item.isNextDayDeparture) continue;
      const prevDate = addDays(item.searchDate, -1);
      if (!dateSet.has(prevDate)) continue;
      const depHour = Number(item.departureTime.split(":")[0] ?? 99);
      if (depHour >= 0 && depHour <= endHour) {
        clones.push({
          ...item,
          id: `${item.id}|wrap-${prevDate}`,
          searchDate: prevDate,
          isNextDayDeparture: true,
        });
      }
    }
    allItineraries.push(...clones);
  }

  const seen = new Set<string>();
  const deduped: NormalizedItinerary[] = [];
  for (const item of allItineraries) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      deduped.push(item);
    }
  }

  if (deduped.length === 0 && fatalErrors.length > 0 && cachedBatches === 0) {
    const first = fatalErrors[0];
    const friendly = first.toLowerCase().includes("hasn't returned any results")
      ? "Google Flights returned no flights matching these exact constraints. Try setting Stops to 'Any stops' (especially for smaller airports like Chandigarh/Amritsar), raising Max trip to 36h, or choosing a different date."
      : first;
    return { status: 404, body: { error: friendly } };
  }
  if (fatalErrors.length > 0) {
    const cleaned = fatalErrors.map((e) =>
      e.toLowerCase().includes("hasn't returned any results")
        ? "Some smaller airport/date batches returned no matching flights under current stop/duration limits."
        : e
    );
    warnings.push(...Array.from(new Set(cleaned)));
  }

  const finalItins = applyRelativePriceLevels(deduped);

  let account = null;
  try {
    account = await fetchSerpAccount(apiKey, source);
  } catch {
    account = null;
  }

  return {
    status: 200,
    body: {
      itineraries: finalItins,
      searchedDates: validDates,
      cachedBatches,
      apiCallsUsed,
      batchesRun: jobs.length,
      priceInsights: mergedInsights,
      warnings,
      account,
      searchedAt: new Date().toISOString(),
    },
  };
}

async function handleReturns(payload: ReturnPayload, apiKey: string, source: "personal" | "server") {
  if (!payload.departureToken || !payload.returnDate) {
    return { status: 400, body: { error: "Missing departure_token or return_date." } };
  }

  const params: Record<string, string> = {
    engine: "google_flights",
    departure_id: payload.originCode,
    arrival_id: payload.destinationCode,
    outbound_date: payload.outboundDate,
    return_date: payload.returnDate,
    type: "1",
    departure_token: payload.departureToken,
    travel_class: String(payload.travelClass || 1),
    currency: payload.currency === "INR" ? "INR" : "USD",
    hl: "en",
    gl: payload.currency === "INR" ? "in" : "us",
    show_hidden: "true",
  };
  if (payload.stops > 0) params.stops = String(payload.stops);
  if (payload.maxDurationMinutes && payload.maxDurationMinutes > 0) {
    params.max_duration = String(payload.maxDurationMinutes);
  }
  if (payload.excludeConnections?.length > 0) {
    params.exclude_conns = payload.excludeConnections.join(",");
  }
  if (payload.carryOnBags > 0) params.bags = String(payload.carryOnBags);

  const { data, cached } = await callSerpApiWithEdgeCache(params, apiKey, "gf-returns");
  const meta = data.search_metadata as Record<string, string> | undefined;
  const gUrl = meta?.google_flights_url;

  const returns: NormalizedItinerary[] = [];
  for (const raw of (data.best_flights as Array<Record<string, unknown>>) ?? []) {
    const norm = normalizeItinerary(raw, {
      currency: payload.currency === "INR" ? "INR" : "USD",
      searchDate: payload.returnDate,
      actualDate: payload.returnDate,
      isBestFlight: true,
      isNextDayDeparture: false,
      insights: null,
      googleUrl: gUrl,
    });
    if (norm) returns.push(norm);
  }
  for (const raw of (data.other_flights as Array<Record<string, unknown>>) ?? []) {
    const norm = normalizeItinerary(raw, {
      currency: payload.currency === "INR" ? "INR" : "USD",
      searchDate: payload.returnDate,
      actualDate: payload.returnDate,
      isBestFlight: false,
      isNextDayDeparture: false,
      insights: null,
      googleUrl: gUrl,
    });
    if (norm) returns.push(norm);
  }

  let account = null;
  try {
    account = await fetchSerpAccount(apiKey, source);
  } catch {
    account = null;
  }

  return {
    status: 200,
    body: {
      returns,
      cached,
      apiCallsUsed: cached ? 0 : 1,
      account,
    },
  };
}

interface FeedbackPinRecord {
  id: string;
  createdAt: string;
  author: string;
  category: "bug" | "idea" | "route" | "ux";
  comment: string;
  status: "open" | "resolved";
  anchor: {
    type: "element" | "page";
    selector?: string;
    regionLabel: string;
    elementSnippet?: string;
    relX?: number;
    relY?: number;
    docXPercent: number;
    docY: number;
    viewportWidth: number;
    viewportHeight: number;
  };
  searchContext?: {
    route?: string;
    date?: string;
    stops?: string;
    resultsCount?: number;
  };
  pageUrl?: string;
  theme?: "light" | "dark";
}

function cleanText(val: unknown, maxLen: number): string {
  if (typeof val !== "string") return "";
  return val.replace(/\r\n/g, "\n").trim().slice(0, maxLen);
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

async function loadFeedbackPins(env: Env): Promise<FeedbackPinRecord[]> {
  if (!env.CORRIDOR_FEEDBACK) return [];
  const raw = await env.CORRIDOR_FEEDBACK.get(FEEDBACK_KV_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FeedbackPinRecord[]) : [];
  } catch {
    return [];
  }
}

async function saveFeedbackPins(env: Env, pins: FeedbackPinRecord[]): Promise<void> {
  if (!env.CORRIDOR_FEEDBACK) {
    throw new Error("Feedback storage is not configured.");
  }
  await env.CORRIDOR_FEEDBACK.put(
    FEEDBACK_KV_KEY,
    JSON.stringify(pins.slice(0, MAX_FEEDBACK_PINS))
  );
}

function feedbackJsonResponse(
  body: unknown,
  status: number,
  request: Request,
  env: Env
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...corsHeaders(request, env),
    },
  });
}

async function handleFeedback(request: Request, url: URL, env: Env): Promise<Response> {
  if (!env.CORRIDOR_FEEDBACK) {
    return feedbackJsonResponse(
      { ok: false, error: "Feedback KV storage is not configured." },
      503,
      request,
      env
    );
  }

  if (request.method === "GET") {
    const pins = await loadFeedbackPins(env);
    return feedbackJsonResponse({ ok: true, pins }, 200, request, env);
  }

  if (request.method === "POST") {
    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return feedbackJsonResponse({ ok: false, error: "Invalid JSON payload." }, 400, request, env);
    }

    const comment = cleanText(body.comment, 2000);
    if (!comment) {
      return feedbackJsonResponse(
        { ok: false, error: "Please write a feedback comment before posting." },
        400,
        request,
        env
      );
    }

    const author = cleanText(body.author, 60) || "Anonymous";
    const rawCat = String(body.category ?? "idea");
    const category: FeedbackPinRecord["category"] =
      rawCat === "bug" || rawCat === "route" || rawCat === "ux" ? rawCat : "idea";

    const rawAnchor = (body.anchor as Record<string, unknown> | undefined) ?? {};
    const anchorType = rawAnchor.type === "element" ? "element" : "page";
    const anchor: FeedbackPinRecord["anchor"] = {
      type: anchorType,
      selector: cleanText(rawAnchor.selector, 220) || undefined,
      regionLabel: cleanText(rawAnchor.regionLabel, 120) || "Page",
      elementSnippet: cleanText(rawAnchor.elementSnippet, 140) || undefined,
      relX:
        rawAnchor.relX !== undefined
          ? clampNum(rawAnchor.relX, 0, 1, 0.5)
          : undefined,
      relY:
        rawAnchor.relY !== undefined
          ? clampNum(rawAnchor.relY, 0, 1, 0.5)
          : undefined,
      docXPercent: clampNum(rawAnchor.docXPercent, 0, 100, 50),
      docY: Math.round(clampNum(rawAnchor.docY, 0, 50000, 120)),
      viewportWidth: Math.round(clampNum(rawAnchor.viewportWidth, 200, 8000, 1280)),
      viewportHeight: Math.round(clampNum(rawAnchor.viewportHeight, 200, 8000, 800)),
    };

    const rawCtx = body.searchContext as Record<string, unknown> | undefined;
    const searchContext = rawCtx
      ? {
          route: cleanText(rawCtx.route, 140) || undefined,
          date: cleanText(rawCtx.date, 80) || undefined,
          stops: cleanText(rawCtx.stops, 40) || undefined,
          resultsCount:
            typeof rawCtx.resultsCount === "number" && Number.isFinite(rawCtx.resultsCount)
              ? Math.max(0, Math.round(rawCtx.resultsCount))
              : undefined,
        }
      : undefined;

    const pin: FeedbackPinRecord = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      author,
      category,
      comment,
      status: "open",
      anchor,
      searchContext,
      pageUrl: cleanText(body.pageUrl, 240) || undefined,
      theme: body.theme === "dark" ? "dark" : "light",
    };

    const existing = await loadFeedbackPins(env);
    const updated = [pin, ...existing].slice(0, MAX_FEEDBACK_PINS);
    await saveFeedbackPins(env, updated);
    return feedbackJsonResponse({ ok: true, pin }, 201, request, env);
  }

  if (request.method === "PATCH") {
    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return feedbackJsonResponse({ ok: false, error: "Invalid JSON payload." }, 400, request, env);
    }

    const id = cleanText(body.id, 80);
    const nextStatus = body.status === "resolved" ? "resolved" : body.status === "open" ? "open" : null;
    if (!id || !nextStatus) {
      return feedbackJsonResponse({ ok: false, error: "Valid id and status required." }, 400, request, env);
    }

    const existing = await loadFeedbackPins(env);
    let updatedPin: FeedbackPinRecord | null = null;
    const next = existing.map((p) => {
      if (p.id !== id) return p;
      updatedPin = { ...p, status: nextStatus };
      return updatedPin;
    });

    if (!updatedPin) {
      return feedbackJsonResponse({ ok: false, error: "Feedback pin not found." }, 404, request, env);
    }
    await saveFeedbackPins(env, next);
    return feedbackJsonResponse({ ok: true, pin: updatedPin }, 200, request, env);
  }

  if (request.method === "DELETE") {
    const id = cleanText(url.searchParams.get("id"), 80);
    if (!id) {
      return feedbackJsonResponse({ ok: false, error: "Pin id required." }, 400, request, env);
    }
    const existing = await loadFeedbackPins(env);
    const next = existing.filter((p) => p.id !== id);
    if (next.length === existing.length) {
      return feedbackJsonResponse({ ok: false, error: "Feedback pin not found." }, 404, request, env);
    }
    await saveFeedbackPins(env, next);
    return feedbackJsonResponse({ ok: true }, 200, request, env);
  }

  return feedbackJsonResponse({ ok: false, error: "Method not allowed." }, 405, request, env);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }

    const url = new URL(request.url);

    // Pin-to-page visual feedback endpoints (0 SerpApi credits, Cloudflare KV backed)
    if (url.pathname === "/api/feedback") {
      try {
        return await handleFeedback(request, url, env);
      } catch (err) {
        return feedbackJsonResponse(
          { ok: false, error: err instanceof Error ? err.message : "Feedback error" },
          500,
          request,
          env
        );
      }
    }

    const { apiKey, source, serverKeyConfigured } = resolveApiKey(request, env);

    // Health & 0-credit live SerpApi account quota check
    if (request.method === "GET" && (url.pathname === "/api/account" || url.pathname === "/")) {
      const monthlyLimit = Math.max(1, Number(env.SERPAPI_MONTHLY_LIMIT ?? 250));
      if (!apiKey || !source) {
        return jsonResponse(
          { ok: true, serverKeyConfigured, monthlyLimit, account: null },
          200,
          request,
          env
        );
      }
      try {
        const account = await fetchSerpAccount(apiKey, source);
        return jsonResponse(
          { ok: true, serverKeyConfigured, monthlyLimit, account },
          200,
          request,
          env
        );
      } catch (err) {
        return jsonResponse(
          {
            ok: false,
            serverKeyConfigured,
            monthlyLimit,
            accountError: err instanceof Error ? err.message : "Account check failed",
          },
          200,
          request,
          env
        );
      }
    }

    if (request.method === "POST" && url.pathname === "/api/flights") {
      if (!apiKey || !source) {
        return jsonResponse(
          {
            code: "NO_API_KEY",
            error: "No SerpApi key configured on server or in request.",
          },
          401,
          request,
          env
        );
      }

      try {
        const body = (await request.json()) as {
          action?: "search" | "returns";
          payload?: SearchPayload | ReturnPayload;
        };

        if (body.action === "returns") {
          const out = await handleReturns(body.payload as ReturnPayload, apiKey, source);
          return jsonResponse(out.body, out.status, request, env);
        }

        const out = await handleSearch(
          (body.payload ?? body) as SearchPayload,
          apiKey,
          source,
          env
        );
        return jsonResponse(out.body, out.status, request, env);
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : "Unexpected Worker error" },
          500,
          request,
          env
        );
      }
    }

    return jsonResponse({ error: "Not found" }, 404, request, env);
  },
};
