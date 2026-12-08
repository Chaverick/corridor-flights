"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  addDaysToIsoDate,
  buildGoogleFlightsUrl,
  buildSkyscannerUrl,
  filterAndSortItineraries,
  formatDateShort,
  getDefaultOutboundDate,
  getDefaultReturnDate,
} from "@/lib/flight-utils";
import {
  ACTIVE_PRESET_STORAGE_KEY,
  DEFAULT_PRESETS,
  loadSavedPresets,
  savePresets,
  THEME_STORAGE_KEY,
} from "@/lib/presets";
import type {
  ClientFilters,
  CurrencyCode,
  FlightItinerary,
  LiveCorridorSnapshot,
  LiveFlightSnapshot,
  SortOption,
  TravelPreset,
  ViewMode,
} from "@/lib/types";
import { ApiQuotaModal, REFRESH_WORKFLOW_URL } from "./ApiQuotaModal";
import { ClientFilterBar } from "./ClientFilterBar";
import { FlightCard } from "./FlightCard";
import { GroupedCityView } from "./GroupedCityView";
import { Header } from "./Header";
import { IconExternal } from "./Icons";
import { ResultsMetrics } from "./ResultsMetrics";
import { SearchComposer } from "./SearchComposer";

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

function buildClientFiltersFromDraft(
  draft: TravelPreset,
  selectedDates: string[] = []
): ClientFilters {
  return {
    selectedDates,
    selectedOrigins: [],
    selectedDestinations: [],
    stops: draft.stops,
    maxDurationMinutes: draft.maxDurationMinutes,
    departureWindow: { ...draft.departureWindow },
    excludedConnections: [...draft.excludeConnections],
    selectedAirlines: [],
  };
}

function presetsDiffer(a: TravelPreset, b: TravelPreset): boolean {
  const pick = (p: TravelPreset) =>
    JSON.stringify({
      origins: p.origins,
      destinations: p.destinations,
      tripType: p.tripType,
      stops: p.stops,
      maxDurationMinutes: p.maxDurationMinutes,
      layoverMinMinutes: p.layoverMinMinutes,
      layoverMaxMinutes: p.layoverMaxMinutes,
      departureWindow: p.departureWindow,
      excludeConnections: p.excludeConnections,
      includeAirlines: p.includeAirlines,
      excludeAirlines: p.excludeAirlines,
      travelClass: p.travelClass,
      carryOnBags: p.carryOnBags,
      currency: p.currency,
    });
  return pick(a) !== pick(b);
}

const US_HUBS = new Set(["JFK", "EWR", "LGA", "BOS", "IAD", "PHL", "ORD", "DFW", "IAH", "ATL", "SFO", "LAX", "SEA", "SAN"]);

export function CorridorApp() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [presets, setPresets] = useState<TravelPreset[]>(DEFAULT_PRESETS);
  const [activePresetId, setActivePresetId] = useState<string>(DEFAULT_PRESETS[0].id);
  const [draft, setDraft] = useState<TravelPreset>(DEFAULT_PRESETS[0]);

  const [snapshot, setSnapshot] = useState<LiveFlightSnapshot | null>(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState<boolean>(true);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);

  const [selectedDateMode, setSelectedDateMode] = useState<"all" | "single">("all");
  const [outboundDate, setOutboundDate] = useState<string>(() => getDefaultOutboundDate());
  const [returnDate, setReturnDate] = useState<string>(() =>
    getDefaultReturnDate(getDefaultOutboundDate())
  );

  const [quotaModalOpen, setQuotaModalOpen] = useState<boolean>(false);
  const [searchFeedback, setSearchFeedback] = useState<string | null>(null);

  const [clientFilters, setClientFilters] = useState<ClientFilters>(() =>
    buildClientFiltersFromDraft(DEFAULT_PRESETS[0])
  );
  const [sortBy, setSortBy] = useState<SortOption>("best");
  const [viewMode, setViewMode] = useState<ViewMode>("ranked");

  const initializedRef = useRef(false);
  const resultsRef = useRef<HTMLDivElement | null>(null);

  const activePreset = useMemo(
    () => presets.find((p) => p.id === activePresetId) ?? presets[0],
    [presets, activePresetId]
  );

  const isDirty = useMemo(() => presetsDiffer(activePreset, draft), [activePreset, draft]);

  // Hydrate presets/theme and load the live Google Flights snapshot JSON
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    let cancelled = false;

    async function init() {
      const currentTheme = document.documentElement.getAttribute("data-theme");
      const loadedPresets = loadSavedPresets();
      const savedActiveId = window.localStorage.getItem(ACTIVE_PRESET_STORAGE_KEY);
      const chosen =
        loadedPresets.find((p) => p.id === savedActiveId) ?? loadedPresets[0];

      let loadedSnap: LiveFlightSnapshot | null = null;
      let loadErr: string | null = null;
      try {
        const res = await fetch(`${BASE_PATH}/data/flights-snapshot.json`, {
          cache: "no-cache",
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        loadedSnap = (await res.json()) as LiveFlightSnapshot;
      } catch (err) {
        loadErr =
          err instanceof Error
            ? `Unable to load live flight snapshot (${err.message}).`
            : "Unable to load live flight snapshot.";
      }

      if (cancelled) return;

      if (currentTheme === "dark" || currentTheme === "light") {
        setTheme(currentTheme);
      }
      setPresets(loadedPresets);
      setActivePresetId(chosen.id);
      setDraft(chosen);
      setClientFilters(buildClientFiltersFromDraft(chosen));
      setSnapshot(loadedSnap);
      setSnapshotError(loadErr);
      setLoadingSnapshot(false);

      const firstDate =
        loadedSnap?.corridors.india_to_nyc?.searchedDates[0] ??
        loadedSnap?.corridors.nyc_to_india?.searchedDates[0] ??
        getDefaultOutboundDate();
      setOutboundDate(firstDate);
      setReturnDate(getDefaultReturnDate(firstDate));
    }

    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  // Pick the active live corridor based on draft origin direction
  const activeCorridor: LiveCorridorSnapshot | null = useMemo(() => {
    if (!snapshot) return null;
    const isUsOrigin = draft.origins.some((o) => US_HUBS.has(o.toUpperCase()));
    return isUsOrigin
      ? snapshot.corridors.nyc_to_india ?? snapshot.corridors.india_to_nyc
      : snapshot.corridors.india_to_nyc ?? snapshot.corridors.nyc_to_india;
  }, [snapshot, draft.origins]);

  const availableLiveDates = useMemo(
    () => activeCorridor?.searchedDates ?? [],
    [activeCorridor]
  );

  // Scope snapshot itineraries to the draft's selected origins/destinations & airline rules
  const corridorItineraries: FlightItinerary[] = useMemo(() => {
    if (!activeCorridor) return [];
    const originSet = new Set(draft.origins.map((c) => c.toUpperCase()));
    const destSet = new Set(draft.destinations.map((c) => c.toUpperCase()));
    const incAir = new Set(draft.includeAirlines.map((a) => a.toUpperCase()));
    const excAir = new Set(draft.excludeAirlines.map((a) => a.toUpperCase()));

    return activeCorridor.itineraries.filter((item) => {
      if (!Number.isFinite(item.price) || item.price <= 0) return false;
      if (!originSet.has(item.originCode.toUpperCase())) return false;
      if (!destSet.has(item.destinationCode.toUpperCase())) return false;
      if (incAir.size > 0) {
        const legCodes = item.legs.map((l) => l.airlineCode.toUpperCase());
        const matched =
          legCodes.some((c) => incAir.has(c)) ||
          item.airlines.some((a) => incAir.has(a.toUpperCase()));
        if (!matched) return false;
      } else if (excAir.size > 0) {
        const legCodes = item.legs.map((l) => l.airlineCode.toUpperCase());
        if (legCodes.some((c) => excAir.has(c))) return false;
      }
      return true;
    });
  }, [
    activeCorridor,
    draft.origins,
    draft.destinations,
    draft.includeAirlines,
    draft.excludeAirlines,
  ]);

  const usdToInr = snapshot?.usdToInrRate ?? 85;
  const convertPrice = useCallback(
    (price: number, srcCurrency: CurrencyCode): number => {
      if (draft.currency === srcCurrency) return price;
      if (srcCurrency === "USD" && draft.currency === "INR") {
        return Math.round((price * usdToInr) / 100) * 100;
      }
      if (srcCurrency === "INR" && draft.currency === "USD") {
        return Math.round(price / usdToInr);
      }
      return price;
    },
    [draft.currency, usdToInr]
  );

  // Convert displayed itinerary prices cleanly when user toggles USD <-> INR
  const displayItineraries = useMemo(
    () =>
      corridorItineraries.map((item) => ({
        ...item,
        price: convertPrice(item.price, item.currency),
        currency: draft.currency,
      })),
    [corridorItineraries, convertPrice, draft.currency]
  );

  const effectiveClientFilters: ClientFilters = useMemo(() => {
    if (selectedDateMode === "single" && outboundDate) {
      return { ...clientFilters, selectedDates: [outboundDate] };
    }
    return clientFilters;
  }, [clientFilters, selectedDateMode, outboundDate]);

  const filteredItineraries = useMemo(
    () => filterAndSortItineraries(displayItineraries, effectiveClientFilters, sortBy),
    [displayItineraries, effectiveClientFilters, sortBy]
  );

  const selectedDateMissingFromSnapshot =
    selectedDateMode === "single" &&
    Boolean(outboundDate) &&
    !availableLiveDates.includes(outboundDate);

  const handleToggleTheme = () => {
    const next: "light" | "dark" = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore
    }
  };

  const handleSelectPreset = (preset: TravelPreset) => {
    setActivePresetId(preset.id);
    setDraft(preset);
    setSelectedDateMode("all");
    setClientFilters(buildClientFiltersFromDraft(preset));
    setSearchFeedback(null);
    try {
      window.localStorage.setItem(ACTIVE_PRESET_STORAGE_KEY, preset.id);
    } catch {
      // Ignore
    }
  };

  const handleSaveToActivePreset = () => {
    const updated = presets.map((p) =>
      p.id === activePreset.id
        ? { ...draft, id: activePreset.id, name: activePreset.name }
        : p
    );
    setPresets(updated);
    savePresets(updated);
    setSearchFeedback(`Saved changes to “${activePreset.name}”`);
  };

  const handleSaveAsNewPreset = (name: string) => {
    const newPreset: TravelPreset = {
      ...draft,
      id: `custom-${Date.now()}`,
      name,
      isDefault: false,
    };
    const updated = [...presets, newPreset];
    setPresets(updated);
    savePresets(updated);
    setActivePresetId(newPreset.id);
    setDraft(newPreset);
    try {
      window.localStorage.setItem(ACTIVE_PRESET_STORAGE_KEY, newPreset.id);
    } catch {
      // Ignore
    }
    setSearchFeedback(`Saved preset “${name}”`);
  };

  const handleDeleteActivePreset = () => {
    if (presets.length <= 1) return;
    const updated = presets.filter((p) => p.id !== activePreset.id);
    setPresets(updated);
    savePresets(updated);
    handleSelectPreset(updated[0]);
  };

  const handleResetDefaults = () => {
    setPresets(DEFAULT_PRESETS);
    savePresets(DEFAULT_PRESETS);
    handleSelectPreset(DEFAULT_PRESETS[0]);
  };

  const handleChangeOutboundDate = (val: string) => {
    setOutboundDate(val);
    if (returnDate && val && returnDate < val) {
      setReturnDate(addDaysToIsoDate(val, 14));
    }
  };

  const handleSearchClick = () => {
    const nextFilters = buildClientFiltersFromDraft(
      draft,
      selectedDateMode === "single" && outboundDate ? [outboundDate] : []
    );
    setClientFilters(nextFilters);

    const matched = filterAndSortItineraries(displayItineraries, nextFilters, sortBy).length;
    setSearchFeedback(
      selectedDateMissingFromSnapshot
        ? `Date ${formatDateShort(outboundDate)} not in current snapshot — click below to pull live fares`
        : `${matched} live flights matched · 0 API calls`
    );

    requestAnimationFrame(() => {
      resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const handleIsolateOriginFromGroup = (originCode: string) => {
    setClientFilters((prev) => ({
      ...prev,
      selectedOrigins: [originCode],
    }));
    setViewMode("ranked");
  };

  return (
    <div className="app-shell">
      <Header
        theme={theme}
        onToggleTheme={handleToggleTheme}
        account={snapshot?.account ?? null}
        updatedAt={snapshot?.updatedAt ?? null}
        onOpenQuotaModal={() => setQuotaModalOpen(true)}
      />

      <main className="main-column">
        <div className="page-stack">
          <section className="hero-header">
            <div className="hero-copy">
              <h1 className="hero-title">Every hub in one calm table.</h1>
              <p className="hero-subtitle">
                Pick a saved US ↔ India preset, adjust airports or filters inline, and
                compare real live Google Flights fares across all departure hubs together.
              </p>
            </div>
          </section>

          <SearchComposer
            presets={presets}
            activePresetId={activePreset.id}
            draft={draft}
            isDirty={isDirty}
            availableLiveDates={availableLiveDates}
            selectedDateMode={selectedDateMode}
            outboundDate={outboundDate}
            returnDate={returnDate}
            fetchedAt={activeCorridor?.fetchedAt ?? snapshot?.updatedAt ?? null}
            searchFeedback={searchFeedback}
            onSelectPreset={handleSelectPreset}
            onChangeDraft={setDraft}
            onSaveToActivePreset={handleSaveToActivePreset}
            onSaveAsNewPreset={handleSaveAsNewPreset}
            onDeleteActivePreset={handleDeleteActivePreset}
            onResetDefaults={handleResetDefaults}
            onChangeDateMode={setSelectedDateMode}
            onChangeOutboundDate={handleChangeOutboundDate}
            onChangeReturnDate={setReturnDate}
            onSearch={handleSearchClick}
          />

          {snapshotError && (
            <div className="notice-bar notice-bar--error">{snapshotError}</div>
          )}

          <div ref={resultsRef} className="results-anchor">
            {loadingSnapshot && (
              <div className="flights-list" aria-busy="true" aria-label="Loading live flights">
                <div className="skeleton-card" />
                <div className="skeleton-card" />
                <div className="skeleton-card" />
              </div>
            )}

            {!loadingSnapshot && selectedDateMissingFromSnapshot && (
              <section className="empty-state-card">
                <h2 className="empty-state-title">
                  {formatDateShort(outboundDate)} isn&apos;t in the latest live sync yet
                </h2>
                <p className="empty-state-copy">
                  Your current live snapshot covers{" "}
                  <strong>{availableLiveDates.map(formatDateShort).join(", ")}</strong>. Trigger
                  a 1-click GitHub Actions refresh to pull live Google Flights fares for{" "}
                  <strong>{formatDateShort(outboundDate)}</strong> (updates this page in ~45s),
                  or jump straight to Google Flights / Skyscanner now:
                </p>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "center",
                    gap: 10,
                    marginTop: 6,
                  }}
                >
                  <a
                    href={REFRESH_WORKFLOW_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-primary btn-sm"
                    style={{ textDecoration: "none" }}
                  >
                    <span>Fetch live fares via GitHub Actions</span>
                    <IconExternal size={13} />
                  </a>
                  <button
                    type="button"
                    className="btn btn-subtle btn-sm"
                    onClick={() => setSelectedDateMode("all")}
                  >
                    Show loaded live dates ({availableLiveDates.length})
                  </button>
                  <a
                    href={buildGoogleFlightsUrl({
                      origin: draft.origins[0] ?? "DEL",
                      destination: draft.destinations[0] ?? "JFK",
                      outboundDate,
                      returnDate: draft.tripType === "round_trip" ? returnDate : undefined,
                      tripType: draft.tripType,
                      currency: draft.currency,
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-ghost btn-sm"
                    style={{ textDecoration: "none" }}
                  >
                    <span>Google Flights ({draft.origins[0]}→{draft.destinations[0]})</span>
                    <IconExternal size={12} />
                  </a>
                  <a
                    href={buildSkyscannerUrl({
                      origin: draft.origins[0] ?? "DEL",
                      destination: draft.destinations[0] ?? "JFK",
                      outboundDate,
                      returnDate: draft.tripType === "round_trip" ? returnDate : undefined,
                      tripType: draft.tripType,
                      travelClass: draft.travelClass,
                      stops: draft.stops,
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-ghost btn-sm"
                    style={{ textDecoration: "none" }}
                  >
                    <span>Skyscanner</span>
                    <IconExternal size={12} />
                  </a>
                </div>
              </section>
            )}

            {!loadingSnapshot && !selectedDateMissingFromSnapshot && activeCorridor && (
              <div className="page-stack" style={{ gap: 22 }}>
                <ResultsMetrics
                  filtered={filteredItineraries}
                  totalFetched={displayItineraries.length}
                  searchedDatesCount={availableLiveDates.length}
                  currency={draft.currency}
                  priceInsights={activeCorridor.priceInsights}
                  fetchedAt={activeCorridor.fetchedAt}
                  convertPrice={convertPrice}
                />

                <ClientFilterBar
                  allItineraries={displayItineraries}
                  searchedDates={availableLiveDates}
                  filters={effectiveClientFilters}
                  currency={draft.currency}
                  onChangeFilters={(next) => {
                    if (next.selectedDates.length === 0) {
                      setSelectedDateMode("all");
                    } else if (next.selectedDates.length === 1) {
                      setSelectedDateMode("single");
                      setOutboundDate(next.selectedDates[0]);
                    }
                    setClientFilters(next);
                  }}
                  onResetFilters={() => {
                    setSelectedDateMode("all");
                    setClientFilters({
                      selectedDates: [],
                      selectedOrigins: [],
                      selectedDestinations: [],
                      stops: 0,
                      maxDurationMinutes: null,
                      departureWindow: {
                        enabled: false,
                        startHour: 0,
                        endHour: 23,
                        includeNextDayEarlyMorning: false,
                      },
                      excludedConnections: [],
                      selectedAirlines: [],
                    });
                  }}
                />

                <div className="results-toolbar">
                  <div className="results-count-copy tabular">
                    Showing <strong>{filteredItineraries.length}</strong> live{" "}
                    {filteredItineraries.length === 1 ? "itinerary" : "itineraries"} ·{" "}
                    {selectedDateMode === "single"
                      ? formatDateShort(outboundDate)
                      : availableLiveDates.map(formatDateShort).join(" · ")}
                  </div>

                  <div className="results-toolbar-right">
                    <div className="segmented" role="group" aria-label="View mode">
                      <button
                        type="button"
                        id="view-ranked-btn"
                        className={`segmented-item ${
                          viewMode === "ranked" ? "segmented-item--active" : ""
                        }`}
                        onClick={() => setViewMode("ranked")}
                      >
                        Unified list
                      </button>
                      <button
                        type="button"
                        id="view-grouped-btn"
                        className={`segmented-item ${
                          viewMode === "grouped" ? "segmented-item--active" : ""
                        }`}
                        onClick={() => setViewMode("grouped")}
                      >
                        By departure city
                      </button>
                    </div>

                    <select
                      id="sort-select"
                      aria-label="Sort flights"
                      className="filter-select-compact"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as SortOption)}
                    >
                      <option value="best">Sort: Best balance</option>
                      <option value="cheapest">Sort: Cheapest first</option>
                      <option value="fastest">Sort: Fastest first</option>
                      <option value="earliest">Sort: Earliest departure</option>
                      <option value="latest">Sort: Latest departure</option>
                    </select>
                  </div>
                </div>

                {filteredItineraries.length === 0 ? (
                  <section className="empty-state-card">
                    <h2 className="empty-state-title">No flights match your current filters</h2>
                    <p className="empty-state-copy">
                      {displayItineraries.length} live itineraries are loaded across{" "}
                      {availableLiveDates.map(formatDateShort).join(", ")}. Try widening the
                      departure window (e.g. Any time) or raising max trip hours — 0 API calls.
                    </p>
                    {displayItineraries.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-subtle btn-sm"
                        onClick={() => {
                          setSelectedDateMode("all");
                          setClientFilters({
                            selectedDates: [],
                            selectedOrigins: [],
                            selectedDestinations: [],
                            stops: 0,
                            maxDurationMinutes: null,
                            departureWindow: {
                              enabled: false,
                              startHour: 0,
                              endHour: 23,
                              includeNextDayEarlyMorning: false,
                            },
                            excludedConnections: [],
                            selectedAirlines: [],
                          });
                        }}
                      >
                        Show all {displayItineraries.length} live flights
                      </button>
                    )}
                  </section>
                ) : viewMode === "ranked" ? (
                  <section className="flights-list" aria-label="Unified flight results">
                    {filteredItineraries.slice(0, 80).map((item) => (
                      <FlightCard
                        key={item.id}
                        itinerary={item}
                        tripType={draft.tripType}
                        fallbackReturnDate={returnDate}
                        travelClass={draft.travelClass}
                        stopsLimit={effectiveClientFilters.stops}
                        displayCurrency={draft.currency}
                        displayPrice={item.price}
                      />
                    ))}
                  </section>
                ) : (
                  <GroupedCityView
                    itineraries={filteredItineraries}
                    tripType={draft.tripType}
                    fallbackReturnDate={returnDate}
                    showDates={availableLiveDates.length > 1}
                    travelClass={draft.travelClass}
                    stopsLimit={effectiveClientFilters.stops}
                    currency={draft.currency}
                    onIsolateOrigin={handleIsolateOriginFromGroup}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      </main>

      <footer className="app-footer">
        <span>Corridor · Live Google Flights via SerpApi + GitHub Actions</span>
        <span>Hosted on GitHub Pages · All filtering &amp; sorting runs on-device</span>
      </footer>

      {quotaModalOpen && (
        <ApiQuotaModal
          snapshot={snapshot}
          onClose={() => setQuotaModalOpen(false)}
        />
      )}
    </div>
  );
}
