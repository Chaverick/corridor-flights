import { buildExactGoogleFlightsUrl } from "./google-flights-tfs";
import type {
  ClientFilters,
  CurrencyCode,
  DateFlexOption,
  DepartureWindow,
  FlightItinerary,
  SortOption,
  StopsLimit,
  TravelClass,
  TripType,
} from "./types";

export const MAX_AIRPORTS_PER_SERPAPI_CALL = 7;

export function chunkArray<T>(items: T[], size: number): T[][] {
  if (items.length === 0) return [];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export function isWrapAroundWindow(win: DepartureWindow): boolean {
  return win.enabled && win.startHour > win.endHour;
}

export function expandOutboundDates(
  anchorDate: string,
  flex: DateFlexOption
): string[] {
  return expandAsymmetricDates(anchorDate, flex, flex);
}

export function expandAsymmetricDates(
  anchorDate: string,
  minusDays: number,
  plusDays: number
): string[] {
  if (!anchorDate) return [];
  const todayIso = new Date().toISOString().slice(0, 10);
  const m = Math.max(0, Math.min(5, Math.round(minusDays)));
  const n = Math.max(0, Math.min(5, Math.round(plusDays)));
  const dates: string[] = [];
  for (let offset = -m; offset <= n; offset++) {
    const candidate = addDaysToIsoDate(anchorDate, offset);
    if (candidate >= todayIso) {
      dates.push(candidate);
    }
  }
  if (dates.length === 0) {
    dates.push(anchorDate);
  }
  return dates;
}

export interface ApiCallEstimate {
  calls: number;
  dateCount: number;
  callsPerDate: number;
  originBatches: number;
  destinationBatches: number;
  includesNextDayBatch: boolean;
  summary: string;
}

export function estimateApiCalls(
  origins: string[],
  destinations: string[],
  departureWindow: DepartureWindow,
  dateCount = 1
): ApiCallEstimate {
  const originBatches = Math.max(1, Math.ceil(origins.length / MAX_AIRPORTS_PER_SERPAPI_CALL));
  const destinationBatches = Math.max(1, Math.ceil(destinations.length / MAX_AIRPORTS_PER_SERPAPI_CALL));
  const basePerDate = originBatches * destinationBatches;
  const includesNextDayBatch =
    isWrapAroundWindow(departureWindow) && departureWindow.includeNextDayEarlyMorning;

  // When searching consecutive multi-dates WITH next-day early morning enabled,
  // intermediate dates overlap (e.g., Dec 24's next day is Dec 25, which is already queried!),
  // so only the final date needs an extra early-morning call for 1-way!
  // For round-trip each outbound date pairs with a different return date, so each date gets its pair.
  const callsPerDate = includesNextDayBatch ? basePerDate * 2 : basePerDate;
  const totalCalls = callsPerDate * Math.max(1, dateCount);

  const callWord = totalCalls === 1 ? "API call" : "API calls";
  const datePart = dateCount > 1 ? ` across ${dateCount} dates` : "";
  const summary = `${totalCalls} ${callWord} (${origins.length}→${destinations.length} hubs${datePart})`;

  return {
    calls: totalCalls,
    dateCount,
    callsPerDate,
    originBatches,
    destinationBatches,
    includesNextDayBatch,
    summary,
  };
}

export function parseTimeToMinutes(timeStr: string): number {
  const match = timeStr.match(/(\d{1,2}):(\d{2})/);
  if (!match) return 0;
  return parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
}

export function matchesDepartureWindow(
  itinerary: Pick<FlightItinerary, "departureTime" | "isNextDayDeparture">,
  win: DepartureWindow
): boolean {
  if (!win.enabled) {
    return !itinerary.isNextDayDeparture;
  }

  const mins = parseTimeToMinutes(itinerary.departureTime);
  const startMins = win.startHour * 60;
  const endMins = win.endHour * 60;

  if (win.startHour <= win.endHour) {
    if (itinerary.isNextDayDeparture) return false;
    const upper = win.endHour === 23 ? 23 * 60 + 59 : endMins;
    return mins >= startMins && mins <= upper;
  }

  // Wrap-around across midnight (e.g., 23:00 -> 04:00)
  if (itinerary.isNextDayDeparture) {
    return win.includeNextDayEarlyMorning && mins <= endMins;
  }

  return mins >= startMins;
}

export function formatDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

export function formatPrice(amount: number, currency: CurrencyCode): string {
  if (!Number.isFinite(amount) || amount <= 0) return "—";
  if (currency === "INR") {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(Math.round(amount));
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
}

export function formatHourShort(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  return `${String(h).padStart(2, "0")}:00`;
}

export function formatHour12(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  if (h === 0) return "12 AM";
  if (h === 12) return "12 PM";
  if (h < 12) return `${h} AM`;
  return `${h - 12} PM`;
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function diffDaysBetweenIsoDates(startIso: string, endIso: string): number {
  const [sy, sm, sd] = startIso.split("-").map(Number);
  const [ey, em, ed] = endIso.split("-").map(Number);
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  return Math.round((endMs - startMs) / (1000 * 60 * 60 * 24));
}

export function formatDateShort(isoDate: string): string {
  if (!isoDate) return "";
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    weekday: "short",
    timeZone: "UTC",
  });
}

export function getDefaultOutboundDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 21);
  return d.toISOString().slice(0, 10);
}

export function getDefaultReturnDate(outboundDate: string): string {
  return addDaysToIsoDate(outboundDate, 14);
}

export function formatStopsLabel(stops: number): string {
  if (stops === 0) return "Nonstop";
  if (stops === 1) return "1 stop";
  return `${stops} stops`;
}

export function formatTravelClassLabel(travelClass: TravelClass): string {
  switch (travelClass) {
    case 1:
      return "Economy";
    case 2:
      return "Premium Economy";
    case 3:
      return "Business";
    case 4:
      return "First";
  }
}

export function formatStopsLimitLabel(stops: StopsLimit): string {
  switch (stops) {
    case 0:
      return "Any stops";
    case 1:
      return "Nonstop only";
    case 2:
      return "≤1 stop";
  }
}

function toSkyscannerDate(isoDate: string): string {
  const clean = isoDate.replace(/-/g, "");
  return clean.slice(2, 8);
}

function buildSkyscannerTimeWindow(timeStr: string): string {
  const mins = parseTimeToMinutes(timeStr);
  const start = Math.max(0, Math.floor((mins - 45) / 15) * 15);
  const end = Math.min(1439, Math.ceil((mins + 45) / 15) * 15);
  return `${start}-${Math.max(start + 30, end)}`;
}

export function buildSkyscannerUrl(params: {
  origin: string;
  destination: string;
  outboundDate: string;
  returnDate?: string;
  tripType: TripType;
  travelClass: TravelClass;
  stops: StopsLimit;
  currency?: CurrencyCode;
  itinerary?: FlightItinerary;
  returnItinerary?: FlightItinerary;
}): string {
  const origin = params.origin.toLowerCase();
  const dest = params.destination.toLowerCase();
  const outDate = toSkyscannerDate(params.outboundDate);
  const cabinMap: Record<TravelClass, string> = {
    1: "economy",
    2: "premiumeconomy",
    3: "business",
    4: "first",
  };
  const cabin = cabinMap[params.travelClass] ?? "economy";
  const isRoundTrip = params.tripType === "round_trip" && Boolean(params.returnDate);

  const datePath =
    isRoundTrip && params.returnDate
      ? `${outDate}/${toSkyscannerDate(params.returnDate)}`
      : outDate;

  const query = new URLSearchParams({
    adults: "1",
    cabinclass: cabin,
    outboundaltsenabled: "false",
    inboundaltsenabled: "false",
    sortby: "cheapest",
  });

  if (params.currency) {
    query.set("currency", params.currency);
  }

  if (params.itinerary) {
    const it = params.itinerary;
    query.set("preferdirects", it.stops === 0 ? "true" : "false");

    const airlineCodes = Array.from(
      new Set(
        it.legs
          .map((l) => l.airlineCode.trim().toUpperCase())
          .filter((c) => /^[A-Z0-9]{2}$/.test(c))
      )
    );
    if (airlineCodes.length > 0 && airlineCodes.length <= 3) {
      query.set("airlines", airlineCodes.join(","));
    }

    const outWindow = buildSkyscannerTimeWindow(it.departureTime);
    if (isRoundTrip) {
      const retWindow = params.returnItinerary
        ? buildSkyscannerTimeWindow(params.returnItinerary.departureTime)
        : "0-1439";
      query.set("departure-times", `${outWindow},${retWindow}`);
    } else {
      query.set("departure-times", outWindow);
    }

    if (it.totalDurationMinutes > 0) {
      const maxDur = Math.ceil((it.totalDurationMinutes + 60) / 30) * 30;
      query.set("duration", String(maxDur));
    }
  } else {
    query.set("preferdirects", params.stops === 1 ? "true" : "false");
  }

  return `https://www.skyscanner.com/transport/flights/${origin}/${dest}/${datePath}/?${query.toString()}`;
}

export function buildGoogleFlightsUrl(params: {
  origin: string;
  destination: string;
  outboundDate: string;
  returnDate?: string;
  tripType: TripType;
  currency: CurrencyCode;
  travelClass?: TravelClass;
  itinerary?: FlightItinerary;
  returnItinerary?: FlightItinerary;
}): string {
  if (params.itinerary) {
    return buildExactGoogleFlightsUrl({
      itinerary: params.itinerary,
      returnItinerary: params.returnItinerary,
      returnDate: params.tripType === "round_trip" ? params.returnDate : undefined,
      tripType: params.tripType,
      travelClass: params.travelClass ?? 1,
      currency: params.currency,
    });
  }

  const { origin, destination, outboundDate, returnDate, tripType, currency } = params;
  const queryParts =
    tripType === "round_trip" && returnDate
      ? `Flights to ${destination} from ${origin} on ${outboundDate} through ${returnDate}`
      : `Flights to ${destination} from ${origin} on ${outboundDate} one way`;

  const searchParams = new URLSearchParams({
    q: queryParts,
    curr: currency,
    hl: "en",
  });
  return `https://www.google.com/travel/flights?${searchParams.toString()}`;
}

export function filterAndSortItineraries(
  itineraries: FlightItinerary[],
  filters: ClientFilters,
  sort: SortOption
): FlightItinerary[] {
  const excludedSet = new Set(filters.excludedConnections.map((c) => c.toUpperCase()));
  const selectedDatesSet = new Set(filters.selectedDates);
  const selectedOriginsSet = new Set(filters.selectedOrigins.map((c) => c.toUpperCase()));
  const selectedDestsSet = new Set(filters.selectedDestinations.map((c) => c.toUpperCase()));
  const selectedAirlinesSet = new Set(filters.selectedAirlines);

  const filtered = itineraries.filter((item) => {
    if (selectedDatesSet.size > 0 && !selectedDatesSet.has(item.searchDate)) {
      return false;
    }
    if (selectedOriginsSet.size > 0 && !selectedOriginsSet.has(item.originCode.toUpperCase())) {
      return false;
    }
    if (selectedDestsSet.size > 0 && !selectedDestsSet.has(item.destinationCode.toUpperCase())) {
      return false;
    }
    if (filters.stops === 1 && item.stops > 0) {
      return false;
    }
    if (filters.stops === 2 && item.stops > 1) {
      return false;
    }
    if (
      filters.maxDurationMinutes !== null &&
      item.totalDurationMinutes > filters.maxDurationMinutes
    ) {
      return false;
    }
    if (!matchesDepartureWindow(item, filters.departureWindow)) {
      return false;
    }
    if (excludedSet.size > 0) {
      const hitsExcluded = item.layovers.some((l) => excludedSet.has(l.airportCode.toUpperCase()));
      if (hitsExcluded) return false;
    }
    if (selectedAirlinesSet.size > 0) {
      const hasAirline = item.airlines.some((a) => selectedAirlinesSet.has(a));
      if (!hasAirline) return false;
    }
    return true;
  });

  if (filtered.length <= 1) return filtered;

  const prices = filtered.map((f) => f.price).filter((p) => p > 0);
  const durations = filtered.map((f) => f.totalDurationMinutes);
  const minPrice = Math.min(...prices, 1);
  const maxPrice = Math.max(...prices, minPrice + 1);
  const minDur = Math.min(...durations, 1);
  const maxDur = Math.max(...durations, minDur + 1);

  const scoreBalanced = (f: FlightItinerary): number => {
    const normPrice = (f.price - minPrice) / Math.max(1, maxPrice - minPrice);
    const normDur = (f.totalDurationMinutes - minDur) / Math.max(1, maxDur - minDur);
    const stopPenalty = f.stops * 0.14;
    return normPrice * 0.52 + normDur * 0.38 + stopPenalty;
  };

  return [...filtered].sort((a, b) => {
    switch (sort) {
      case "cheapest":
        return a.price - b.price || a.totalDurationMinutes - b.totalDurationMinutes;
      case "fastest":
        return a.totalDurationMinutes - b.totalDurationMinutes || a.price - b.price;
      case "earliest": {
        const aScore = (a.isNextDayDeparture ? 1440 : 0) + parseTimeToMinutes(a.departureTime);
        const bScore = (b.isNextDayDeparture ? 1440 : 0) + parseTimeToMinutes(b.departureTime);
        return aScore - bScore || a.price - b.price;
      }
      case "latest": {
        const aScore = (a.isNextDayDeparture ? 1440 : 0) + parseTimeToMinutes(a.departureTime);
        const bScore = (b.isNextDayDeparture ? 1440 : 0) + parseTimeToMinutes(b.departureTime);
        return bScore - aScore || a.price - b.price;
      }
      case "best":
      default:
        return scoreBalanced(a) - scoreBalanced(b);
    }
  });
}
