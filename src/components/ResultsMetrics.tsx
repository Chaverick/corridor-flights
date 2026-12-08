"use client";

import React from "react";
import { getAirportCity } from "@/lib/airports";
import { formatDateShort, formatDuration, formatPrice } from "@/lib/flight-utils";
import type { CurrencyCode, FlightItinerary, PriceInsights } from "@/lib/types";

interface ResultsMetricsProps {
  filtered: FlightItinerary[];
  totalFetched: number;
  searchedDatesCount: number;
  currency: CurrencyCode;
  priceInsights: PriceInsights | null;
  fetchedAt: string | null;
  convertPrice: (price: number, srcCurrency: CurrencyCode) => number;
}

export function ResultsMetrics({
  filtered,
  totalFetched,
  searchedDatesCount,
  currency,
  priceInsights,
  fetchedAt,
  convertPrice,
}: ResultsMetricsProps) {
  const cheapest =
    filtered.length > 0
      ? filtered.reduce((best, cur) => (cur.price < best.price ? cur : best), filtered[0])
      : null;

  const fastest =
    filtered.length > 0
      ? filtered.reduce(
          (best, cur) =>
            cur.totalDurationMinutes < best.totalDurationMinutes ? cur : best,
          filtered[0]
        )
      : null;

  const activeHubs = new Set(filtered.map((f) => f.originCode)).size;

  const syncedLabel = fetchedAt
    ? new Date(fetchedAt).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      })
    : "Live";

  const insightValue = (() => {
    if (priceInsights?.typicalPriceRange) {
      const [low, high] = priceInsights.typicalPriceRange;
      return `${formatPrice(convertPrice(low, "USD"), currency)}–${formatPrice(
        convertPrice(high, "USD"),
        currency
      )}`;
    }
    return `Live · ${syncedLabel}`;
  })();

  const insightSub = priceInsights?.priceLevel
    ? `Google Flights typical · currently ${priceInsights.priceLevel}`
    : "Real Google Flights fares via SerpApi";

  return (
    <section className="metrics-strip" aria-label="Search summary metrics">
      <div className="metric-item">
        <span className="metric-label">Lowest matching fare</span>
        <span className="metric-value tabular">
          {cheapest
            ? formatPrice(convertPrice(cheapest.price, cheapest.currency), currency)
            : "—"}
        </span>
        <span className="metric-sub">
          {cheapest
            ? `${cheapest.originCode} (${getAirportCity(cheapest.originCode)}) → ${cheapest.destinationCode}${
                searchedDatesCount > 1 ? ` · ${formatDateShort(cheapest.searchDate)}` : ""
              }`
            : "Adjust filters to see fares"}
        </span>
      </div>

      <div className="metric-item">
        <span className="metric-label">Fastest itinerary</span>
        <span className="metric-value tabular">
          {fastest ? formatDuration(fastest.totalDurationMinutes) : "—"}
        </span>
        <span className="metric-sub">
          {fastest
            ? `${fastest.originCode} → ${fastest.destinationCode} · ${
                fastest.stops === 0 ? "Nonstop" : `${fastest.stops} stop`
              }`
            : "—"}
        </span>
      </div>

      <div className="metric-item">
        <span className="metric-label">Matching options</span>
        <span className="metric-value tabular">{filtered.length}</span>
        <span className="metric-sub tabular">
          across {activeHubs} {activeHubs === 1 ? "hub" : "hubs"}
          {searchedDatesCount > 1 ? ` · ${searchedDatesCount} dates` : ""} ({totalFetched} live)
        </span>
      </div>

      <div className="metric-item">
        <span className="metric-label">Corridor price context</span>
        <span
          className="metric-value tabular"
          style={{ fontSize: "clamp(1.2rem, 2vw, 1.5rem)" }}
        >
          {insightValue}
        </span>
        <span className="metric-sub">{insightSub}</span>
      </div>
    </section>
  );
}
