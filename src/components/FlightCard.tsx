"use client";

import React, { useState } from "react";
import { getAirportCity } from "@/lib/airports";
import {
  buildGoogleFlightsUrl,
  buildSkyscannerUrl,
  formatDateShort,
  formatDuration,
  formatPrice,
  formatStopsLabel,
} from "@/lib/flight-utils";
import type {
  CurrencyCode,
  FlightItinerary,
  ReturnFlightsResponse,
  SerpApiAccountInfo,
  StopsLimit,
  TravelClass,
  TripType,
} from "@/lib/types";
import { IconChevronDown, IconChevronUp, IconExternal, IconReturn } from "./Icons";

interface FlightCardProps {
  itinerary: FlightItinerary;
  apiBase: string;
  personalApiKey: string;
  tripType: TripType;
  fallbackReturnDate?: string;
  travelClass: TravelClass;
  stopsLimit: StopsLimit;
  currency: CurrencyCode;
  maxDurationMinutes: number | null;
  excludeConnections: string[];
  carryOnBags: number;
  onReturnLookupDone: (calls: number, account: SerpApiAccountInfo | null) => void;
}

export function FlightCard({
  itinerary,
  apiBase,
  personalApiKey,
  tripType,
  fallbackReturnDate,
  travelClass,
  stopsLimit,
  currency,
  maxDurationMinutes,
  excludeConnections,
  carryOnBags,
  onReturnLookupDone,
}: FlightCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [returnsOpen, setReturnsOpen] = useState(false);
  const [loadingReturns, setLoadingReturns] = useState(false);
  const [returnsData, setReturnsData] = useState<ReturnFlightsResponse | null>(null);
  const [returnsError, setReturnsError] = useState<string | null>(null);

  const effectiveReturnDate = itinerary.returnDate ?? fallbackReturnDate;

  const googleUrl = buildGoogleFlightsUrl({
    origin: itinerary.originCode,
    destination: itinerary.destinationCode,
    outboundDate: itinerary.departureDate,
    returnDate: tripType === "round_trip" ? effectiveReturnDate : undefined,
    tripType,
    travelClass,
    currency,
    itinerary,
  });

  const skyscannerUrl = buildSkyscannerUrl({
    origin: itinerary.originCode,
    destination: itinerary.destinationCode,
    outboundDate: itinerary.departureDate,
    returnDate: tripType === "round_trip" ? effectiveReturnDate : undefined,
    tripType,
    travelClass,
    stops: stopsLimit,
    currency,
    itinerary,
  });

  const layoverSummary = itinerary.layovers
    .map((l) => `${l.airportCode} ${formatDuration(l.durationMinutes)}`)
    .join(", ");

  const handleToggleReturns = async () => {
    if (returnsOpen) {
      setReturnsOpen(false);
      return;
    }
    setReturnsOpen(true);
    if (returnsData || !itinerary.departureToken || !effectiveReturnDate) return;

    setLoadingReturns(true);
    setReturnsError(null);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (personalApiKey.trim().length > 8) {
        headers["x-serpapi-key"] = personalApiKey.trim();
      }
      const res = await fetch(`${apiBase}/api/flights`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          action: "returns",
          payload: {
            departureToken: itinerary.departureToken,
            originCode: itinerary.originCode,
            destinationCode: itinerary.destinationCode,
            outboundDate: itinerary.departureDate,
            returnDate: effectiveReturnDate,
            travelClass,
            currency,
            carryOnBags,
            stops: stopsLimit,
            maxDurationMinutes,
            excludeConnections,
          },
        }),
      });
      const json = (await res.json()) as ReturnFlightsResponse & { error?: string };
      if (!res.ok || json.error) {
        throw new Error(json.error || "Unable to fetch matching return legs.");
      }
      setReturnsData(json);
      onReturnLookupDone(json.apiCallsUsed, json.account ?? null);
    } catch (err) {
      setReturnsError(err instanceof Error ? err.message : "Failed to load return flights.");
    } finally {
      setLoadingReturns(false);
    }
  };

  const canLoadReturns =
    tripType === "round_trip" && Boolean(itinerary.departureToken) && Boolean(effectiveReturnDate);

  return (
    <article
      className="flight-card"
      data-feedback-region={`Flight · ${itinerary.originCode} → ${itinerary.destinationCode} (${formatPrice(itinerary.price, itinerary.currency)})`}
      data-feedback-categories="pricing:Pricing Quirk,route:Route / Hub,bug:Bug,ux:Design / UX"
    >
      <div className="flight-card-main">
        {/* Route Origin -> Dest */}
        <div className="flight-route-col">
          <span className="route-pill tabular">
            <span className="route-pill-origin">{itinerary.originCode}</span>
            <span aria-hidden="true">→</span>
            <span>{itinerary.destinationCode}</span>
          </span>
          <span className="route-cities">
            {getAirportCity(itinerary.originCode)} to {getAirportCity(itinerary.destinationCode)}
          </span>
        </div>

        {/* Times & Airline */}
        <div className="flight-times-col">
          <div className="flight-time-range tabular">
            <span>{itinerary.departureTime}</span>
            <span style={{ color: "var(--ink-muted)", fontWeight: 400 }}>→</span>
            <span>
              {itinerary.arrivalTime}
              {itinerary.arrivalDayOffset > 0 && (
                <sup className="day-offset-sup">+{itinerary.arrivalDayOffset}</sup>
              )}
            </span>
            {itinerary.isNextDayDeparture && (
              <span
                className="next-day-tag"
                title={`Departs early morning on ${formatDateShort(itinerary.departureDate)}`}
              >
                +1d dep
              </span>
            )}
          </div>
          <div className="flight-airline-line">
            <span>{itinerary.airlines.join(" · ")}</span>
            {itinerary.flightNumbers.length > 0 && (
              <span className="flight-numbers tabular">
                {itinerary.flightNumbers.join(", ")}
              </span>
            )}
          </div>
        </div>

        {/* Total Duration & Stops */}
        <div className="flight-duration-col">
          <span className="flight-duration-val tabular">
            {formatDuration(itinerary.totalDurationMinutes)}
          </span>
          <div className="flight-stops-meta">
            {itinerary.stops === 0 ? (
              <span className="badge badge--sage">Nonstop</span>
            ) : (
              <>
                <span className="badge badge--neutral">{formatStopsLabel(itinerary.stops)}</span>
                {layoverSummary && <span className="tabular">{layoverSummary}</span>}
              </>
            )}
          </div>
        </div>

        {/* Price & Price Level */}
        <div className="flight-price-col">
          <span className="flight-price-val tabular">
            {formatPrice(itinerary.price, itinerary.currency)}
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {itinerary.priceLevel === "low" && (
              <span className="badge badge--sage">Low fare</span>
            )}
            {itinerary.priceLevel === "typical" && (
              <span className="badge badge--neutral">Typical</span>
            )}
            {itinerary.priceLevel === "high" && (
              <span className="badge badge--amber">High</span>
            )}
            <span className="flight-price-note">
              {tripType === "round_trip" ? "round-trip" : "one-way"}
            </span>
          </div>
        </div>

        {/* Expand Toggle */}
        <div className="flight-actions-col">
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
          >
            <span>{expanded ? "Hide" : "Legs"}</span>
            {expanded ? <IconChevronUp size={13} /> : <IconChevronDown size={13} />}
          </button>
        </div>
      </div>

      {/* Footer */}
      <div className="flight-card-footer">
        <div className="flight-footer-left">
          <span style={{ fontSize: 12, color: "var(--ink-muted)" }} className="tabular">
            Departs {formatDateShort(itinerary.departureDate)}
            {tripType === "round_trip" && effectiveReturnDate
              ? ` · Returns ${formatDateShort(effectiveReturnDate)}`
              : ""}
            {itinerary.carbonEmissionsKg
              ? ` · ${itinerary.carbonEmissionsKg} kg CO₂e`
              : ""}
          </span>

          {canLoadReturns && (
            <button
              type="button"
              className="btn btn-subtle btn-xs"
              onClick={handleToggleReturns}
            >
              <IconReturn size={12} />
              <span>
                {returnsOpen
                  ? "Hide return legs"
                  : returnsData
                    ? "Show return legs"
                    : "View return flights (1 call)"}
              </span>
            </button>
          )}
        </div>

        <div className="flight-footer-links">
          <a
            href={googleUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="verify-link verify-link--accent"
          >
            <span>Open on Google Flights</span>
            <IconExternal size={12} />
          </a>
          <a
            href={skyscannerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="verify-link"
          >
            <span>Check on Skyscanner</span>
            <IconExternal size={12} />
          </a>
        </div>
      </div>

      {/* Expanded Segment Timeline */}
      {expanded && (
        <div className="flight-details-drawer">
          <div className="leg-timeline">
            {itinerary.legs.map((leg, idx) => {
              const layoverAfter = itinerary.layovers[idx];
              const depParts = leg.departureTime.split(" ");
              const arrParts = leg.arrivalTime.split(" ");
              return (
                <React.Fragment key={`${leg.flightNumber}-${idx}`}>
                  <div className="leg-row">
                    <div className="leg-times tabular">
                      <div>
                        {depParts[1] ?? leg.departureTime} → {arrParts[1] ?? leg.arrivalTime}
                      </div>
                      <div className="leg-date-muted">
                        {formatDateShort(depParts[0] ?? itinerary.departureDate)}
                      </div>
                    </div>
                    <div className="leg-route-info">
                      <span className="leg-route-title">
                        {leg.departureAirportCode} ({leg.departureAirportName}) →{" "}
                        {leg.arrivalAirportCode} ({leg.arrivalAirportName})
                      </span>
                      <span className="leg-meta-line">
                        {leg.airline} {leg.flightNumber}
                        {leg.airplane ? ` · ${leg.airplane}` : ""}
                        {leg.legroom ? ` · ${leg.legroom} legroom` : ""}
                        {leg.overnight ? " · Overnight" : ""}
                      </span>
                    </div>
                    <span className="leg-duration-pill tabular">
                      {formatDuration(leg.durationMinutes)}
                    </span>
                  </div>

                  {layoverAfter && (
                    <div className="layover-banner tabular">
                      <span>
                        Layover in <strong>{layoverAfter.airportCode}</strong> (
                        {layoverAfter.airportName})
                      </span>
                      <span>
                        {formatDuration(layoverAfter.durationMinutes)}
                        {layoverAfter.overnight ? " · Overnight" : ""}
                      </span>
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>
      )}

      {/* On-Demand Live Round-Trip Return Legs Drawer */}
      {returnsOpen && (
        <div className="returns-section">
          <div className="returns-header">
            <span className="returns-title">
              Matching return flights · {itinerary.destinationCode} → {itinerary.originCode} (
              {effectiveReturnDate ? formatDateShort(effectiveReturnDate) : ""})
            </span>
            {returnsData && (
              <span className="badge badge--neutral">
                {returnsData.cached ? "Cached (0 calls)" : "Live return fares"}
              </span>
            )}
          </div>

          {loadingReturns && (
            <div style={{ fontSize: 13, color: "var(--ink-secondary)", padding: "8px 0" }}>
              Fetching matching return legs via departure token…
            </div>
          )}

          {returnsError && (
            <div className="notice-bar notice-bar--error">{returnsError}</div>
          )}

          {returnsData && returnsData.returns.length === 0 && (
            <div style={{ fontSize: 13, color: "var(--ink-secondary)" }}>
              No return legs matched the current constraints for this outbound itinerary.
            </div>
          )}

          {returnsData &&
            returnsData.returns.slice(0, 6).map((ret) => {
              const pairGoogleUrl = buildGoogleFlightsUrl({
                origin: itinerary.originCode,
                destination: itinerary.destinationCode,
                outboundDate: itinerary.departureDate,
                returnDate: ret.departureDate || effectiveReturnDate,
                tripType: "round_trip",
                travelClass,
                currency,
                itinerary,
                returnItinerary: ret,
              });
              return (
                <div key={ret.id} className="return-option-row">
                  <div
                    className="tabular"
                    style={{ fontWeight: 600, fontSize: 13.5, whiteSpace: "nowrap" }}
                  >
                    {ret.departureTime} → {ret.arrivalTime}
                    {ret.arrivalDayOffset > 0 && (
                      <sup className="day-offset-sup">+{ret.arrivalDayOffset}</sup>
                    )}
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--ink-secondary)" }}>
                    <strong style={{ color: "var(--ink)" }}>{ret.airlines.join(" · ")}</strong>{" "}
                    <span className="tabular" style={{ color: "var(--ink-muted)" }}>
                      {ret.flightNumbers.join(", ")}
                    </span>
                  </div>
                  <div className="tabular" style={{ fontSize: 12.5, color: "var(--ink-secondary)" }}>
                    {formatDuration(ret.totalDurationMinutes)} ·{" "}
                    {ret.stops === 0
                      ? "Nonstop"
                      : ret.layovers
                          .map((l) => `${l.airportCode} ${formatDuration(l.durationMinutes)}`)
                          .join(", ")}
                  </div>
                  <div className="return-option-price-col">
                    <span
                      className="tabular"
                      style={{
                        fontFamily: "var(--font-serif)",
                        fontSize: 18,
                        fontWeight: 500,
                      }}
                    >
                      {formatPrice(ret.price, ret.currency)}
                    </span>
                    <a
                      href={pairGoogleUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="verify-link verify-link--accent"
                      title="Open this exact outbound + return itinerary on Google Flights"
                    >
                      <span>Book</span>
                      <IconExternal size={11} />
                    </a>
                  </div>
                </div>
              );
            })}
        </div>
      )}
    </article>
  );
}
