"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getAirportCity } from "@/lib/airports";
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
  LiveFlightSnapshot,
  PriceInsights,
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
  const [copiedField, setCopiedField] = useState<string | null>(null);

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

      const firstCorridor = Object.values(loadedSnap?.corridors ?? {}).find(
        (c) => c && c.searchedDates.length > 0
      );
      const firstDate = firstCorridor?.searchedDates[0] ?? getDefaultOutboundDate();
      setOutboundDate(firstDate);
      setReturnDate(getDefaultReturnDate(firstDate));
    }

    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  // Aggregate live itineraries across ALL stored corridors matching draft.origins -> draft.destinations
  const matchedSnapshotData = useMemo(() => {
    if (!snapshot) {
      return {
        itineraries: [] as FlightItinerary[],
        availableDates: [] as string[],
        priceInsights: null as PriceInsights | null,
        fetchedAt: null as string | null,
      };
    }

    const originSet = new Set(draft.origins.map((c) => c.toUpperCase()));
    const destSet = new Set(draft.destinations.map((c) => c.toUpperCase()));
    const incAir = new Set(draft.includeAirlines.map((a) => a.toUpperCase()));
    const excAir = new Set(draft.excludeAirlines.map((a) => a.toUpperCase()));

    const seen = new Set<string>();
    const items: FlightItinerary[] = [];
    const dateSet = new Set<string>();
    let bestInsights: PriceInsights | null = null;
    let latestFetch: string | null = null;

    for (const corridor of Object.values(snapshot.corridors)) {
      if (!corridor) continue;
      let corridorMatched = false;

      for (const item of corridor.itineraries) {
        if (!Number.isFinite(item.price) || item.price <= 0) continue;
        if (!originSet.has(item.originCode.toUpperCase())) continue;
        if (!destSet.has(item.destinationCode.toUpperCase())) continue;

        if (incAir.size > 0) {
          const legCodes = item.legs.map((l) => l.airlineCode.toUpperCase());
          const matched =
            legCodes.some((c) => incAir.has(c)) ||
            item.airlines.some((a) => incAir.has(a.toUpperCase()));
          if (!matched) continue;
        } else if (excAir.size > 0) {
          const legCodes = item.legs.map((l) => l.airlineCode.toUpperCase());
          if (legCodes.some((c) => excAir.has(c))) continue;
        }

        corridorMatched = true;
        if (!seen.has(item.id)) {
          seen.add(item.id);
          items.push(item);
          dateSet.add(item.searchDate);
        }
      }

      if (corridorMatched) {
        if (corridor.priceInsights) {
          if (
            !bestInsights ||
            (corridor.priceInsights.lowestPrice ?? Infinity) <
              (bestInsights.lowestPrice ?? Infinity)
          ) {
            bestInsights = corridor.priceInsights;
          }
        }
        if (!latestFetch || corridor.fetchedAt > latestFetch) {
          latestFetch = corridor.fetchedAt;
        }
      }
    }

    return {
      itineraries: items,
      availableDates: Array.from(dateSet).sort(),
      priceInsights: bestInsights,
      fetchedAt: latestFetch,
    };
  }, [
    snapshot,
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

  const displayItineraries = useMemo(
    () =>
      matchedSnapshotData.itineraries.map((item) => ({
        ...item,
        price: convertPrice(item.price, item.currency),
        currency: draft.currency,
      })),
    [matchedSnapshotData.itineraries, convertPrice, draft.currency]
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

  const routeNotYetSynced =
    !loadingSnapshot && matchedSnapshotData.itineraries.length === 0;

  const selectedDateMissingFromSnapshot =
    !routeNotYetSynced &&
    selectedDateMode === "single" &&
    Boolean(outboundDate) &&
    !matchedSnapshotData.availableDates.includes(outboundDate);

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
      routeNotYetSynced
        ? "Custom route ready — fetch live fares below or open on Google Flights / Skyscanner"
        : selectedDateMissingFromSnapshot
          ? `Date ${formatDateShort(outboundDate)} not synced yet — fetch live below`
          : `${matched} live flights matched · 0 API calls`
    );

    requestAnimationFrame(() => {
      resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const handleCopyText = (label: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedField(label);
    setTimeout(() => setCopiedField(null), 1600);
  };

  const handleIsolateOriginFromGroup = (originCode: string) => {
    setClientFilters((prev) => ({
      ...prev,
      selectedOrigins: [originCode],
    }));
    setViewMode("ranked");
  };

  // Up to 8 direct route pairs for instant verification when a custom Country x City route hasn't been synced yet
  const customRoutePairs = useMemo(() => {
    const pairs: Array<{ origin: string; dest: string }> = [];
    for (const o of draft.origins) {
      for (const d of draft.destinations) {
        if (pairs.length < 10) pairs.push({ origin: o, dest: d });
      }
    }
    return pairs;
  }, [draft.origins, draft.destinations]);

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
                Pick any country or city combination, save your reusable travel presets,
                and compare live Google Flights fares across every departure hub together.
              </p>
            </div>
          </section>

          <SearchComposer
            presets={presets}
            activePresetId={activePreset.id}
            draft={draft}
            isDirty={isDirty}
            availableLiveDates={matchedSnapshotData.availableDates}
            selectedDateMode={selectedDateMode}
            outboundDate={outboundDate}
            returnDate={returnDate}
            fetchedAt={matchedSnapshotData.fetchedAt ?? snapshot?.updatedAt ?? null}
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

            {/* Custom Country x City combo or custom date not yet synced into snapshot */}
            {!loadingSnapshot && (routeNotYetSynced || selectedDateMissingFromSnapshot) && (
              <section className="custom-route-action-card">
                <h2 className="empty-state-title">
                  {routeNotYetSynced
                    ? `Fetch live fares for ${draft.origins.join(", ")} → ${draft.destinations.join(", ")}`
                    : `${formatDateShort(outboundDate)} isn’t in the current live sync yet`}
                </h2>
                <p className="empty-state-copy">
                  {routeNotYetSynced
                    ? "This custom Country × City combination isn’t cached on GitHub Pages yet. Run a 1-click GitHub Actions fetch to add it permanently to your live table (~45s), or open any city pair directly on Google Flights & Skyscanner right now:"
                    : `Loaded live dates for this route are ${matchedSnapshotData.availableDates
                        .map(formatDateShort)
                        .join(", ")}. Run GitHub Actions to pull ${formatDateShort(
                        outboundDate
                      )} (~45s), or verify directly below:`}
                </p>

                <div className="copy-params-strip tabular">
                  <button
                    type="button"
                    className="btn btn-subtle btn-xs"
                    onClick={() => handleCopyText("origins", draft.origins.join(","))}
                  >
                    {copiedField === "origins"
                      ? "Copied origins!"
                      : `Copy origins: ${draft.origins.join(",")}`}
                  </button>
                  <button
                    type="button"
                    className="btn btn-subtle btn-xs"
                    onClick={() => handleCopyText("dests", draft.destinations.join(","))}
                  >
                    {copiedField === "dests"
                      ? "Copied destinations!"
                      : `Copy destinations: ${draft.destinations.join(",")}`}
                  </button>
                  <a
                    href={REFRESH_WORKFLOW_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-primary btn-sm"
                    style={{ textDecoration: "none" }}
                  >
                    <span>Fetch live via GitHub Actions</span>
                    <IconExternal size={13} />
                  </a>
                  {!routeNotYetSynced && matchedSnapshotData.availableDates.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setSelectedDateMode("all")}
                    >
                      Show synced dates ({matchedSnapshotData.availableDates.length})
                    </button>
                  )}
                </div>

                {/* Direct 1-click Google Flights & Skyscanner links for every hub pair */}
                <div className="custom-pairs-grid">
                  {customRoutePairs.map(({ origin, dest }) => (
                    <div key={`${origin}-${dest}`} className="custom-pair-row">
                      <span className="tabular" style={{ fontSize: 13, fontWeight: 600 }}>
                        {origin} ({getAirportCity(origin)}) → {dest} ({getAirportCity(dest)})
                      </span>
                      <div style={{ display: "flex", gap: 6 }}>
                        <a
                          href={buildGoogleFlightsUrl({
                            origin,
                            destination: dest,
                            outboundDate,
                            returnDate:
                              draft.tripType === "round_trip" ? returnDate : undefined,
                            tripType: draft.tripType,
                            currency: draft.currency,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="verify-link verify-link--accent"
                        >
                          <span>Google Flights</span>
                          <IconExternal size={11} />
                        </a>
                        <a
                          href={buildSkyscannerUrl({
                            origin,
                            destination: dest,
                            outboundDate,
                            returnDate:
                              draft.tripType === "round_trip" ? returnDate : undefined,
                            tripType: draft.tripType,
                            travelClass: draft.travelClass,
                            stops: draft.stops,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="verify-link"
                        >
                          <span>Skyscanner</span>
                          <IconExternal size={11} />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {!loadingSnapshot && !routeNotYetSynced && !selectedDateMissingFromSnapshot && (
              <div className="page-stack" style={{ gap: 22 }}>
                <ResultsMetrics
                  filtered={filteredItineraries}
                  totalFetched={displayItineraries.length}
                  searchedDatesCount={matchedSnapshotData.availableDates.length}
                  currency={draft.currency}
                  priceInsights={matchedSnapshotData.priceInsights}
                  fetchedAt={matchedSnapshotData.fetchedAt}
                  convertPrice={convertPrice}
                />

                <ClientFilterBar
                  allItineraries={displayItineraries}
                  searchedDates={matchedSnapshotData.availableDates}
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
                      : matchedSnapshotData.availableDates.map(formatDateShort).join(" · ")}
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
                      {matchedSnapshotData.availableDates.map(formatDateShort).join(", ")}. Try
                      widening the departure window (e.g. Any time) or raising max trip hours —
                      0 API calls.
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
                    showDates={matchedSnapshotData.availableDates.length > 1}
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
