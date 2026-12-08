"use client";

import React from "react";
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
import { IconExternal } from "./Icons";

interface GroupedCityViewProps {
  itineraries: FlightItinerary[];
  tripType: TripType;
  fallbackReturnDate?: string;
  showDates: boolean;
  travelClass: TravelClass;
  stopsLimit: StopsLimit;
  currency: CurrencyCode;
  onIsolateOrigin: (originCode: string) => void;
}

export function GroupedCityView({
  itineraries,
  tripType,
  fallbackReturnDate,
  showDates,
  travelClass,
  stopsLimit,
  currency,
  onIsolateOrigin,
}: GroupedCityViewProps) {
  const groupsMap = new Map<string, FlightItinerary[]>();
  for (const item of itineraries) {
    const list = groupsMap.get(item.originCode);
    if (list) {
      list.push(item);
    } else {
      groupsMap.set(item.originCode, [item]);
    }
  }

  const groups = Array.from(groupsMap.entries()).sort((a, b) => {
    const aMin = Math.min(...a[1].map((f) => f.price));
    const bMin = Math.min(...b[1].map((f) => f.price));
    return aMin - bMin;
  });

  return (
    <div className="grouped-grid">
      {groups.map(([originCode, cityFlights]) => {
        const bestPrice = Math.min(...cityFlights.map((f) => f.price));
        const fastestMin = Math.min(...cityFlights.map((f) => f.totalDurationMinutes));

        return (
          <section key={originCode} className="city-group-card">
            <div className="city-group-head">
              <div className="city-group-title-wrap">
                <span className="city-group-code tabular">{originCode}</span>
                <h3 className="city-group-name">{getAirportCity(originCode)}</h3>
              </div>

              <div className="city-group-stats tabular">
                <div className="city-group-best-price">
                  from {formatPrice(bestPrice, currency)}
                </div>
                <div>
                  {cityFlights.length} {cityFlights.length === 1 ? "option" : "options"} · fastest{" "}
                  {formatDuration(fastestMin)}
                </div>
              </div>
            </div>

            <div className="city-group-rows">
              {cityFlights.slice(0, 4).map((flight) => {
                const effRet = flight.returnDate ?? fallbackReturnDate;
                const gUrl = buildGoogleFlightsUrl({
                  origin: flight.originCode,
                  destination: flight.destinationCode,
                  outboundDate: flight.departureDate,
                  returnDate: tripType === "round_trip" ? effRet : undefined,
                  tripType,
                  travelClass,
                  currency,
                  itinerary: flight,
                });

                const sUrl = buildSkyscannerUrl({
                  origin: flight.originCode,
                  destination: flight.destinationCode,
                  outboundDate: flight.departureDate,
                  returnDate: tripType === "round_trip" ? effRet : undefined,
                  tripType,
                  travelClass,
                  stops: stopsLimit,
                  currency,
                  itinerary: flight,
                });

                return (
                  <div key={flight.id} className="city-flight-row">
                    <div className="city-flight-row-top">
                      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        <div className="tabular" style={{ fontSize: 14.5, fontWeight: 600 }}>
                          {flight.departureTime} → {flight.arrivalTime}
                          {flight.arrivalDayOffset > 0 && (
                            <sup className="day-offset-sup">+{flight.arrivalDayOffset}</sup>
                          )}
                          <span
                            style={{
                              fontSize: 12,
                              fontWeight: 500,
                              color: "var(--ink-muted)",
                              marginLeft: 8,
                            }}
                          >
                            → {flight.destinationCode}
                          </span>
                          {showDates && (
                            <span
                              style={{
                                fontSize: 11.5,
                                fontWeight: 500,
                                color: "var(--ink-secondary)",
                                marginLeft: 7,
                              }}
                            >
                              {formatDateShort(flight.departureDate)}
                            </span>
                          )}
                          {flight.isNextDayDeparture && (
                            <span className="next-day-tag">+1d dep</span>
                          )}
                        </div>
                        <div style={{ fontSize: 12.5, color: "var(--ink-secondary)" }}>
                          {flight.airlines.join(" · ")}{" "}
                          <span className="tabular" style={{ color: "var(--ink-muted)" }}>
                            {flight.flightNumbers.join(", ")}
                          </span>
                        </div>
                      </div>

                      <div style={{ textAlign: "right" }}>
                        <div
                          className="tabular"
                          style={{
                            fontFamily: "var(--font-serif)",
                            fontSize: 20,
                            fontWeight: 500,
                            lineHeight: 1.1,
                          }}
                        >
                          {formatPrice(flight.price, flight.currency)}
                        </div>
                        {flight.priceLevel === "low" && (
                          <span className="badge badge--sage" style={{ marginTop: 3 }}>
                            Low fare
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="city-flight-row-bottom">
                      <div
                        style={{ display: "flex", alignItems: "center", gap: 6 }}
                        className="tabular"
                      >
                        <strong>{formatDuration(flight.totalDurationMinutes)}</strong>
                        <span>·</span>
                        {flight.stops === 0 ? (
                          <span className="badge badge--sage">Nonstop</span>
                        ) : (
                          <span>
                            {formatStopsLabel(flight.stops)}{" "}
                            {flight.layovers
                              .map((l) => `${l.airportCode} ${formatDuration(l.durationMinutes)}`)
                              .join(", ")}
                          </span>
                        )}
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <a
                          href={gUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="verify-link verify-link--accent"
                          style={{ padding: "3px 9px", fontSize: 11.5 }}
                        >
                          <span>Google</span>
                          <IconExternal size={11} />
                        </a>
                        <a
                          href={sUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="verify-link"
                          style={{ padding: "3px 9px", fontSize: 11.5 }}
                        >
                          <span>Skyscanner</span>
                          <IconExternal size={11} />
                        </a>
                      </div>
                    </div>
                  </div>
                );
              })}

              {cityFlights.length > 4 && (
                <div style={{ padding: "10px 18px", borderTop: "1px solid var(--border)" }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    onClick={() => onIsolateOrigin(originCode)}
                  >
                    View all {cityFlights.length} from {originCode} →
                  </button>
                </div>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
