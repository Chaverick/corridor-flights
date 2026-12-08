"use client";

import React, { useMemo, useState } from "react";
import {
  AIRPORTS,
  COMMON_EXCLUDE_TRANSIT_HUBS,
  HUB_GROUPS,
  normalizeAirlineList,
  normalizeIataList,
} from "@/lib/airports";
import {
  formatDateShort,
  formatHourShort,
  isWrapAroundWindow,
} from "@/lib/flight-utils";
import type {
  CurrencyCode,
  StopsLimit,
  TravelClass,
  TravelPreset,
  TripType,
} from "@/lib/types";
import { REFRESH_WORKFLOW_URL } from "./ApiQuotaModal";
import {
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconExternal,
  IconPlus,
  IconSearch,
  IconSliders,
  IconSwap,
  IconTrash,
} from "./Icons";

interface SearchComposerProps {
  presets: TravelPreset[];
  activePresetId: string;
  draft: TravelPreset;
  isDirty: boolean;
  availableLiveDates: string[];
  selectedDateMode: "all" | "single";
  outboundDate: string;
  returnDate: string;
  fetchedAt: string | null;
  searchFeedback: string | null;
  onSelectPreset: (preset: TravelPreset) => void;
  onChangeDraft: (updater: (prev: TravelPreset) => TravelPreset) => void;
  onSaveToActivePreset: () => void;
  onSaveAsNewPreset: (name: string) => void;
  onDeleteActivePreset: () => void;
  onResetDefaults: () => void;
  onChangeDateMode: (mode: "all" | "single") => void;
  onChangeOutboundDate: (val: string) => void;
  onChangeReturnDate: (val: string) => void;
  onSearch: () => void;
}

const ORIGIN_QUICK_GROUPS = HUB_GROUPS.filter((g) =>
  ["india-major", "india-west-north", "india-south", "us-nyc"].includes(g.id)
);

const WINDOW_MODES = [
  { id: "any", label: "Any time", enabled: false, startHour: 0, endHour: 23 },
  { id: "late", label: "Late night (23:00–04:00)", enabled: true, startHour: 23, endHour: 4 },
  { id: "evening", label: "Evening (18:00–23:59)", enabled: true, startHour: 18, endHour: 23 },
  { id: "early", label: "Early AM (00:00–06:00)", enabled: true, startHour: 0, endHour: 6 },
] as const;

export function SearchComposer({
  presets,
  activePresetId,
  draft,
  isDirty,
  availableLiveDates,
  selectedDateMode,
  outboundDate,
  returnDate,
  fetchedAt,
  searchFeedback,
  onSelectPreset,
  onChangeDraft,
  onSaveToActivePreset,
  onSaveAsNewPreset,
  onDeleteActivePreset,
  onResetDefaults,
  onChangeDateMode,
  onChangeOutboundDate,
  onChangeReturnDate,
  onSearch,
}: SearchComposerProps) {
  const [originInput, setOriginInput] = useState("");
  const [destInput, setDestInput] = useState("");
  const [moreOpen, setMoreOpen] = useState(false);
  const [savingNew, setSavingNew] = useState(false);
  const [newPresetName, setNewPresetName] = useState("");
  const [customExcludeInput, setCustomExcludeInput] = useState("");

  const activePreset = useMemo(
    () => presets.find((p) => p.id === activePresetId) ?? presets[0],
    [presets, activePresetId]
  );

  const wrapAround = isWrapAroundWindow(draft.departureWindow);

  const originPalette = useMemo(() => {
    const looksUsOrigin = draft.origins.some((c) =>
      ["JFK", "EWR", "LGA", "BOS", "IAD", "SFO", "LAX", "ORD"].includes(c)
    );
    const base = looksUsOrigin
      ? ["JFK", "EWR", "LGA", "BOS", "IAD", "ORD", "SFO"]
      : ["DEL", "BOM", "AMD", "BLR", "HYD", "MAA", "CCU"];
    return Array.from(new Set([...base, ...draft.origins]));
  }, [draft.origins]);

  const destPalette = useMemo(() => {
    const looksIndiaDest = draft.destinations.some((c) =>
      ["DEL", "BOM", "AMD", "BLR", "HYD", "MAA", "CCU"].includes(c)
    );
    const base = looksIndiaDest
      ? ["DEL", "BOM", "AMD", "BLR", "HYD", "MAA", "CCU"]
      : ["JFK", "EWR", "BOS", "IAD", "ORD", "SFO"];
    return Array.from(new Set([...base, ...draft.destinations]));
  }, [draft.destinations]);

  const toggleOrigin = (code: string) => {
    onChangeDraft((prev) => {
      const exists = prev.origins.includes(code);
      if (exists && prev.origins.length === 1) return prev;
      return {
        ...prev,
        origins: exists ? prev.origins.filter((c) => c !== code) : [...prev.origins, code],
      };
    });
  };

  const toggleDest = (code: string) => {
    onChangeDraft((prev) => {
      const exists = prev.destinations.includes(code);
      if (exists && prev.destinations.length === 1) return prev;
      return {
        ...prev,
        destinations: exists
          ? prev.destinations.filter((c) => c !== code)
          : [...prev.destinations, code],
      };
    });
  };

  const addOriginsFromInput = () => {
    const codes = normalizeIataList(originInput);
    if (codes.length === 0) return;
    onChangeDraft((prev) => ({
      ...prev,
      origins: Array.from(new Set([...prev.origins, ...codes])),
    }));
    setOriginInput("");
  };

  const addDestsFromInput = () => {
    const codes = normalizeIataList(destInput);
    if (codes.length === 0) return;
    onChangeDraft((prev) => ({
      ...prev,
      destinations: Array.from(new Set([...prev.destinations, ...codes])),
    }));
    setDestInput("");
  };

  const handleSwap = () => {
    onChangeDraft((prev) => ({
      ...prev,
      origins: [...prev.destinations],
      destinations: [...prev.origins],
    }));
  };

  const activeWindowId = (() => {
    if (!draft.departureWindow.enabled) return "any";
    const m = WINDOW_MODES.find(
      (w) =>
        w.enabled &&
        w.startHour === draft.departureWindow.startHour &&
        w.endHour === draft.departureWindow.endHour
    );
    return m ? m.id : "late";
  })();

  const advancedActiveCount =
    (draft.excludeConnections.length > 0 ? 1 : 0) +
    (draft.layoverMinMinutes !== null || draft.layoverMaxMinutes !== null ? 1 : 0) +
    (draft.travelClass !== 1 ? 1 : 0) +
    (draft.includeAirlines.length > 0 || draft.excludeAirlines.length > 0 ? 1 : 0);

  const handleConfirmSaveNew = () => {
    const clean = newPresetName.trim();
    if (!clean) return;
    onSaveAsNewPreset(clean);
    setNewPresetName("");
    setSavingNew(false);
  };

  const syncedAgo = fetchedAt
    ? new Date(fetchedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })
    : "";

  return (
    <section className="composer-shell" aria-label="Flight search composer and presets">
      {/* Compact Preset Pill Strip */}
      <div className="preset-strip">
        <div className="preset-strip-tabs" role="tablist" aria-label="Saved travel presets">
          {presets.map((preset) => {
            const active = preset.id === activePresetId;
            return (
              <button
                key={preset.id}
                type="button"
                role="tab"
                id={`preset-tab-${preset.id}`}
                aria-selected={active}
                className={`preset-pill ${active ? "preset-pill--active" : ""}`}
                onClick={() => onSelectPreset(preset)}
              >
                <span>{preset.name}</span>
                {active && isDirty && <span className="preset-dirty-dot" title="Unsaved edits" />}
              </button>
            );
          })}
        </div>

        <div className="preset-strip-actions">
          {isDirty && (
            <button
              type="button"
              id="save-preset-changes-btn"
              className="btn btn-subtle btn-xs"
              onClick={onSaveToActivePreset}
            >
              <IconCheck size={12} />
              <span>Save to “{activePreset.name}”</span>
            </button>
          )}

          {savingNew ? (
            <div className="inline-save-new">
              <input
                type="text"
                className="field-input"
                style={{ height: 28, width: 170, fontSize: 12.5, padding: "0 10px" }}
                placeholder="Preset name…"
                value={newPresetName}
                autoFocus
                onChange={(e) => setNewPresetName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleConfirmSaveNew();
                  } else if (e.key === "Escape") {
                    setSavingNew(false);
                  }
                }}
              />
              <button
                type="button"
                className="btn btn-primary btn-xs"
                onClick={handleConfirmSaveNew}
              >
                Save
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => setSavingNew(false)}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              id="save-as-new-preset-btn"
              className="btn btn-ghost btn-xs"
              onClick={() => {
                setNewPresetName(
                  `${draft.origins.slice(0, 2).join("/")} → ${draft.destinations[0] ?? ""}`
                );
                setSavingNew(true);
              }}
            >
              <IconPlus size={12} />
              <span>Save as preset</span>
            </button>
          )}

          {presets.length > 1 && (
            <button
              type="button"
              className="icon-btn icon-btn--danger"
              title={`Delete “${activePreset.name}”`}
              aria-label={`Delete ${activePreset.name}`}
              onClick={onDeleteActivePreset}
            >
              <IconTrash size={13} />
            </button>
          )}

          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={onResetDefaults}
            title="Restore default US ↔ India presets"
          >
            Reset
          </button>
        </div>
      </div>

      {/* Inline Route Editor: From ⇄ To */}
      <div className="composer-route-grid">
        <div className="composer-hub-box">
          <div className="composer-hub-head">
            <span className="control-label">
              From ({draft.origins.length} {draft.origins.length === 1 ? "airport" : "airports"})
            </span>
            <div className="quick-region-links">
              {ORIGIN_QUICK_GROUPS.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className="quiet-chip-btn"
                  onClick={() =>
                    onChangeDraft((prev) => ({ ...prev, origins: [...g.codes] }))
                  }
                >
                  {g.id === "india-major"
                    ? "All 7 India"
                    : g.id === "india-west-north"
                      ? "West/North"
                      : g.id === "india-south"
                        ? "South India"
                        : "NYC"}
                </button>
              ))}
            </div>
          </div>

          <div className="composer-chips-wrap">
            {originPalette.map((code) => {
              const selected = draft.origins.includes(code);
              return (
                <button
                  key={code}
                  type="button"
                  className={`airport-toggle ${selected ? "airport-toggle--on" : ""}`}
                  onClick={() => toggleOrigin(code)}
                  title={AIRPORTS[code]?.name ?? code}
                >
                  <strong className="tabular">{code}</strong>
                  {AIRPORTS[code]?.city && <span>{AIRPORTS[code].city}</span>}
                </button>
              );
            })}
            <input
              type="text"
              aria-label="Add origin IATA code"
              className="iata-inline-input tabular"
              placeholder="+ IATA"
              value={originInput}
              onChange={(e) => setOriginInput(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === ",") {
                  e.preventDefault();
                  addOriginsFromInput();
                }
              }}
              onBlur={addOriginsFromInput}
            />
          </div>
        </div>

        <button
          type="button"
          id="swap-route-btn"
          className="swap-circle-btn"
          onClick={handleSwap}
          title="Swap departure and destination hubs"
          aria-label="Swap departure and destination hubs"
        >
          <IconSwap size={15} />
        </button>

        <div className="composer-hub-box">
          <div className="composer-hub-head">
            <span className="control-label">
              To ({draft.destinations.length}{" "}
              {draft.destinations.length === 1 ? "airport" : "airports"})
            </span>
            <div className="quick-region-links">
              <button
                type="button"
                className="quiet-chip-btn"
                onClick={() =>
                  onChangeDraft((prev) => ({ ...prev, destinations: ["JFK", "EWR"] }))
                }
              >
                JFK + EWR
              </button>
              <button
                type="button"
                className="quiet-chip-btn"
                onClick={() =>
                  onChangeDraft((prev) => ({
                    ...prev,
                    destinations: ["DEL", "BOM", "AMD", "BLR", "HYD", "MAA", "CCU"],
                  }))
                }
              >
                All 7 India
              </button>
            </div>
          </div>

          <div className="composer-chips-wrap">
            {destPalette.map((code) => {
              const selected = draft.destinations.includes(code);
              return (
                <button
                  key={code}
                  type="button"
                  className={`airport-toggle ${selected ? "airport-toggle--on" : ""}`}
                  onClick={() => toggleDest(code)}
                  title={AIRPORTS[code]?.name ?? code}
                >
                  <strong className="tabular">{code}</strong>
                  {AIRPORTS[code]?.city && <span>{AIRPORTS[code].city}</span>}
                </button>
              );
            })}
            <input
              type="text"
              aria-label="Add destination IATA code"
              className="iata-inline-input tabular"
              placeholder="+ IATA"
              value={destInput}
              onChange={(e) => setDestInput(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === ",") {
                  e.preventDefault();
                  addDestsFromInput();
                }
              }}
              onBlur={addDestsFromInput}
            />
          </div>
        </div>
      </div>

      {/* Row 2: Trip Type, Dates, Currency */}
      <div className="composer-row">
        <div className="control-group">
          <span className="control-label">Trip</span>
          <div className="segmented" role="group" aria-label="Trip type">
            <button
              type="button"
              id="trip-one-way-btn"
              className={`segmented-item ${draft.tripType === "one_way" ? "segmented-item--active" : ""}`}
              onClick={() =>
                onChangeDraft((prev) => ({ ...prev, tripType: "one_way" as TripType }))
              }
            >
              One-way
            </button>
            <button
              type="button"
              id="trip-round-trip-btn"
              className={`segmented-item ${draft.tripType === "round_trip" ? "segmented-item--active" : ""}`}
              onClick={() =>
                onChangeDraft((prev) => ({ ...prev, tripType: "round_trip" as TripType }))
              }
            >
              Round-trip
            </button>
          </div>
        </div>

        <div className="control-group">
          <span className="control-label">Dates</span>
          <div className="segmented" role="group" aria-label="Date range">
            <button
              type="button"
              id="dates-all-live-btn"
              className={`segmented-item ${selectedDateMode === "all" ? "segmented-item--active" : ""}`}
              onClick={() => onChangeDateMode("all")}
            >
              All live ({availableLiveDates.length})
            </button>
            <button
              type="button"
              id="dates-single-btn"
              className={`segmented-item ${selectedDateMode === "single" ? "segmented-item--active" : ""}`}
              onClick={() => onChangeDateMode("single")}
            >
              Specific date
            </button>
          </div>
        </div>

        {selectedDateMode === "single" && (
          <div className="control-group">
            <label htmlFor="outbound-date-input" className="control-label">
              Departure date
            </label>
            <input
              id="outbound-date-input"
              type="date"
              className="field-input tabular"
              value={outboundDate}
              onChange={(e) => onChangeOutboundDate(e.target.value)}
            />
          </div>
        )}

        {draft.tripType === "round_trip" && (
          <div className="control-group">
            <label htmlFor="return-date-input" className="control-label">
              Return date
            </label>
            <input
              id="return-date-input"
              type="date"
              className="field-input tabular"
              value={returnDate}
              min={outboundDate}
              onChange={(e) => onChangeReturnDate(e.target.value)}
            />
          </div>
        )}

        <div className="control-group">
          <span className="control-label">Currency</span>
          <div className="segmented" role="group" aria-label="Currency">
            <button
              type="button"
              className={`segmented-item ${draft.currency === "USD" ? "segmented-item--active" : ""}`}
              onClick={() =>
                onChangeDraft((prev) => ({ ...prev, currency: "USD" as CurrencyCode }))
              }
            >
              USD $
            </button>
            <button
              type="button"
              className={`segmented-item ${draft.currency === "INR" ? "segmented-item--active" : ""}`}
              onClick={() =>
                onChangeDraft((prev) => ({ ...prev, currency: "INR" as CurrencyCode }))
              }
            >
              INR ₹
            </button>
          </div>
        </div>
      </div>

      {/* Live synced dates strip */}
      {availableLiveDates.length > 0 && (
        <div className="date-range-preview tabular">
          <span>Live synced dates:</span>
          {availableLiveDates.map((d) => (
            <button
              key={d}
              type="button"
              className={`date-preview-chip ${
                selectedDateMode === "single" && outboundDate === d
                  ? "date-preview-chip--active"
                  : ""
              }`}
              onClick={() => {
                onChangeDateMode("single");
                onChangeOutboundDate(d);
              }}
            >
              {formatDateShort(d)}
            </button>
          ))}
          <a
            href={REFRESH_WORKFLOW_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-link-btn"
            style={{ fontSize: 12, marginLeft: 4, display: "inline-flex", alignItems: "center", gap: 3, textDecoration: "none" }}
          >
            <span>Fetch other dates</span>
            <IconExternal size={11} />
          </a>
        </div>
      )}

      {/* Row 3: Core Preset Filters Inline + Collapsible More Filters */}
      <div className="composer-constraints-row">
        <div className="filter-inline-group">
          <label htmlFor="composer-stops">Stops:</label>
          <select
            id="composer-stops"
            className="filter-select-compact"
            value={draft.stops}
            onChange={(e) =>
              onChangeDraft((prev) => ({
                ...prev,
                stops: Number(e.target.value) as StopsLimit,
              }))
            }
          >
            <option value={2}>≤1 stop</option>
            <option value={1}>Nonstop only</option>
            <option value={0}>Any stops</option>
          </select>
        </div>

        <div className="filter-inline-group">
          <label htmlFor="composer-maxdur">Max trip:</label>
          <select
            id="composer-maxdur"
            className="filter-select-compact tabular"
            value={draft.maxDurationMinutes ?? 0}
            onChange={(e) => {
              const val = Number(e.target.value);
              onChangeDraft((prev) => ({
                ...prev,
                maxDurationMinutes: val > 0 ? val : null,
              }));
            }}
          >
            <option value={1200}>≤20h</option>
            <option value={1440}>≤24h</option>
            <option value={1680}>≤28h</option>
            <option value={1800}>≤30h</option>
            <option value={2160}>≤36h</option>
            <option value={0}>Any duration</option>
          </select>
        </div>

        <div className="filter-inline-group">
          <label htmlFor="composer-window">Departs:</label>
          <select
            id="composer-window"
            className="filter-select-compact"
            value={activeWindowId}
            onChange={(e) => {
              const picked = WINDOW_MODES.find((w) => w.id === e.target.value);
              if (!picked) return;
              onChangeDraft((prev) => ({
                ...prev,
                departureWindow: {
                  enabled: picked.enabled,
                  startHour: picked.startHour,
                  endHour: picked.endHour,
                  includeNextDayEarlyMorning:
                    picked.startHour > picked.endHour
                      ? prev.departureWindow.includeNextDayEarlyMorning
                      : false,
                },
              }));
            }}
          >
            {WINDOW_MODES.map((w) => (
              <option key={w.id} value={w.id}>
                {w.label}
              </option>
            ))}
          </select>

          {wrapAround && (
            <label
              className="inline-checkbox-label tabular"
              title="Also include 00:00–04:00 departures from the next calendar morning"
            >
              <input
                type="checkbox"
                checked={draft.departureWindow.includeNextDayEarlyMorning}
                onChange={(e) =>
                  onChangeDraft((prev) => ({
                    ...prev,
                    departureWindow: {
                      ...prev.departureWindow,
                      includeNextDayEarlyMorning: e.target.checked,
                    },
                  }))
                }
              />
              <span>+next-day 00:00–{formatHourShort(draft.departureWindow.endHour)}</span>
            </label>
          )}
        </div>

        <button
          type="button"
          id="toggle-more-filters-btn"
          className="btn btn-ghost btn-xs"
          style={{ marginLeft: "auto" }}
          onClick={() => setMoreOpen((v) => !v)}
          aria-expanded={moreOpen}
        >
          <IconSliders size={13} />
          <span>
            More filters{advancedActiveCount > 0 ? ` (${advancedActiveCount})` : ""}
          </span>
          {moreOpen ? <IconChevronUp size={13} /> : <IconChevronDown size={13} />}
        </button>
      </div>

      {/* Collapsible Advanced Filters */}
      {moreOpen && (
        <div className="composer-advanced-drawer">
          <div className="form-field">
            <span className="control-label">
              Avoid transit hubs (e.g. UK/Schengen transit-visa airports)
            </span>
            <div className="composer-chips-wrap">
              {COMMON_EXCLUDE_TRANSIT_HUBS.map((hub) => {
                const active = draft.excludeConnections.includes(hub.code);
                return (
                  <button
                    key={hub.code}
                    type="button"
                    className={`airport-toggle ${active ? "airport-toggle--warn" : ""}`}
                    onClick={() =>
                      onChangeDraft((prev) => ({
                        ...prev,
                        excludeConnections: active
                          ? prev.excludeConnections.filter((c) => c !== hub.code)
                          : [...prev.excludeConnections, hub.code],
                      }))
                    }
                  >
                    <strong className="tabular">{hub.code}</strong>
                    <span>{hub.note}</span>
                  </button>
                );
              })}
              <input
                type="text"
                className="iata-inline-input tabular"
                placeholder="+ Avoid"
                value={customExcludeInput}
                onChange={(e) => setCustomExcludeInput(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === ",") {
                    e.preventDefault();
                    const parsed = normalizeIataList(customExcludeInput);
                    if (parsed.length > 0) {
                      onChangeDraft((prev) => ({
                        ...prev,
                        excludeConnections: Array.from(
                          new Set([...prev.excludeConnections, ...parsed])
                        ),
                      }));
                      setCustomExcludeInput("");
                    }
                  }
                }}
              />
            </div>
          </div>

          <div className="form-grid-3">
            <div className="form-field">
              <label htmlFor="adv-cabin" className="control-label">
                Cabin class (for deep links)
              </label>
              <select
                id="adv-cabin"
                className="field-select"
                value={draft.travelClass}
                onChange={(e) =>
                  onChangeDraft((prev) => ({
                    ...prev,
                    travelClass: Number(e.target.value) as TravelClass,
                  }))
                }
              >
                <option value={1}>Economy</option>
                <option value={2}>Premium Economy</option>
                <option value={3}>Business</option>
                <option value={4}>First</option>
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="adv-inc-airlines" className="control-label">
                Only airlines (optional)
              </label>
              <input
                id="adv-inc-airlines"
                type="text"
                className="field-input"
                placeholder="e.g. QR, EK, AI, EY"
                value={draft.includeAirlines.join(", ")}
                onChange={(e) => {
                  const inc = normalizeAirlineList(e.target.value);
                  onChangeDraft((prev) => ({
                    ...prev,
                    includeAirlines: inc,
                    excludeAirlines: inc.length > 0 ? [] : prev.excludeAirlines,
                  }));
                }}
              />
            </div>

            <div className="form-field">
              <label htmlFor="adv-exc-airlines" className="control-label">
                Exclude airlines
              </label>
              <input
                id="adv-exc-airlines"
                type="text"
                className="field-input"
                placeholder="e.g. BA, LH"
                disabled={draft.includeAirlines.length > 0}
                value={draft.excludeAirlines.join(", ")}
                onChange={(e) =>
                  onChangeDraft((prev) => ({
                    ...prev,
                    excludeAirlines: normalizeAirlineList(e.target.value),
                  }))
                }
              />
            </div>
          </div>
        </div>
      )}

      {/* Single Primary Footer Bar with ONE Search Button */}
      <div className="composer-footer">
        <div className="composer-footer-left">
          <div className="quota-estimate-note tabular">
            <span>Live Google Flights snapshot</span>
            {syncedAgo && <strong>· synced {syncedAgo}</strong>}
            <span style={{ color: "var(--ink-muted)" }}>· instant filtering (0 calls)</span>
          </div>

          {searchFeedback && (
            <span className="search-feedback-pill" role="status" aria-live="polite">
              {searchFeedback}
            </span>
          )}
        </div>

        <button
          type="button"
          id="search-flights-btn"
          className="btn btn-primary btn-lg"
          onClick={onSearch}
        >
          <IconSearch size={15} />
          <span>Search flights</span>
        </button>
      </div>
    </section>
  );
}
