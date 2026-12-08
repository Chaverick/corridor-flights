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
  StopsLimit,
  TravelClass,
  TripType,
} from "@/lib/types";
import { IconChevronDown, IconChevronUp, IconExternal } from "./Icons";

interface FlightCardProps {
  itinerary: FlightItinerary;
  tripType: TripType;
  fallbackReturnDate?: string;
  travelClass: TravelClass;
  stopsLimit: StopsLimit;
  displayCurrency: CurrencyCode;
  displayPrice: number;
}

export function FlightCard({
  itinerary,
  tripType,
  fallbackReturnDate,
  travelClass,
  stopsLimit,
  displayCurrency,
  displayPrice,
}: FlightCardProps) {
  const [expanded, setExpanded] = useState(false);

  const effectiveReturnDate = itinerary.returnDate ?? fallbackReturnDate;

  const googleUrl = buildGoogleFlightsUrl({
    origin: itinerary.originCode,
    destination: itinerary.destinationCode,
    outboundDate: itinerary.departureDate,
    returnDate: tripType === "round_trip" ? effectiveReturnDate : undefined,
    tripType,
    currency: displayCurrency,
  });

  const skyscannerUrl = buildSkyscannerUrl({
    origin: itinerary.originCode,
    destination: itinerary.destinationCode,
    outboundDate: itinerary.departureDate,
    returnDate: tripType === "round_trip" ? effectiveReturnDate : undefined,
    tripType,
    travelClass,
    stops: stopsLimit,
  });

  const layoverSummary = itinerary.layovers
    .map((l) => `${l.airportCode} ${formatDuration(l.durationMinutes)}`)
    .join(", ");

  return (
    <article className="flight-card">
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
            {formatPrice(displayPrice, displayCurrency)}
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
    </article>
  );
}
