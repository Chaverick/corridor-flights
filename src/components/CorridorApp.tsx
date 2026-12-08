"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  addDaysToIsoDate,
  diffDaysBetweenIsoDates,
  expandAsymmetricDates,
  filterAndSortItineraries,
  formatDateShort,
  getDefaultOutboundDate,
  getDefaultReturnDate,
} from "@/lib/flight-utils";
import {
  ACTIVE_PRESET_STORAGE_KEY,
  DEFAULT_PRESETS,
  loadApiSettings,
  loadQuotaState,
  loadSavedPresets,
  recordApiCalls,
  saveApiSettings,
  savePresets,
  THEME_STORAGE_KEY,
} from "@/lib/presets";
import type {
  ClientFilters,
  FeedbackSearchContext,
  LiveSearchResponse,
  MonthlyQuotaState,
  SerpApiAccountInfo,
  SortOption,
  StopsLimit,
  TravelPreset,
  UserApiSettings,
  ViewMode,
} from "@/lib/types";
import { computeOptimalInsights, type InsightAction } from "@/lib/insights";
import { ApiQuotaModal } from "./ApiQuotaModal";
import { ClientFilterBar } from "./ClientFilterBar";
import { FlightCard } from "./FlightCard";
import { GroupedCityView } from "./GroupedCityView";
import { Header } from "./Header";
import { IconPlane } from "./Icons";
import { OptimalInsights } from "./OptimalInsights";
import { ResultsMetrics } from "./ResultsMetrics";
import { SearchComposer } from "./SearchComposer";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE ||
  "https://corridor-flights-api.armaan-shahanshah.workers.dev";
const LAST_RESULT_SESSION_KEY = "corridor:last-live-result:v1";

function buildClientFiltersFromDraft(draft: TravelPreset): ClientFilters {
  return {
    selectedDates: [],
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

  const [outboundDate, setOutboundDate] = useState<string>(() => getDefaultOutboundDate());
  const [minusDays, setMinusDays] = useState<number>(0);
  const [plusDays, setPlusDays] = useState<number>(0);
  const [returnDate, setReturnDate] = useState<string>(() =>
    getDefaultReturnDate(getDefaultOutboundDate())
  );

  const [apiSettings, setApiSettings] = useState<UserApiSettings>({
    personalApiKey: "",
    personalMonthlyLimit: 250,
  });
  const [localQuota, setLocalQuota] = useState<MonthlyQuotaState>({
    monthKey: "",
    callsUsed: 0,
  });
  const [serverMonthlyLimit, setServerMonthlyLimit] = useState<number>(250);
  const [account, setAccount] = useState<SerpApiAccountInfo | null>(null);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [checkingAccount, setCheckingAccount] = useState<boolean>(false);
  const [quotaModalOpen, setQuotaModalOpen] = useState<boolean>(false);

  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<LiveSearchResponse | null>(null);
  const [searchFeedback, setSearchFeedback] = useState<string | null>(null);

  const [clientFilters, setClientFilters] = useState<ClientFilters>(() =>
    buildClientFiltersFromDraft(DEFAULT_PRESETS[0])
  );
  const [sortBy, setSortBy] = useState<SortOption>("best");
  const [viewMode, setViewMode] = useState<ViewMode>("ranked");
  const [lastFetchedStops, setLastFetchedStops] = useState<StopsLimit>(DEFAULT_PRESETS[0].stops);

  const [feedbackMode, setFeedbackMode] = useState<boolean>(false);
  const [openFeedbackCount, setOpenFeedbackCount] = useState<number>(0);

  const initializedRef = useRef(false);
  const resultsRef = useRef<HTMLDivElement | null>(null);

  const activePreset = useMemo(
    () => presets.find((p) => p.id === activePresetId) ?? presets[0],
    [presets, activePresetId]
  );

  const isDirty = useMemo(() => presetsDiffer(activePreset, draft), [activePreset, draft]);
  const usingPersonalKey = apiSettings.personalApiKey.trim().length > 8;

  const feedbackSearchContext = useMemo<FeedbackSearchContext>(() => {
    const originsPreview =
      draft.origins.length > 4
        ? `${draft.origins.slice(0, 4).join(", ")} +${draft.origins.length - 4}`
        : draft.origins.join(", ");
    const destsPreview =
      draft.destinations.length > 3
        ? `${draft.destinations.slice(0, 3).join(", ")} +${draft.destinations.length - 3}`
        : draft.destinations.join(", ");
    const flex =
      minusDays > 0 || plusDays > 0 ? ` (−${minusDays}/+${plusDays}d)` : "";
    const stopsLabel =
      draft.stops === 1 ? "Nonstop" : draft.stops === 2 ? "≤ 1 stop" : "Any stops";
    return {
      route: `${originsPreview} → ${destsPreview}`,
      date: `${outboundDate}${flex}`,
      stops: stopsLabel,
      resultsCount: response?.itineraries.length,
    };
  }, [draft.origins, draft.destinations, draft.stops, outboundDate, minusDays, plusDays, response]);

  const feedbackContextRef = useRef<FeedbackSearchContext>(feedbackSearchContext);
  feedbackContextRef.current = feedbackSearchContext;

  // Bridge live search context and header badge count to the shared Select2Feedback widget
  useEffect(() => {
    type S2FApi = {
      element: HTMLElement | null;
      open: () => void;
      close: () => void;
      toggle: () => void;
      setContext: (fn: () => Record<string, string | number | undefined>) => void;
    };

    const bindWidget = () => {
      const api = (window as unknown as { Select2Feedback?: S2FApi }).Select2Feedback;
      const el = api?.element ?? document.querySelector("select2-feedback");
      if (!api || !el) return null;

      api.setContext(() => ({
        route: feedbackContextRef.current.route,
        date: feedbackContextRef.current.date,
        stops: feedbackContextRef.current.stops,
        resultsCount: feedbackContextRef.current.resultsCount,
      }));

      const onActiveChange = (e: Event) => {
        const detail = (e as CustomEvent<{ active: boolean }>).detail;
        setFeedbackMode(Boolean(detail?.active));
      };
      const onPinsChange = (e: Event) => {
        const detail = (e as CustomEvent<{ openCount: number }>).detail;
        if (typeof detail?.openCount === "number") {
          setOpenFeedbackCount(detail.openCount);
        }
      };

      el.addEventListener("s2f:active-change", onActiveChange);
      el.addEventListener("s2f:pins-change", onPinsChange);
      return () => {
        el.removeEventListener("s2f:active-change", onActiveChange);
        el.removeEventListener("s2f:pins-change", onPinsChange);
      };
    };

    let cleanup = bindWidget();
    const timer = cleanup
      ? null
      : window.setInterval(() => {
          cleanup = bindWidget();
          if (cleanup && timer !== null) window.clearInterval(timer);
        }, 250);

    return () => {
      if (timer !== null) window.clearInterval(timer);
      cleanup?.();
    };
  }, []);

  const checkLiveBalance = useCallback(async (overridePersonalKey?: string) => {
    setCheckingAccount(true);
    setAccountError(null);
    try {
      const headers: Record<string, string> = {};
      const key = overridePersonalKey ?? "";
      if (key.trim().length > 8) {
        headers["x-serpapi-key"] = key.trim();
      }
      const res = await fetch(`${API_BASE}/api/account`, { headers });
      const data = (await res.json()) as {
        monthlyLimit?: number;
        account?: SerpApiAccountInfo | null;
        accountError?: string;
      };
      if (typeof data.monthlyLimit === "number") {
        setServerMonthlyLimit(data.monthlyLimit);
      }
      if (data.account) {
        setAccount(data.account);
      } else if (data.accountError) {
        setAccountError(data.accountError);
      }
    } catch {
      setAccountError("Unable to reach live backend.");
    } finally {
      setCheckingAccount(false);
    }
  }, []);

  // Hydrate persisted presets, theme, settings, session cache, feedback pins & 0-credit live quota balance
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    let cancelled = false;

    async function hydrate() {
      const currentTheme = document.documentElement.getAttribute("data-theme");
      const loadedPresets = loadSavedPresets();
      const loadedSettings = loadApiSettings();
      const loadedLocalQuota = loadQuotaState();
      const savedActiveId = window.localStorage.getItem(ACTIVE_PRESET_STORAGE_KEY);
      const chosen =
        loadedPresets.find((p) => p.id === savedActiveId) ?? loadedPresets[0];
      const initialOut = getDefaultOutboundDate();
      const initialRet = getDefaultReturnDate(initialOut);

      let restoredResult: LiveSearchResponse | null = null;
      try {
        const raw = window.sessionStorage.getItem(LAST_RESULT_SESSION_KEY);
        if (raw) restoredResult = JSON.parse(raw) as LiveSearchResponse;
      } catch {
        restoredResult = null;
      }

      if (cancelled) return;

      if (currentTheme === "dark" || currentTheme === "light") {
        setTheme(currentTheme);
      }
      setPresets(loadedPresets);
      setActivePresetId(chosen.id);
      setDraft(chosen);
      setClientFilters(buildClientFiltersFromDraft(chosen));
      setApiSettings(loadedSettings);
      setLocalQuota(loadedLocalQuota);
      setOutboundDate(initialOut);
      setReturnDate(initialRet);
      if (restoredResult) {
        setResponse(restoredResult);
      }

      await checkLiveBalance(loadedSettings.personalApiKey);
    }

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [checkLiveBalance]);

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

  const handleSaveApiSettings = (next: UserApiSettings) => {
    setApiSettings(next);
    saveApiSettings(next);
    setError(null);
  };

  const handleSearch = async () => {
    const datesToSearch = expandAsymmetricDates(outboundDate, minusDays, plusDays).slice(0, 7);

    if (usingPersonalKey && localQuota.callsUsed >= apiSettings.personalMonthlyLimit) {
      setError(
        `Personal monthly cap reached (${localQuota.callsUsed}/${apiSettings.personalMonthlyLimit}). Adjust your cap in Quota settings.`
      );
      return;
    }

    setLoading(true);
    setError(null);
    setSearchFeedback(null);

    const nextFilters = buildClientFiltersFromDraft(draft);
    setClientFilters(nextFilters);

    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (usingPersonalKey) {
        headers["x-serpapi-key"] = apiSettings.personalApiKey.trim();
      }

      const tripLengthDays =
        draft.tripType === "round_trip" && returnDate
          ? Math.max(1, diffDaysBetweenIsoDates(outboundDate, returnDate))
          : 14;

      const res = await fetch(`${API_BASE}/api/flights`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          action: "search",
          payload: {
            origins: draft.origins,
            destinations: draft.destinations,
            outboundDates: datesToSearch,
            tripLengthDays,
            tripType: draft.tripType,
            stops: draft.stops,
            maxDurationMinutes: draft.maxDurationMinutes,
            layoverMinMinutes: draft.layoverMinMinutes,
            layoverMaxMinutes: draft.layoverMaxMinutes,
            departureWindow: draft.departureWindow,
            excludeConnections: draft.excludeConnections,
            includeAirlines: draft.includeAirlines,
            excludeAirlines: draft.excludeAirlines,
            travelClass: draft.travelClass,
            carryOnBags: draft.carryOnBags,
            currency: draft.currency,
          },
        }),
      });

      const json = (await res.json()) as LiveSearchResponse & { error?: string };
      if (!res.ok || json.error) {
        throw new Error(json.error || `Live flight search failed (HTTP ${res.status}).`);
      }

      setResponse(json);
      setLastFetchedStops(draft.stops);
      if (json.account) {
        setAccount(json.account);
      }
      if (usingPersonalKey && json.apiCallsUsed > 0) {
        setLocalQuota(recordApiCalls(json.apiCallsUsed));
      }

      try {
        window.sessionStorage.setItem(LAST_RESULT_SESSION_KEY, JSON.stringify(json));
      } catch {
        // Ignore session storage quota errors
      }

      const matched = filterAndSortItineraries(json.itineraries, nextFilters, sortBy).length;
      const callNote =
        json.apiCallsUsed === 0
          ? "0 calls (45m edge cache)"
          : `${json.apiCallsUsed} live ${json.apiCallsUsed === 1 ? "call" : "calls"}`;
      setSearchFeedback(`${matched} live flights · ${callNote}`);

      requestAnimationFrame(() => {
        resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load live flights.");
    } finally {
      setLoading(false);
    }
  };

  const filteredItineraries = useMemo(() => {
    if (!response) return [];
    return filterAndSortItineraries(response.itineraries, clientFilters, sortBy);
  }, [response, clientFilters, sortBy]);

  const optimalInsights = useMemo(() => {
    if (!response || response.itineraries.length === 0) return [];
    return computeOptimalInsights({
      allItineraries: response.itineraries,
      filteredItineraries,
      searchedDates: response.searchedDates,
      anchorDate: outboundDate,
      clientFilters,
      fetchedStops: lastFetchedStops,
      currency: draft.currency,
    });
  }, [
    response,
    filteredItineraries,
    outboundDate,
    clientFilters,
    lastFetchedStops,
    draft.currency,
  ]);

  const handleApplyInsightAction = (action: InsightAction) => {
    switch (action.type) {
      case "set_stops":
        setClientFilters((prev) => ({ ...prev, stops: action.stops }));
        break;
      case "select_date":
        setClientFilters((prev) => ({ ...prev, selectedDates: [action.date] }));
        break;
      case "select_origin":
        setClientFilters((prev) => ({ ...prev, selectedOrigins: [action.origin] }));
        setViewMode("ranked");
        break;
      case "clear_window":
        setClientFilters((prev) => ({
          ...prev,
          departureWindow: {
            enabled: false,
            startHour: 0,
            endHour: 23,
            includeNextDayEarlyMorning: false,
          },
        }));
        break;
      case "set_max_duration":
        setClientFilters((prev) => ({ ...prev, maxDurationMinutes: action.minutes }));
        break;
      case "enable_date_flex":
        setMinusDays(action.minusDays);
        setPlusDays(action.plusDays);
        window.scrollTo({ top: 0, behavior: "smooth" });
        break;
      case "enable_any_stops_draft":
        setDraft((prev) => ({ ...prev, stops: 0 }));
        window.scrollTo({ top: 0, behavior: "smooth" });
        break;
    }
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
        account={account}
        monthlyLimit={usingPersonalKey ? apiSettings.personalMonthlyLimit : serverMonthlyLimit}
        onOpenQuotaModal={() => setQuotaModalOpen(true)}
        feedbackMode={feedbackMode}
        openFeedbackCount={openFeedbackCount}
        onToggleFeedbackMode={() => {
          (window as unknown as { Select2Feedback?: { toggle: () => void } }).Select2Feedback?.toggle();
        }}
      />

      <main className="main-column">
        <div className="page-stack">
          <section className="hero-header">
            <div className="hero-copy">
              <h1 className="hero-title">Every hub in one calm table.</h1>
              <p className="hero-subtitle">
                Pick any country or city combination, set your target date with −m / +n day
                flexibility, and tap Search for live Google Flights across every hub at once.
              </p>
            </div>
          </section>

          <SearchComposer
            presets={presets}
            activePresetId={activePreset.id}
            draft={draft}
            isDirty={isDirty}
            outboundDate={outboundDate}
            minusDays={minusDays}
            plusDays={plusDays}
            returnDate={returnDate}
            loading={loading}
            searchFeedback={searchFeedback}
            onSelectPreset={handleSelectPreset}
            onChangeDraft={setDraft}
            onSaveToActivePreset={handleSaveToActivePreset}
            onSaveAsNewPreset={handleSaveAsNewPreset}
            onDeleteActivePreset={handleDeleteActivePreset}
            onResetDefaults={handleResetDefaults}
            onChangeOutboundDate={handleChangeOutboundDate}
            onChangeMinusDays={setMinusDays}
            onChangePlusDays={setPlusDays}
            onChangeReturnDate={setReturnDate}
            onSearch={handleSearch}
          />

          {response?.warnings && response.warnings.length > 0 && (
            <div className="notice-bar">
              <span>Note: {response.warnings.join(" · ")}</span>
            </div>
          )}

          {error && <div className="notice-bar notice-bar--error">{error}</div>}

          <div ref={resultsRef} className="results-anchor">
            {!response && !loading && (
              <section className="empty-state-card">
                <IconPlane size={24} />
                <h2 className="empty-state-title">Ready to search live Google Flights</h2>
                <p className="empty-state-copy">
                  Choose any departure and destination hubs above, set your target date
                  (plus optional −m / +n days), and tap <strong>Search flights</strong>. No
                  API credits are used until you search.
                </p>
              </section>
            )}

            {loading && (
              <div className="flights-list" aria-busy="true" aria-label="Searching live Google Flights">
                <div className="skeleton-card" />
                <div className="skeleton-card" />
                <div className="skeleton-card" />
                <div className="skeleton-card" />
              </div>
            )}

            {response && !loading && (
              <div className="page-stack" style={{ gap: 22 }}>
                <ResultsMetrics
                  filtered={filteredItineraries}
                  totalFetched={response.itineraries.length}
                  searchedDatesCount={response.searchedDates.length}
                  currency={draft.currency}
                  priceInsights={response.priceInsights}
                  cachedBatches={response.cachedBatches}
                  apiCallsUsed={response.apiCallsUsed}
                />

                <OptimalInsights
                  insights={optimalInsights}
                  onApplyAction={handleApplyInsightAction}
                />

                <ClientFilterBar
                  allItineraries={response.itineraries}
                  searchedDates={response.searchedDates}
                  filters={clientFilters}
                  currency={draft.currency}
                  onChangeFilters={setClientFilters}
                  onResetFilters={() =>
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
                    })
                  }
                />

                <div className="results-toolbar">
                  <div className="results-count-copy tabular">
                    Showing <strong>{filteredItineraries.length}</strong> live{" "}
                    {filteredItineraries.length === 1 ? "itinerary" : "itineraries"} ·{" "}
                    {response.searchedDates.length === 1
                      ? formatDateShort(response.searchedDates[0])
                      : `${formatDateShort(response.searchedDates[0])} – ${formatDateShort(
                          response.searchedDates[response.searchedDates.length - 1]
                        )}`}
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
                      {response.itineraries.length > 0
                        ? `${response.itineraries.length} live itineraries are loaded. Try widening the departure window (e.g. Any time) or raising max trip hours — 0 extra API calls.`
                        : "Google Flights returned no itineraries for these exact hubs and dates. Try widening your date window or relaxing stops/duration."}
                    </p>
                    {response.itineraries.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-subtle btn-sm"
                        onClick={() =>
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
                          })
                        }
                      >
                        Show all {response.itineraries.length} live flights
                      </button>
                    )}
                  </section>
                ) : viewMode === "ranked" ? (
                  <section className="flights-list" aria-label="Unified flight results">
                    {filteredItineraries.slice(0, 100).map((item) => (
                      <FlightCard
                        key={item.id}
                        itinerary={item}
                        apiBase={API_BASE}
                        personalApiKey={apiSettings.personalApiKey}
                        tripType={draft.tripType}
                        fallbackReturnDate={returnDate}
                        travelClass={draft.travelClass}
                        stopsLimit={clientFilters.stops}
                        currency={draft.currency}
                        maxDurationMinutes={clientFilters.maxDurationMinutes}
                        excludeConnections={clientFilters.excludedConnections}
                        carryOnBags={draft.carryOnBags}
                        onReturnLookupDone={(calls, acct) => {
                          if (acct) setAccount(acct);
                          if (usingPersonalKey && calls > 0) {
                            setLocalQuota(recordApiCalls(calls));
                          }
                        }}
                      />
                    ))}
                  </section>
                ) : (
                  <GroupedCityView
                    itineraries={filteredItineraries}
                    tripType={draft.tripType}
                    fallbackReturnDate={returnDate}
                    showDates={response.searchedDates.length > 1}
                    travelClass={draft.travelClass}
                    stopsLimit={clientFilters.stops}
                    currency={draft.currency}
                    onIsolateOrigin={handleIsolateOriginFromGroup}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      </main>

      <footer className="app-footer" data-feedback-region="Footer">
        <span>Corridor · Live Google Flights via SerpApi + Cloudflare Workers</span>
        <div className="app-footer-right">
          <span>45-min edge cache · All post-search filtering runs on-device</span>
          <button
            type="button"
            data-feedback-ui="true"
            className="footer-feedback-link"
            onClick={() => {
              (window as unknown as { Select2Feedback?: { open: () => void } }).Select2Feedback?.open();
            }}
          >
            Leave pinned feedback
          </button>
        </div>
      </footer>

      {quotaModalOpen && (
        <ApiQuotaModal
          account={account}
          accountError={accountError}
          checkingAccount={checkingAccount}
          serverMonthlyLimit={serverMonthlyLimit}
          apiSettings={apiSettings}
          localQuota={localQuota}
          onSaveSettings={handleSaveApiSettings}
          onCheckAccount={(k) => void checkLiveBalance(k)}
          onClose={() => setQuotaModalOpen(false)}
        />
      )}
    </div>
  );
}
