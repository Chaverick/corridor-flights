"use client";

import React from "react";
import { COMMON_EXCLUDE_TRANSIT_HUBS, getAirportCity } from "@/lib/airports";
import {
  formatDateShort,
  formatDuration,
  formatHourShort,
  formatPrice,
  isWrapAroundWindow,
} from "@/lib/flight-utils";
import type {
  ClientFilters,
  CurrencyCode,
  FlightItinerary,
  StopsLimit,
} from "@/lib/types";
import { IconSliders } from "./Icons";

interface ClientFilterBarProps {
  allItineraries: FlightItinerary[];
  searchedDates: string[];
  filters: ClientFilters;
  currency: CurrencyCode;
  onChangeFilters: (next: ClientFilters) => void;
  onResetFilters: () => void;
}

const WINDOW_PRESETS = [
  { id: "any", label: "Any time", enabled: false, startHour: 0, endHour: 23 },
  { id: "late", label: "Late night (23:00–04:00)", enabled: true, startHour: 23, endHour: 4 },
  { id: "evening", label: "Evening (18:00–23:59)", enabled: true, startHour: 18, endHour: 23 },
  { id: "early", label: "Early AM (00:00–06:00)", enabled: true, startHour: 0, endHour: 6 },
  { id: "day", label: "Daytime (07:00–18:00)", enabled: true, startHour: 7, endHour: 18 },
] as const;

export function ClientFilterBar({
  allItineraries,
  searchedDates,
  filters,
  currency,
  onChangeFilters,
  onResetFilters,
}: ClientFilterBarProps) {
  const dateStats = new Map<string, { count: number; minPrice: number }>();
  const originStats = new Map<string, { count: number; minPrice: number }>();
  const destSet = new Set<string>();
  const airlineSet = new Set<string>();
  const transitSet = new Set<string>();

  for (const item of allItineraries) {
    const validPrice = item.price > 0 ? item.price : Infinity;
    const prevDate = dateStats.get(item.searchDate);
    if (!prevDate) {
      dateStats.set(item.searchDate, { count: 1, minPrice: validPrice });
    } else {
      dateStats.set(item.searchDate, {
        count: prevDate.count + 1,
        minPrice: Math.min(prevDate.minPrice, validPrice),
      });
    }

    const prevOrigin = originStats.get(item.originCode);
    if (!prevOrigin) {
      originStats.set(item.originCode, { count: 1, minPrice: validPrice });
    } else {
      originStats.set(item.originCode, {
        count: prevOrigin.count + 1,
        minPrice: Math.min(prevOrigin.minPrice, validPrice),
      });
    }

    destSet.add(item.destinationCode);
    item.airlines.forEach((a) => airlineSet.add(a));
    item.layovers.forEach((l) => transitSet.add(l.airportCode));
  }

  const originEntries = Array.from(originStats.entries()).sort(
    (a, b) => a[1].minPrice - b[1].minPrice
  );
  const destList = Array.from(destSet).sort();
  const airlineList = Array.from(airlineSet).sort();

  const relevantExcludeHubs = COMMON_EXCLUDE_TRANSIT_HUBS.filter(
    (h) => transitSet.has(h.code) || filters.excludedConnections.includes(h.code)
  );

  const toggleDate = (dateStr: string) => {
    const exists = filters.selectedDates.includes(dateStr);
    const next = exists
      ? filters.selectedDates.filter((d) => d !== dateStr)
      : [...filters.selectedDates, dateStr];
    onChangeFilters({ ...filters, selectedDates: next });
  };

  const toggleOrigin = (code: string) => {
    const exists = filters.selectedOrigins.includes(code);
    const next = exists
      ? filters.selectedOrigins.filter((c) => c !== code)
      : [...filters.selectedOrigins, code];
    onChangeFilters({ ...filters, selectedOrigins: next });
  };

  const toggleDest = (code: string) => {
    const exists = filters.selectedDestinations.includes(code);
    const next = exists
      ? filters.selectedDestinations.filter((c) => c !== code)
      : [...filters.selectedDestinations, code];
    onChangeFilters({ ...filters, selectedDestinations: next });
  };

  const toggleExcludedTransit = (code: string) => {
    const exists = filters.excludedConnections.includes(code);
    const next = exists
      ? filters.excludedConnections.filter((c) => c !== code)
      : [...filters.excludedConnections, code];
    onChangeFilters({ ...filters, excludedConnections: next });
  };

  const activeWindowPresetId = (() => {
    if (!filters.departureWindow.enabled) return "any";
    const match = WINDOW_PRESETS.find(
      (p) =>
        p.enabled &&
        p.startHour === filters.departureWindow.startHour &&
        p.endHour === filters.departureWindow.endHour
    );
    return match ? match.id : "custom";
  })();

  const wrapActive = isWrapAroundWindow(filters.departureWindow);
  const maxDurHours = filters.maxDurationMinutes
    ? Math.round(filters.maxDurationMinutes / 60)
    : 36;

  return (
    <section className="filter-panel" aria-label="Instant client-side filters">
      <div className="filter-panel-head">
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span
            className="section-eyebrow"
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <IconSliders size={13} />
            Refine results
          </span>
          <span className="filter-zero-badge">Instant · 0 extra API calls</span>
        </div>

        <button
          type="button"
          id="reset-client-filters-btn"
          className="btn btn-ghost btn-xs"
          onClick={onResetFilters}
        >
          Reset filters
        </button>
      </div>

      {/* Multi-date comparison strip when searching across multiple dates */}
      {searchedDates.length > 1 && (
        <div className="hub-chips-row" role="group" aria-label="Filter by departure date">
          <span style={{ fontSize: 12, color: "var(--ink-muted)", marginRight: 2 }}>
            Dates:
          </span>
          <button
            type="button"
            className={`hub-chip ${filters.selectedDates.length === 0 ? "hub-chip--selected" : ""}`}
            onClick={() => onChangeFilters({ ...filters, selectedDates: [] })}
          >
            All {searchedDates.length} dates
          </button>
          {searchedDates.map((d) => {
            const stat = dateStats.get(d);
            const active = filters.selectedDates.includes(d);
            return (
              <button
                key={d}
                type="button"
                className={`hub-chip ${active ? "hub-chip--selected" : ""}`}
                onClick={() => toggleDate(d)}
              >
                <span className="hub-chip-code tabular">{formatDateShort(d)}</span>
                <span className="hub-chip-meta tabular">
                  {stat ? formatPrice(stat.minPrice, currency) : "No flights"}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Clickable Departure Hub Chips */}
      {originEntries.length > 1 && (
        <div className="hub-chips-row" role="group" aria-label="Filter by departure hub">
          <span style={{ fontSize: 12, color: "var(--ink-muted)", marginRight: 2 }}>
            From:
          </span>
          <button
            type="button"
            className={`hub-chip ${filters.selectedOrigins.length === 0 ? "hub-chip--selected" : ""}`}
            onClick={() => onChangeFilters({ ...filters, selectedOrigins: [] })}
          >
            All hubs
          </button>
          {originEntries.map(([code, stat]) => {
            const active = filters.selectedOrigins.includes(code);
            return (
              <button
                key={code}
                type="button"
                className={`hub-chip ${active ? "hub-chip--selected" : ""}`}
                onClick={() => toggleOrigin(code)}
                title={`${getAirportCity(code)} (${stat.count} itineraries)`}
              >
                <span className="hub-chip-code tabular">{code}</span>
                <span className="hub-chip-meta tabular">
                  {formatPrice(stat.minPrice, currency)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Secondary Controls Row */}
      <div className="filter-controls-row">
        {destList.length > 1 && (
          <div className="filter-inline-group">
            <span>To:</span>
            {destList.map((code) => {
              const active = filters.selectedDestinations.includes(code);
              return (
                <button
                  key={code}
                  type="button"
                  className={`hub-chip ${active ? "hub-chip--selected" : ""}`}
                  style={{ padding: "3px 9px", fontSize: 12 }}
                  onClick={() => toggleDest(code)}
                >
                  <span className="hub-chip-code tabular">{code}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="filter-inline-group">
          <label htmlFor="client-stops-select">Stops:</label>
          <select
            id="client-stops-select"
            className="filter-select-compact"
            value={filters.stops}
            onChange={(e) =>
              onChangeFilters({
                ...filters,
                stops: Number(e.target.value) as StopsLimit,
              })
            }
          >
            <option value={0}>Any</option>
            <option value={1}>Nonstop only</option>
            <option value={2}>≤1 stop</option>
          </select>
        </div>

        <div className="filter-inline-group">
          <label htmlFor="client-maxdur-range" className="tabular">
            Max trip:{" "}
            <strong style={{ color: "var(--ink)" }}>
              {filters.maxDurationMinutes ? formatDuration(filters.maxDurationMinutes) : "Any"}
            </strong>
          </label>
          <input
            id="client-maxdur-range"
            type="range"
            className="range-slider"
            min={15}
            max={36}
            step={1}
            value={maxDurHours}
            onChange={(e) => {
              const hrs = Number(e.target.value);
              onChangeFilters({
                ...filters,
                maxDurationMinutes: hrs >= 36 ? null : hrs * 60,
              });
            }}
          />
        </div>

        <div className="filter-inline-group">
          <label htmlFor="client-window-select">Departs:</label>
          <select
            id="client-window-select"
            className="filter-select-compact"
            value={activeWindowPresetId}
            onChange={(e) => {
              const picked = WINDOW_PRESETS.find((p) => p.id === e.target.value);
              if (!picked) return;
              onChangeFilters({
                ...filters,
                departureWindow: {
                  enabled: picked.enabled,
                  startHour: picked.startHour,
                  endHour: picked.endHour,
                  includeNextDayEarlyMorning:
                    picked.startHour > picked.endHour
                      ? filters.departureWindow.includeNextDayEarlyMorning
                      : false,
                },
              });
            }}
          >
            {WINDOW_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
            {activeWindowPresetId === "custom" && (
              <option value="custom">
                Custom ({formatHourShort(filters.departureWindow.startHour)}–
                {formatHourShort(filters.departureWindow.endHour)})
              </option>
            )}
          </select>

          {wrapActive && (
            <label className="inline-checkbox-label tabular">
              <input
                type="checkbox"
                checked={filters.departureWindow.includeNextDayEarlyMorning}
                onChange={(e) =>
                  onChangeFilters({
                    ...filters,
                    departureWindow: {
                      ...filters.departureWindow,
                      includeNextDayEarlyMorning: e.target.checked,
                    },
                  })
                }
              />
              <span>+next day 00:00–{formatHourShort(filters.departureWindow.endHour)}</span>
            </label>
          )}
        </div>

        {airlineList.length > 1 && (
          <div className="filter-inline-group">
            <label htmlFor="client-airline-select">Airline:</label>
            <select
              id="client-airline-select"
              className="filter-select-compact"
              value={filters.selectedAirlines[0] ?? ""}
              onChange={(e) =>
                onChangeFilters({
                  ...filters,
                  selectedAirlines: e.target.value ? [e.target.value] : [],
                })
              }
            >
              <option value="">All airlines ({airlineList.length})</option>
              {airlineList.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
        )}

        {relevantExcludeHubs.length > 0 && (
          <div className="filter-inline-group">
            <span>Hide via:</span>
            {relevantExcludeHubs.map((hub) => {
              const active = filters.excludedConnections.includes(hub.code);
              return (
                <button
                  key={hub.code}
                  type="button"
                  className={`exclude-chip ${active ? "exclude-chip--active" : ""}`}
                  onClick={() => toggleExcludedTransit(hub.code)}
                  title={`Exclude layovers in ${hub.label} (${hub.note})`}
                >
                  {hub.code}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
