import { getAirportCity } from "./airports";
import {
  diffDaysBetweenIsoDates,
  filterAndSortItineraries,
  formatDateShort,
  formatDuration,
  formatPrice,
  formatStopsLabel,
} from "./flight-utils";
import type {
  ClientFilters,
  CurrencyCode,
  FlightItinerary,
  StopsLimit,
} from "./types";

export type InsightTone = "savings" | "sweetspot" | "tip";

export type InsightAction =
  | { type: "set_stops"; stops: StopsLimit; label: string }
  | { type: "select_date"; date: string; label: string }
  | { type: "select_origin"; origin: string; label: string }
  | { type: "clear_window"; label: string }
  | { type: "set_max_duration"; minutes: number; label: string }
  | { type: "enable_date_flex"; minusDays: number; plusDays: number; label: string }
  | { type: "enable_any_stops_draft"; label: string };

export interface OptimalInsight {
  id: string;
  kind: "stops" | "date" | "hub" | "window" | "sweetspot";
  tone: InsightTone;
  badge: string;
  headline: string;
  detail: string;
  score: number;
  action?: InsightAction;
}

function describeTimeDelta(deltaMins: number): string {
  if (deltaMins > 15) return `adds only ${formatDuration(deltaMins)}`;
  if (deltaMins < -15) return `is also ${formatDuration(Math.abs(deltaMins))} faster`;
  return "keeps roughly the same travel time";
}

function cheapestOf(items: FlightItinerary[]): FlightItinerary | null {
  if (items.length === 0) return null;
  return items.reduce((best, cur) => {
    if (cur.price < best.price) return cur;
    if (cur.price === best.price && cur.totalDurationMinutes < best.totalDurationMinutes) {
      return cur;
    }
    return best;
  }, items[0]);
}

export function computeOptimalInsights(params: {
  allItineraries: FlightItinerary[];
  filteredItineraries: FlightItinerary[];
  searchedDates: string[];
  anchorDate: string;
  clientFilters: ClientFilters;
  fetchedStops: StopsLimit;
  currency: CurrencyCode;
}): OptimalInsight[] {
  const {
    allItineraries,
    filteredItineraries,
    searchedDates,
    anchorDate,
    clientFilters,
    fetchedStops,
    currency,
  } = params;

  if (allItineraries.length === 0) return [];

  const isInr = currency === "INR";
  const minSaving = isInr ? 2000 : 25;
  const hubMinSaving = isInr ? 3000 : 40;
  const maxSweetSpotExtra = isInr ? 14000 : 160;
  const maxCostPerHour = isInr ? 3000 : 36;

  const insights: OptimalInsight[] = [];

  // ---------------------------------------------------------------------------
  // 1. Stops vs. Price & Time Tradeoff
  // ---------------------------------------------------------------------------
  const poolNoStopsAll = filterAndSortItineraries(
    allItineraries,
    { ...clientFilters, stops: 0 },
    "cheapest"
  );
  // Prefer apples-to-apples comparison on the anchor date when multiple dates are loaded
  const anchorDayPool =
    searchedDates.length > 1 && clientFilters.selectedDates.length === 0
      ? poolNoStopsAll.filter((f) => f.searchDate === anchorDate)
      : [];
  const hasMultipleStopTiersOnAnchor =
    new Set(anchorDayPool.map((f) => Math.min(2, f.stops))).size >= 2;
  const poolNoStops = hasMultipleStopTiersOnAnchor ? anchorDayPool : poolNoStopsAll;

  const best0 = cheapestOf(poolNoStops.filter((f) => f.stops === 0));
  const best1 = cheapestOf(poolNoStops.filter((f) => f.stops === 1));
  const best2 = cheapestOf(poolNoStops.filter((f) => f.stops >= 2));

  const dateTag = (a: FlightItinerary, b: FlightItinerary) =>
    a.searchDate !== b.searchDate ? ` on ${formatDateShort(a.searchDate)}` : "";

  let addedStopsInsight = false;

  if (clientFilters.stops === 1 && best0 && best1 && best0.price - best1.price >= minSaving) {
    const save = best0.price - best1.price;
    const dt = best1.totalDurationMinutes - best0.totalDurationMinutes;
    insights.push({
      id: "stops-add-1",
      kind: "stops",
      tone: "savings",
      badge: "Stops tradeoff",
      headline: `Add 1 stop to save ${formatPrice(save, currency)}`,
      detail: `1-stop ${best1.originCode} → ${best1.destinationCode}${dateTag(best1, best0)} (${formatPrice(best1.price, currency)}, ${formatDuration(best1.totalDurationMinutes)}) vs nonstop${dateTag(best0, best1)} (${formatPrice(best0.price, currency)}, ${formatDuration(best0.totalDurationMinutes)}) — ${describeTimeDelta(dt)}.`,
      score: save + 500,
      action: { type: "set_stops", stops: 2, label: "Allow ≤1 stop" },
    });
    addedStopsInsight = true;
  } else if (clientFilters.stops === 2 && best2) {
    const bestLe1 = cheapestOf(poolNoStops.filter((f) => f.stops <= 1));
    if (bestLe1 && bestLe1.price - best2.price >= minSaving) {
      const save = bestLe1.price - best2.price;
      const dt = best2.totalDurationMinutes - bestLe1.totalDurationMinutes;
      insights.push({
        id: "stops-add-2",
        kind: "stops",
        tone: "savings",
        badge: "Stops tradeoff",
        headline: `Add a 2nd stop to save ${formatPrice(save, currency)}`,
        detail: `${formatStopsLabel(best2.stops)} ${best2.originCode} → ${best2.destinationCode}${dateTag(best2, bestLe1)} (${formatPrice(best2.price, currency)}, ${formatDuration(best2.totalDurationMinutes)}) vs ${formatStopsLabel(bestLe1.stops)}${dateTag(bestLe1, best2)} (${formatPrice(bestLe1.price, currency)}, ${formatDuration(bestLe1.totalDurationMinutes)}) — ${describeTimeDelta(dt)}.`,
        score: save + 500,
        action: { type: "set_stops", stops: 0, label: "Allow Any stops" },
      });
      addedStopsInsight = true;
    }
  } else if (best0 && best1) {
    const save1Over0 = best0.price - best1.price;
    const extraTime1 = best1.totalDurationMinutes - best0.totalDurationMinutes;
    if (save1Over0 > 0 && save1Over0 <= maxSweetSpotExtra && extraTime1 >= 180) {
      insights.push({
        id: "stops-upgrade-nonstop",
        kind: "stops",
        tone: "sweetspot",
        badge: "Time vs. price",
        headline: `Go nonstop to cut ${formatDuration(extraTime1)} for +${formatPrice(save1Over0, currency)}`,
        detail: `Nonstop ${best0.originCode} → ${best0.destinationCode}${dateTag(best0, best1)} (${formatPrice(best0.price, currency)}, ${formatDuration(best0.totalDurationMinutes)}) avoids a layover vs cheapest 1-stop${dateTag(best1, best0)} (${formatPrice(best1.price, currency)}, ${formatDuration(best1.totalDurationMinutes)}).`,
        score: 360 + Math.round(extraTime1 / 2),
        action: { type: "set_stops", stops: 1, label: "Show Nonstop" },
      });
      addedStopsInsight = true;
    } else if (save1Over0 >= minSaving) {
      insights.push({
        id: "stops-1-vs-0",
        kind: "stops",
        tone: "savings",
        badge: "Stops tradeoff",
        headline: `1 stop saves ${formatPrice(save1Over0, currency)} over nonstop`,
        detail: `${best1.originCode} → ${best1.destinationCode}${dateTag(best1, best0)} (${formatPrice(best1.price, currency)}, ${formatDuration(best1.totalDurationMinutes)}) vs nonstop${dateTag(best0, best1)} (${formatPrice(best0.price, currency)}, ${formatDuration(best0.totalDurationMinutes)}) — ${describeTimeDelta(extraTime1)}.`,
        score: save1Over0 + 300,
      });
      addedStopsInsight = true;
    }
  } else if (best1 && best2 && best1.price - best2.price >= minSaving) {
    const save = best1.price - best2.price;
    const dt = best2.totalDurationMinutes - best1.totalDurationMinutes;
    insights.push({
      id: "stops-2-vs-1",
      kind: "stops",
      tone: "savings",
      badge: "Stops tradeoff",
      headline: `Adding a 2nd stop saves ${formatPrice(save, currency)}`,
      detail: `${formatStopsLabel(best2.stops)} ${best2.originCode} → ${best2.destinationCode}${dateTag(best2, best1)} (${formatPrice(best2.price, currency)}, ${formatDuration(best2.totalDurationMinutes)}) vs 1-stop${dateTag(best1, best2)} (${formatPrice(best1.price, currency)}, ${formatDuration(best1.totalDurationMinutes)}) — ${describeTimeDelta(dt)}.`,
      score: save + 280,
    });
    addedStopsInsight = true;
  }

  if (!addedStopsInsight && fetchedStops > 0 && !best2) {
    insights.push({
      id: "stops-search-tip",
      kind: "stops",
      tone: "tip",
      badge: "Tip · Stops",
      headline: `Searched with ${fetchedStops === 1 ? "Nonstop only" : "≤1 stop"}`,
      detail:
        "Switching Stops to Any stops before searching can unlock lower 2-stop fares — especially from smaller hubs like Chandigarh or Amritsar.",
      score: 40,
      action: { type: "enable_any_stops_draft", label: "Set Any stops" },
    });
  }

  // ---------------------------------------------------------------------------
  // 2. Nearby Date Shift Savings (-1d / +1d / flexible dates)
  // ---------------------------------------------------------------------------
  if (searchedDates.length > 1) {
    const poolNoDate = filterAndSortItineraries(
      allItineraries,
      { ...clientFilters, selectedDates: [] },
      "cheapest"
    );
    const byDate = new Map<string, FlightItinerary>();
    for (const item of poolNoDate) {
      const existing = byDate.get(item.searchDate);
      if (!existing || item.price < existing.price) {
        byDate.set(item.searchDate, item);
      }
    }

    const entries = Array.from(byDate.entries()).map(([date, flight]) => ({ date, flight }));
    if (entries.length >= 2) {
      entries.sort((a, b) => a.flight.price - b.flight.price);
      const bestDay = entries[0];
      const refDate =
        clientFilters.selectedDates.length === 1
          ? clientFilters.selectedDates[0]
          : searchedDates.includes(anchorDate)
            ? anchorDate
            : searchedDates[Math.floor(searchedDates.length / 2)];
      const refEntry = byDate.get(refDate);

      if (refEntry && bestDay.date !== refDate && refEntry.price - bestDay.flight.price >= minSaving) {
        const save = refEntry.price - bestDay.flight.price;
        const deltaDays = diffDaysBetweenIsoDates(refDate, bestDay.date);
        const shiftPhrase =
          deltaDays === -1
            ? "1 day earlier"
            : deltaDays === 1
              ? "1 day later"
              : deltaDays < 0
                ? `${Math.abs(deltaDays)} days earlier`
                : `${deltaDays} days later`;
        const dt = bestDay.flight.totalDurationMinutes - refEntry.totalDurationMinutes;
        const timeExtra =
          Math.abs(dt) >= 30
            ? dt > 0
              ? ` (+${formatDuration(dt)} longer)`
              : ` (${formatDuration(Math.abs(dt))} faster too)`
            : "";

        insights.push({
          id: `date-shift-${bestDay.date}`,
          kind: "date",
          tone: "savings",
          badge: "Date shift",
          headline: `Fly ${shiftPhrase} to save ${formatPrice(save, currency)}`,
          detail: `${formatDateShort(bestDay.date)} starts at ${formatPrice(bestDay.flight.price, currency)} (${bestDay.flight.originCode} → ${bestDay.flight.destinationCode}, ${formatStopsLabel(bestDay.flight.stops)}) vs ${formatPrice(refEntry.price, currency)} on ${formatDateShort(refDate)}${timeExtra}.`,
          score: save + 550,
          action: {
            type: "select_date",
            date: bestDay.date,
            label: `Show ${formatDateShort(bestDay.date)}`,
          },
        });
      } else if (refEntry && bestDay.date === refDate) {
        const runnerUp = entries[1];
        const worst = entries[entries.length - 1];
        const minLead = runnerUp.flight.price - bestDay.flight.price;
        const maxLead = worst.flight.price - bestDay.flight.price;
        if (minLead >= minSaving) {
          insights.push({
            id: `date-optimal-${refDate}`,
            kind: "date",
            tone: "sweetspot",
            badge: "Best date",
            headline: `${formatDateShort(refDate)} is already the cheapest day`,
            detail: `Starts at ${formatPrice(bestDay.flight.price, currency)} — beats the other searched dates by ${formatPrice(minLead, currency)}${maxLead > minLead ? `–${formatPrice(maxLead, currency)}` : ""}.`,
            score: 220 + minLead,
          });
        }
      }
    }
  } else if (searchedDates.length === 1) {
    insights.push({
      id: "date-flex-tip",
      kind: "date",
      tone: "tip",
      badge: "Tip · Flexible dates",
      headline: "Check −1 / +1 day for lower fares",
      detail: `Only ${formatDateShort(searchedDates[0])} was searched. Checking neighboring days often uncovers 10–25% cheaper departures.`,
      score: 60,
      action: { type: "enable_date_flex", minusDays: 1, plusDays: 1, label: "Set ±1 day" },
    });
  }

  // ---------------------------------------------------------------------------
  // 3. Departure Window Tradeoff (0-call instant check)
  // ---------------------------------------------------------------------------
  if (clientFilters.departureWindow.enabled) {
    const poolAnyTime = filterAndSortItineraries(
      allItineraries,
      {
        ...clientFilters,
        departureWindow: {
          enabled: false,
          startHour: 0,
          endHour: 23,
          includeNextDayEarlyMorning: false,
        },
      },
      "cheapest"
    );
    const curBest = cheapestOf(filteredItineraries);
    const anyBest = cheapestOf(poolAnyTime);
    if (anyBest && (!curBest || curBest.price - anyBest.price >= minSaving)) {
      const save = curBest ? curBest.price - anyBest.price : 0;
      insights.push({
        id: "window-relax",
        kind: "window",
        tone: "savings",
        badge: "Departure time",
        headline: curBest
          ? `Flex departure time to save ${formatPrice(save, currency)}`
          : `Cheaper departures loaded outside your time window`,
        detail: `A ${anyBest.departureTime} flight (${anyBest.originCode} → ${anyBest.destinationCode}, ${formatPrice(anyBest.price, currency)}, ${formatDuration(anyBest.totalDurationMinutes)}) is already loaded — 0 extra API calls.`,
        score: curBest ? save + 450 : 900,
        action: { type: "clear_window", label: "Show Any time" },
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 4. Alternate Departure Hub Savings
  // ---------------------------------------------------------------------------
  const poolNoOrigin = filterAndSortItineraries(
    allItineraries,
    { ...clientFilters, selectedOrigins: [] },
    "cheapest"
  );
  const byOrigin = new Map<string, FlightItinerary>();
  for (const item of poolNoOrigin) {
    const existing = byOrigin.get(item.originCode);
    if (!existing || item.price < existing.price) {
      byOrigin.set(item.originCode, item);
    }
  }
  const hubEntries = Array.from(byOrigin.entries())
    .map(([origin, flight]) => ({ origin, flight }))
    .sort((a, b) => a.flight.price - b.flight.price);

  if (hubEntries.length >= 2) {
    const bestHub = hubEntries[0];
    if (
      clientFilters.selectedOrigins.length === 1 &&
      clientFilters.selectedOrigins[0] !== bestHub.origin
    ) {
      const selectedHub = byOrigin.get(clientFilters.selectedOrigins[0]);
      if (selectedHub && selectedHub.price - bestHub.flight.price >= minSaving) {
        const save = selectedHub.price - bestHub.flight.price;
        insights.push({
          id: `hub-switch-${bestHub.origin}`,
          kind: "hub",
          tone: "savings",
          badge: "Alternate hub",
          headline: `Fly from ${getAirportCity(bestHub.origin)} (${bestHub.origin}) to save ${formatPrice(save, currency)}`,
          detail: `${bestHub.origin} → ${bestHub.flight.destinationCode} starts at ${formatPrice(bestHub.flight.price, currency)} (${formatDuration(bestHub.flight.totalDurationMinutes)}) vs ${formatPrice(selectedHub.price, currency)} from ${selectedHub.originCode}.`,
          score: save + 420,
          action: {
            type: "select_origin",
            origin: bestHub.origin,
            label: `Switch to ${bestHub.origin}`,
          },
        });
      }
    } else if (clientFilters.selectedOrigins.length === 0) {
      const runnerUp = hubEntries[1];
      const save = runnerUp.flight.price - bestHub.flight.price;
      if (save >= hubMinSaving) {
        insights.push({
          id: `hub-winner-${bestHub.origin}`,
          kind: "hub",
          tone: "savings",
          badge: "Cheapest hub",
          headline: `${getAirportCity(bestHub.origin)} (${bestHub.origin}) beats ${runnerUp.origin} by ${formatPrice(save, currency)}`,
          detail: `${bestHub.origin} → ${bestHub.flight.destinationCode} from ${formatPrice(bestHub.flight.price, currency)} (${formatDuration(bestHub.flight.totalDurationMinutes)}, ${formatStopsLabel(bestHub.flight.stops)}) vs ${formatPrice(runnerUp.flight.price, currency)} from ${getAirportCity(runnerUp.origin)}.`,
          score: save + 260,
          action: {
            type: "select_origin",
            origin: bestHub.origin,
            label: `Isolate ${bestHub.origin}`,
          },
        });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 5. Time-vs-Price Sweet Spot inside Current Filtered Results
  // ---------------------------------------------------------------------------
  const cheapestFiltered = cheapestOf(filteredItineraries);
  if (cheapestFiltered && filteredItineraries.length >= 2) {
    let bestSweet: {
      flight: FlightItinerary;
      extraPrice: number;
      savedMins: number;
      costPerHour: number;
    } | null = null;

    for (const cand of filteredItineraries) {
      if (cand.id === cheapestFiltered.id) continue;
      const extraPrice = cand.price - cheapestFiltered.price;
      const savedMins = cheapestFiltered.totalDurationMinutes - cand.totalDurationMinutes;
      if (extraPrice > 0 && extraPrice <= maxSweetSpotExtra && savedMins >= 180) {
        const costPerHour = extraPrice / (savedMins / 60);
        if (costPerHour <= maxCostPerHour) {
          if (!bestSweet || costPerHour < bestSweet.costPerHour) {
            bestSweet = { flight: cand, extraPrice, savedMins, costPerHour };
          }
        }
      }
    }

    if (bestSweet && !insights.some((i) => i.id === "stops-upgrade-nonstop")) {
      const capHours = Math.ceil((bestSweet.flight.totalDurationMinutes + 30) / 60);
      insights.push({
        id: `sweetspot-${bestSweet.flight.id}`,
        kind: "sweetspot",
        tone: "sweetspot",
        badge: "Sweet spot",
        headline: `Save ${formatDuration(bestSweet.savedMins)} for +${formatPrice(bestSweet.extraPrice, currency)}`,
        detail: `${bestSweet.flight.originCode} → ${bestSweet.flight.destinationCode} on ${bestSweet.flight.airlines[0] ?? "airline"} (${formatPrice(bestSweet.flight.price, currency)}, ${formatDuration(bestSweet.flight.totalDurationMinutes)}, ${formatStopsLabel(bestSweet.flight.stops)}) cuts travel time vs the cheapest fare (${formatDuration(cheapestFiltered.totalDurationMinutes)}) at ~${formatPrice(bestSweet.costPerHour, currency)}/hr saved.`,
        score: 340 + Math.round(bestSweet.savedMins / 2),
        action: {
          type: "set_max_duration",
          minutes: capHours * 60,
          label: `Cap at ≤${capHours}h`,
        },
      });
    }
  }

  return insights.sort((a, b) => b.score - a.score).slice(0, 4);
}
