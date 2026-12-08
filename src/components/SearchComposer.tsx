"use client";

import React, { useMemo, useState } from "react";
import {
  AIRPORTS,
  COMMON_EXCLUDE_TRANSIT_HUBS,
  HUB_GROUPS,
  normalizeAirlineList,
  normalizeIataList,
  searchAirports,
} from "@/lib/airports";
import {
  addDaysToIsoDate,
  diffDaysBetweenIsoDates,
  expandAsymmetricDates,
  formatDateShort,
  formatHourShort,
  isWrapAroundWindow,
  MAX_AIRPORTS_PER_SERPAPI_CALL,
} from "@/lib/flight-utils";
import type {
  CurrencyCode,
  StopsLimit,
  TravelClass,
  TravelPreset,
  TripType,
} from "@/lib/types";
import {
  IconCheck,
  IconChevronDown,
  IconChevronUp,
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
  outboundDate: string;
  minusDays: number;
  plusDays: number;
  returnDate: string;
  loading: boolean;
  searchFeedback: string | null;
  onSelectPreset: (preset: TravelPreset) => void;
  onChangeDraft: (updater: (prev: TravelPreset) => TravelPreset) => void;
  onSaveToActivePreset: () => void;
  onSaveAsNewPreset: (name: string) => void;
  onDeleteActivePreset: () => void;
  onResetDefaults: () => void;
  onChangeOutboundDate: (val: string) => void;
  onChangeMinusDays: (val: number) => void;
  onChangePlusDays: (val: number) => void;
  onChangeReturnDate: (val: string) => void;
  onSearch: () => void;
}

const WINDOW_MODES = [
  { id: "any", label: "Any time", enabled: false, startHour: 0, endHour: 23 },
  { id: "late", label: "Late night (23:00–04:00)", enabled: true, startHour: 23, endHour: 4 },
  { id: "evening", label: "Evening (18:00–23:59)", enabled: true, startHour: 18, endHour: 23 },
  { id: "early", label: "Early AM (00:00–06:00)", enabled: true, startHour: 0, endHour: 6 },
] as const;

interface HubFieldBoxProps {
  label: string;
  codes: string[];
  selectId: string;
  inputPlaceholder: string;
  onSetCodes: (codes: string[]) => void;
}

function HubFieldBox({
  label,
  codes,
  selectId,
  inputPlaceholder,
  onSetCodes,
}: HubFieldBoxProps) {
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);

  const matchingGroup = useMemo(() => {
    const set = new Set(codes);
    return (
      HUB_GROUPS.find(
        (g) => g.codes.length === codes.length && g.codes.every((c) => set.has(c))
      )?.id ?? ""
    );
  }, [codes]);

  const paletteCodes = useMemo(() => {
    const groupMatch = HUB_GROUPS.find((g) => g.codes.some((c) => codes.includes(c)));
    const base = groupMatch ? groupMatch.codes : [];
    return Array.from(new Set([...codes, ...base]));
  }, [codes]);

  const suggestions = useMemo(() => {
    if (!query.trim()) return [];
    return searchAirports(query, 6).filter((a) => !codes.includes(a.code));
  }, [query, codes]);

  const toggleCode = (code: string) => {
    const exists = codes.includes(code);
    if (exists && codes.length === 1) return;
    onSetCodes(exists ? codes.filter((c) => c !== code) : [...codes, code]);
  };

  const addCode = (code: string) => {
    const clean = code.toUpperCase();
    if (!codes.includes(clean)) {
      onSetCodes([...codes, clean]);
    }
    setQuery("");
  };

  const commitFreeText = () => {
    if (!query.trim()) return;
    const directIata = normalizeIataList(query);
    if (directIata.length > 0) {
      onSetCodes(Array.from(new Set([...codes, ...directIata])));
      setQuery("");
      return;
    }
    if (suggestions.length > 0) {
      addCode(suggestions[0].code);
    }
  };

  return (
    <div className="composer-hub-box" data-feedback-region={`${label} airports`}>
      <div className="composer-hub-head">
        <span className="control-label">
          {label} ({codes.length} {codes.length === 1 ? "airport" : "airports"})
        </span>
        <select
          id={selectId}
          aria-label={`Select country or region for ${label}`}
          className="country-region-select"
          value={matchingGroup}
          onChange={(e) => {
            const grp = HUB_GROUPS.find((g) => g.id === e.target.value);
            if (grp) onSetCodes([...grp.codes]);
          }}
        >
          <option value="">Pick country / region…</option>
          {HUB_GROUPS.map((g) => (
            <option key={g.id} value={g.id}>
              {g.label}
            </option>
          ))}
        </select>
      </div>

      <div className="composer-chips-wrap">
        {paletteCodes.map((code) => {
          const selected = codes.includes(code);
          return (
            <button
              key={code}
              type="button"
              className={`airport-toggle ${selected ? "airport-toggle--on" : ""}`}
              onClick={() => toggleCode(code)}
              title={AIRPORTS[code]?.name ?? code}
            >
              <strong className="tabular">{code}</strong>
              {AIRPORTS[code]?.city && <span>{AIRPORTS[code].city}</span>}
            </button>
          );
        })}

        <div className="airport-search-wrap">
          <input
            type="text"
            aria-label={`Add city, country, or IATA code to ${label}`}
            className="iata-inline-input iata-inline-input--wide"
            placeholder={inputPlaceholder}
            value={query}
            onFocus={() => setFocused(true)}
            onBlur={() => setTimeout(() => setFocused(false), 150)}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === ",") {
                e.preventDefault();
                commitFreeText();
              }
            }}
          />

          {focused && suggestions.length > 0 && (
            <div className="airport-autocomplete-menu" role="listbox">
              {suggestions.map((item) => (
                <button
                  key={item.code}
                  type="button"
                  role="option"
                  aria-selected={false}
                  className="airport-autocomplete-item"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    addCode(item.code);
                  }}
                >
                  <strong className="tabular">{item.code}</strong>
                  <span>
                    {item.city}, {item.country}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function SearchComposer({
  presets,
  activePresetId,
  draft,
  isDirty,
  outboundDate,
  minusDays,
  plusDays,
  returnDate,
  loading,
  searchFeedback,
  onSelectPreset,
  onChangeDraft,
  onSaveToActivePreset,
  onSaveAsNewPreset,
  onDeleteActivePreset,
  onResetDefaults,
  onChangeOutboundDate,
  onChangeMinusDays,
  onChangePlusDays,
  onChangeReturnDate,
  onSearch,
}: SearchComposerProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [savingNew, setSavingNew] = useState(false);
  const [newPresetName, setNewPresetName] = useState("");
  const [customExcludeInput, setCustomExcludeInput] = useState("");

  const activePreset = useMemo(
    () => presets.find((p) => p.id === activePresetId) ?? presets[0],
    [presets, activePresetId]
  );

  const selectedDates = useMemo(
    () => expandAsymmetricDates(outboundDate, minusDays, plusDays).slice(0, 7),
    [outboundDate, minusDays, plusDays]
  );

  const wrapAround = isWrapAroundWindow(draft.departureWindow);

  const tripLengthDays = useMemo(() => {
    if (draft.tripType !== "round_trip" || !outboundDate || !returnDate) return 14;
    return Math.max(1, diffDaysBetweenIsoDates(outboundDate, returnDate));
  }, [draft.tripType, outboundDate, returnDate]);

  // Exact live API call estimate matching our Worker's consecutive-date wrap-around optimization
  const estimatedCalls = useMemo(() => {
    const oBatches = Math.max(1, Math.ceil(draft.origins.length / MAX_AIRPORTS_PER_SERPAPI_CALL));
    const dBatches = Math.max(1, Math.ceil(draft.destinations.length / MAX_AIRPORTS_PER_SERPAPI_CALL));
    const basePerDate = oBatches * dBatches;
    const includeNextDay = wrapAround && draft.departureWindow.includeNextDayEarlyMorning;
    if (!includeNextDay) return selectedDates.length * basePerDate;
    if (draft.tripType === "one_way") {
      // Consecutive dates reuse date+1; only the final date needs an extra early-AM call
      return (selectedDates.length + 1) * basePerDate;
    }
    return selectedDates.length * 2 * basePerDate;
  }, [
    draft.origins.length,
    draft.destinations.length,
    draft.tripType,
    draft.departureWindow.includeNextDayEarlyMorning,
    wrapAround,
    selectedDates.length,
  ]);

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

  return (
    <section
      className="composer-shell"
      aria-label="Flight search composer and presets"
      data-feedback-region="Search composer"
    >
      {/* Compact Preset Pill Strip */}
      <div className="preset-strip" data-feedback-region="Saved presets bar">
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
            title="Restore default travel presets"
          >
            Reset
          </button>
        </div>
      </div>

      {/* Inline Global Country / City Route Editor: From ⇄ To */}
      <div className="composer-route-grid">
        <HubFieldBox
          label="From"
          codes={draft.origins}
          selectId="from-country-select"
          inputPlaceholder="+ City or IATA (e.g. SFO, London)"
          onSetCodes={(origins) => onChangeDraft((prev) => ({ ...prev, origins }))}
        />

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

        <HubFieldBox
          label="To"
          codes={draft.destinations}
          selectId="to-country-select"
          inputPlaceholder="+ City or IATA (e.g. LHR, Tokyo)"
          onSetCodes={(destinations) => onChangeDraft((prev) => ({ ...prev, destinations }))}
        />
      </div>

      {/* Row 2: Trip Type, Target Date, -m Days, +n Days, Return Date, Currency */}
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
          <label htmlFor="outbound-date-input" className="control-label">
            Target date
          </label>
          <input
            id="outbound-date-input"
            type="date"
            className="field-input tabular"
            value={outboundDate}
            onChange={(e) => onChangeOutboundDate(e.target.value)}
          />
        </div>

        <div className="control-group">
          <label htmlFor="minus-days-select" className="control-label">
            Earlier (−m days)
          </label>
          <select
            id="minus-days-select"
            className="field-select tabular"
            value={minusDays}
            onChange={(e) => onChangeMinusDays(Number(e.target.value))}
          >
            <option value={0}>0 days</option>
            <option value={1}>−1 day</option>
            <option value={2}>−2 days</option>
            <option value={3}>−3 days</option>
          </select>
        </div>

        <div className="control-group">
          <label htmlFor="plus-days-select" className="control-label">
            Later (+n days)
          </label>
          <select
            id="plus-days-select"
            className="field-select tabular"
            value={plusDays}
            onChange={(e) => onChangePlusDays(Number(e.target.value))}
          >
            <option value={0}>0 days</option>
            <option value={1}>+1 day</option>
            <option value={2}>+2 days</option>
            <option value={3}>+3 days</option>
          </select>
        </div>

        {draft.tripType === "round_trip" && (
          <div className="control-group">
            <label htmlFor="return-date-input" className="control-label">
              Return date ({tripLengthDays}d trip)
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

      {/* Selected date window preview */}
      {selectedDates.length > 1 && (
        <div className="date-range-preview tabular">
          <span>
            Searching {selectedDates.length} dates:
          </span>
          {selectedDates.map((d) => (
            <span key={d} className="date-preview-chip">
              {formatDateShort(d)}
              {draft.tripType === "round_trip"
                ? ` → ${formatDateShort(addDaysToIsoDate(d, tripLengthDays))}`
                : ""}
            </span>
          ))}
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
              title="Also pull 00:00–04:00 departures from the next calendar morning"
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
                Cabin class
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
              <label htmlFor="adv-layover-min" className="control-label">
                Min / Max layover (hours)
              </label>
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  id="adv-layover-min"
                  type="number"
                  min={0.5}
                  max={24}
                  step={0.5}
                  className="field-input tabular"
                  style={{ width: "50%" }}
                  placeholder="Min"
                  value={
                    draft.layoverMinMinutes !== null
                      ? String(+(draft.layoverMinMinutes / 60).toFixed(1))
                      : ""
                  }
                  onChange={(e) => {
                    const v = e.target.value.trim() ? Number(e.target.value) : null;
                    onChangeDraft((prev) => ({
                      ...prev,
                      layoverMinMinutes:
                        v !== null && Number.isFinite(v) ? Math.round(v * 60) : null,
                    }));
                  }}
                />
                <input
                  aria-label="Max layover hours"
                  type="number"
                  min={1}
                  max={24}
                  step={0.5}
                  className="field-input tabular"
                  style={{ width: "50%" }}
                  placeholder="Max"
                  value={
                    draft.layoverMaxMinutes !== null
                      ? String(+(draft.layoverMaxMinutes / 60).toFixed(1))
                      : ""
                  }
                  onChange={(e) => {
                    const v = e.target.value.trim() ? Number(e.target.value) : null;
                    onChangeDraft((prev) => ({
                      ...prev,
                      layoverMaxMinutes:
                        v !== null && Number.isFinite(v) ? Math.round(v * 60) : null,
                    }));
                  }}
                />
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="adv-bags" className="control-label">
                Carry-on bag
              </label>
              <select
                id="adv-bags"
                className="field-select"
                value={draft.carryOnBags}
                onChange={(e) =>
                  onChangeDraft((prev) => ({
                    ...prev,
                    carryOnBags: Number(e.target.value),
                  }))
                }
              >
                <option value={1}>1 carry-on included</option>
                <option value={0}>Not required</option>
              </select>
            </div>
          </div>

          <div className="form-grid-2">
            <div className="form-field">
              <label htmlFor="adv-inc-airlines" className="control-label">
                Only airlines / alliance (optional)
              </label>
              <input
                id="adv-inc-airlines"
                type="text"
                className="field-input"
                placeholder="e.g. QR, EK, AI, EY or ONEWORLD"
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
                Exclude airlines (if above is empty)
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

      {/* Single Primary Footer Bar with ONE Live Search Button */}
      <div className="composer-footer">
        <div className="composer-footer-left">
          <div className="quota-estimate-note tabular">
            <span>Est. live cost:</span>
            <strong>
              {estimatedCalls} {estimatedCalls === 1 ? "API call" : "API calls"}
            </strong>
            <span>
              ({draft.origins.length}→{draft.destinations.length} hubs
              {selectedDates.length > 1 ? ` · ${selectedDates.length} dates` : ""})
            </span>
            <span style={{ color: "var(--ink-muted)" }}>· 45m edge cache = 0 calls</span>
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
          disabled={loading}
        >
          <IconSearch size={15} />
          <span>
            {loading
              ? `Searching ${selectedDates.length} ${
                  selectedDates.length === 1 ? "date" : "dates"
                }…`
              : `Search flights · ${estimatedCalls} ${estimatedCalls === 1 ? "call" : "calls"}`}
          </span>
        </button>
      </div>
    </section>
  );
}
