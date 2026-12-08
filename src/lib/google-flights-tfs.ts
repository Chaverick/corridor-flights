/**
 * Offline deterministic Google Flights `tfs` protobuf deep-link builder.
 *
 * Encodes exact selected flight legs (origin, date, destination, airline IATA,
 * flight number) into Google Flights' URL-safe base64 `tfs` parameter so users
 * land directly on that exact itinerary's booking page (one-way or matched
 * round-trip) or with the exact outbound flight pre-selected (round-trip).
 */

import type { CurrencyCode, FlightItinerary, FlightLeg, TravelClass, TripType } from "./types";

const MAX_U64_VARINT = new Uint8Array([
  0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x01,
]);

const utf8 = new TextEncoder();

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

function varint(value: number): Uint8Array {
  const bytes: number[] = [];
  let v = Math.max(0, Math.floor(value));
  while (true) {
    const byte = v & 0x7f;
    v = Math.floor(v / 128);
    if (v > 0) {
      bytes.push(byte | 0x80);
    } else {
      bytes.push(byte);
      break;
    }
  }
  return new Uint8Array(bytes);
}

function tag(field: number, wire: number): Uint8Array {
  return varint((field << 3) | wire);
}

function varintField(field: number, value: number): Uint8Array {
  return concatBytes(tag(field, 0), varint(value));
}

function lengthDelim(field: number, payload: Uint8Array): Uint8Array {
  return concatBytes(tag(field, 2), varint(payload.length), payload);
}

function stringField(field: number, str: string): Uint8Array {
  return lengthDelim(field, utf8.encode(str));
}

function toUrlsafeBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i] as number);
  }
  const b64 =
    typeof btoa === "function"
      ? btoa(binary)
      : Buffer.from(bytes).toString("base64");
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

interface PhysicalLegSpec {
  origin: string;
  depDate: string;
  dest: string;
  airline: string;
  flightNumber: string;
}

function parseLegSpec(leg: FlightLeg, fallbackDate: string): PhysicalLegSpec | null {
  const origin = leg.departureAirportCode.trim().toUpperCase();
  const dest = leg.arrivalAirportCode.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(origin) || !/^[A-Z]{3}$/.test(dest)) return null;

  const dateMatch = leg.departureTime.match(/^(\d{4}-\d{2}-\d{2})/);
  const depDate = dateMatch ? dateMatch[1] : fallbackDate;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(depDate)) return null;

  // Parse "AI 101", "6E 1409", "MS974", etc.
  const rawFn = leg.flightNumber.trim().toUpperCase();
  let airline = leg.airlineCode.trim().toUpperCase();
  let flightNum = "";

  const fnMatch = rawFn.match(/^([A-Z0-9]{2})\s*[- ]?\s*([0-9]{1,5}[A-Z]?)$/);
  if (fnMatch) {
    if (!airline) airline = fnMatch[1];
    flightNum = fnMatch[2];
  } else {
    const digitsOnly = rawFn.replace(/[^0-9]/g, "");
    if (airline && digitsOnly) {
      flightNum = digitsOnly;
    }
  }

  if (!/^[A-Z0-9]{2}$/.test(airline) || !flightNum) return null;

  return { origin, depDate, dest, airline, flightNumber: flightNum };
}

function parseItineraryLegs(itinerary: FlightItinerary): PhysicalLegSpec[] | null {
  if (!itinerary.legs || itinerary.legs.length === 0) return null;
  const specs: PhysicalLegSpec[] = [];
  for (const leg of itinerary.legs) {
    const spec = parseLegSpec(leg, itinerary.departureDate);
    if (!spec) return null;
    specs.push(spec);
  }
  return specs;
}

function encodeTfsSegment(opts: {
  origin: string;
  dest: string;
  date: string;
  legs?: PhysicalLegSpec[];
  maxStops?: number | null;
  carriers?: string[];
  layoverAirports?: string[];
}): Uint8Array {
  let body = stringField(2, opts.date);

  if (opts.maxStops != null) {
    body = concatBytes(body, varintField(5, opts.maxStops));
  }
  for (const code of opts.carriers ?? []) {
    body = concatBytes(body, stringField(6, code));
  }
  for (const leg of opts.legs ?? []) {
    body = concatBytes(
      body,
      lengthDelim(
        4,
        concatBytes(
          stringField(1, leg.origin),
          stringField(2, leg.depDate),
          stringField(3, leg.dest),
          stringField(5, leg.airline),
          stringField(6, leg.flightNumber)
        )
      )
    );
  }
  // Origin airport (field 13: Place { entity_type = 1, entity_id = IATA })
  body = concatBytes(
    body,
    lengthDelim(13, concatBytes(varintField(1, 1), stringField(2, opts.origin)))
  );
  // Destination airport (field 14: Place { entity_type = 1, entity_id = IATA })
  body = concatBytes(
    body,
    lengthDelim(14, concatBytes(varintField(1, 1), stringField(2, opts.dest)))
  );

  for (const hub of opts.layoverAirports ?? []) {
    body = concatBytes(body, stringField(15, hub));
  }

  return lengthDelim(3, body);
}

function encodeTfsEnvelope(
  segmentsBytes: Uint8Array,
  opts: { isOneWay: boolean; seat: TravelClass; pinMaxU64: boolean }
): string {
  let payload = concatBytes(
    varintField(1, 28),
    varintField(2, 2),
    segmentsBytes,
    varintField(8, 1), // 1 adult passenger
    varintField(9, opts.seat),
    varintField(14, 1)
  );
  if (opts.pinMaxU64) {
    payload = concatBytes(
      payload,
      lengthDelim(16, concatBytes(tag(1, 0), MAX_U64_VARINT))
    );
  }
  payload = concatBytes(payload, varintField(19, opts.isOneWay ? 2 : 1));
  return toUrlsafeBase64(payload);
}

export interface ExactGoogleFlightsLinkParams {
  itinerary: FlightItinerary;
  returnItinerary?: FlightItinerary;
  returnDate?: string;
  tripType: TripType;
  travelClass: TravelClass;
  currency: CurrencyCode;
}

/**
 * Build a direct Google Flights deep link for a specific itinerary:
 * - One-way with flight numbers: opens `/travel/flights/booking?tfs=...` directly on that exact flight's booking screen.
 * - Round-trip with chosen return leg: opens `/travel/flights/booking?tfs=...` directly on the exact round-trip booking screen.
 * - Round-trip outbound only: opens `/travel/flights/search?tfs=...` with the exact outbound flight pre-selected so you pick a return leg.
 * - Fallback (if flight numbers are missing): opens `/travel/flights/search?tfs=...` filtered by exact airports, stops, carrier, and layover hubs.
 */
export function buildExactGoogleFlightsUrl(params: ExactGoogleFlightsLinkParams): string {
  const { itinerary, returnItinerary, returnDate, tripType, travelClass, currency } = params;
  const gl = currency === "INR" ? "IN" : "US";
  const outboundLegs = parseItineraryLegs(itinerary);
  const returnLegs = returnItinerary ? parseItineraryLegs(returnItinerary) : null;
  const isRoundTrip = tripType === "round_trip" && Boolean(returnDate || returnItinerary);

  if (outboundLegs && !isRoundTrip) {
    const seg = encodeTfsSegment({
      origin: outboundLegs[0].origin,
      dest: outboundLegs[outboundLegs.length - 1].dest,
      date: outboundLegs[0].depDate,
      legs: outboundLegs,
    });
    const tfs = encodeTfsEnvelope(seg, {
      isOneWay: true,
      seat: travelClass,
      pinMaxU64: true,
    });
    return `https://www.google.com/travel/flights/booking?tfs=${tfs}&curr=${currency}&hl=en&gl=${gl}`;
  }

  if (outboundLegs && isRoundTrip && returnLegs) {
    const outSeg = encodeTfsSegment({
      origin: outboundLegs[0].origin,
      dest: outboundLegs[outboundLegs.length - 1].dest,
      date: outboundLegs[0].depDate,
      legs: outboundLegs,
    });
    const retSeg = encodeTfsSegment({
      origin: returnLegs[0].origin,
      dest: returnLegs[returnLegs.length - 1].dest,
      date: returnLegs[0].depDate,
      legs: returnLegs,
    });
    const tfs = encodeTfsEnvelope(concatBytes(outSeg, retSeg), {
      isOneWay: false,
      seat: travelClass,
      pinMaxU64: true,
    });
    return `https://www.google.com/travel/flights/booking?tfs=${tfs}&curr=${currency}&hl=en&gl=${gl}`;
  }

  if (outboundLegs && isRoundTrip && returnDate) {
    const outSeg = encodeTfsSegment({
      origin: outboundLegs[0].origin,
      dest: outboundLegs[outboundLegs.length - 1].dest,
      date: outboundLegs[0].depDate,
      legs: outboundLegs,
    });
    const retSeg = encodeTfsSegment({
      origin: outboundLegs[outboundLegs.length - 1].dest,
      dest: outboundLegs[0].origin,
      date: returnDate,
    });
    const tfs = encodeTfsEnvelope(concatBytes(outSeg, retSeg), {
      isOneWay: false,
      seat: travelClass,
      pinMaxU64: true,
    });
    return `https://www.google.com/travel/flights/search?tfs=${tfs}&curr=${currency}&hl=en&gl=${gl}`;
  }

  // Fallback: filtered search URL with exact airports, stops, carriers & layovers pinned
  const carriers = Array.from(
    new Set(
      itinerary.legs
        .map((l) => l.airlineCode.trim().toUpperCase())
        .filter((c) => /^[A-Z0-9]{2}$/.test(c))
    )
  );
  const layoverHubs = Array.from(
    new Set(
      itinerary.layovers
        .map((l) => l.airportCode.trim().toUpperCase())
        .filter((c) => /^[A-Z]{3}$/.test(c))
    )
  );

  const outSeg = encodeTfsSegment({
    origin: itinerary.originCode.toUpperCase(),
    dest: itinerary.destinationCode.toUpperCase(),
    date: itinerary.departureDate,
    maxStops: itinerary.stops,
    carriers,
    layoverAirports: layoverHubs,
  });

  const segments =
    isRoundTrip && returnDate
      ? concatBytes(
          outSeg,
          encodeTfsSegment({
            origin: itinerary.destinationCode.toUpperCase(),
            dest: itinerary.originCode.toUpperCase(),
            date: returnDate,
          })
        )
      : outSeg;

  const tfs = encodeTfsEnvelope(segments, {
    isOneWay: !isRoundTrip,
    seat: travelClass,
    pinMaxU64: false,
  });

  return `https://www.google.com/travel/flights/search?tfs=${tfs}&curr=${currency}&hl=en&gl=${gl}`;
}
