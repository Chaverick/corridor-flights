export interface AirportInfo {
  code: string;
  city: string;
  name: string;
  country: string;
  region: string;
}

export interface HubGroup {
  id: string;
  label: string;
  country: string;
  codes: string[];
}

export const AIRPORTS: Record<string, AirportInfo> = {
  // India major hubs
  DEL: { code: "DEL", city: "Delhi", name: "Indira Gandhi Intl", country: "India", region: "India" },
  BOM: { code: "BOM", city: "Mumbai", name: "Chhatrapati Shivaji Intl", country: "India", region: "India" },
  AMD: { code: "AMD", city: "Ahmedabad", name: "Sardar Vallabhbhai Patel Intl", country: "India", region: "India" },
  BLR: { code: "BLR", city: "Bengaluru", name: "Kempegowda Intl", country: "India", region: "India" },
  HYD: { code: "HYD", city: "Hyderabad", name: "Rajiv Gandhi Intl", country: "India", region: "India" },
  MAA: { code: "MAA", city: "Chennai", name: "Chennai Intl", country: "India", region: "India" },
  CCU: { code: "CCU", city: "Kolkata", name: "Netaji Subhas Chandra Bose Intl", country: "India", region: "India" },
  COK: { code: "COK", city: "Kochi", name: "Cochin Intl", country: "India", region: "India" },
  GOI: { code: "GOI", city: "Goa", name: "Dabolim / Mopa", country: "India", region: "India" },
  PNQ: { code: "PNQ", city: "Pune", name: "Pune Intl", country: "India", region: "India" },
  ATQ: { code: "ATQ", city: "Amritsar", name: "Sri Guru Ram Dass Jee Intl", country: "India", region: "India" },

  // US East / NYC
  JFK: { code: "JFK", city: "New York", name: "John F. Kennedy Intl", country: "United States", region: "US East" },
  EWR: { code: "EWR", city: "Newark", name: "Newark Liberty Intl", country: "United States", region: "US East" },
  LGA: { code: "LGA", city: "New York", name: "LaGuardia", country: "United States", region: "US East" },
  BOS: { code: "BOS", city: "Boston", name: "Logan Intl", country: "United States", region: "US East" },
  IAD: { code: "IAD", city: "Washington DC", name: "Dulles Intl", country: "United States", region: "US East" },
  PHL: { code: "PHL", city: "Philadelphia", name: "Philadelphia Intl", country: "United States", region: "US East" },

  // US Central & South
  ORD: { code: "ORD", city: "Chicago", name: "O'Hare Intl", country: "United States", region: "US Central" },
  DFW: { code: "DFW", city: "Dallas", name: "Dallas/Fort Worth Intl", country: "United States", region: "US Central" },
  IAH: { code: "IAH", city: "Houston", name: "George Bush Intercontinental", country: "United States", region: "US Central" },
  ATL: { code: "ATL", city: "Atlanta", name: "Hartsfield-Jackson Intl", country: "United States", region: "US Central" },

  // US West
  SFO: { code: "SFO", city: "San Francisco", name: "San Francisco Intl", country: "United States", region: "US West" },
  LAX: { code: "LAX", city: "Los Angeles", name: "Los Angeles Intl", country: "United States", region: "US West" },
  SEA: { code: "SEA", city: "Seattle", name: "Seattle-Tacoma Intl", country: "United States", region: "US West" },
  SAN: { code: "SAN", city: "San Diego", name: "San Diego Intl", country: "United States", region: "US West" },

  // Common transit hubs
  DOH: { code: "DOH", city: "Doha", name: "Hamad Intl", country: "Qatar", region: "Middle East" },
  DXB: { code: "DXB", city: "Dubai", name: "Dubai Intl", country: "UAE", region: "Middle East" },
  AUH: { code: "AUH", city: "Abu Dhabi", name: "Zayed Intl", country: "UAE", region: "Middle East" },
  IST: { code: "IST", city: "Istanbul", name: "Istanbul Airport", country: "Turkey", region: "Europe" },
  LHR: { code: "LHR", city: "London", name: "Heathrow", country: "United Kingdom", region: "Europe" },
  CDG: { code: "CDG", city: "Paris", name: "Charles de Gaulle", country: "France", region: "Europe" },
  FRA: { code: "FRA", city: "Frankfurt", name: "Frankfurt Airport", country: "Germany", region: "Europe" },
  MUC: { code: "MUC", city: "Munich", name: "Munich Airport", country: "Germany", region: "Europe" },
  AMS: { code: "AMS", city: "Amsterdam", name: "Schiphol", country: "Netherlands", region: "Europe" },
  ZRH: { code: "ZRH", city: "Zurich", name: "Zurich Airport", country: "Switzerland", region: "Europe" },
  WAW: { code: "WAW", city: "Warsaw", name: "Chopin Airport", country: "Poland", region: "Europe" },
  FCO: { code: "FCO", city: "Rome", name: "Fiumicino", country: "Italy", region: "Europe" },
  YYZ: { code: "YYZ", city: "Toronto", name: "Pearson Intl", country: "Canada", region: "Canada" },
  SIN: { code: "SIN", city: "Singapore", name: "Changi", country: "Singapore", region: "Asia" },
  HKG: { code: "HKG", city: "Hong Kong", name: "Hong Kong Intl", country: "Hong Kong", region: "Asia" },
  KWI: { code: "KWI", city: "Kuwait City", name: "Kuwait Intl", country: "Kuwait", region: "Middle East" },
  RUH: { code: "RUH", city: "Riyadh", name: "King Khalid Intl", country: "Saudi Arabia", region: "Middle East" },
  JED: { code: "JED", city: "Jeddah", name: "King Abdulaziz Intl", country: "Saudi Arabia", region: "Middle East" },
};

export const HUB_GROUPS: HubGroup[] = [
  {
    id: "india-major",
    label: "India — 7 Major Hubs",
    country: "India",
    codes: ["DEL", "BOM", "AMD", "BLR", "HYD", "MAA", "CCU"],
  },
  {
    id: "india-west-north",
    label: "India — West & North",
    country: "India",
    codes: ["AMD", "BOM", "DEL", "PNQ", "GOI", "ATQ"],
  },
  {
    id: "india-south",
    label: "India — South",
    country: "India",
    codes: ["BLR", "HYD", "MAA", "COK"],
  },
  {
    id: "us-nyc",
    label: "New York Area",
    country: "United States",
    codes: ["JFK", "EWR", "LGA"],
  },
  {
    id: "us-east",
    label: "US East Coast",
    country: "United States",
    codes: ["JFK", "EWR", "BOS", "IAD", "PHL"],
  },
  {
    id: "us-west",
    label: "US West Coast",
    country: "United States",
    codes: ["SFO", "LAX", "SEA", "SAN"],
  },
  {
    id: "us-central",
    label: "US Central & South",
    country: "United States",
    codes: ["ORD", "DFW", "IAH", "ATL"],
  },
];

export const COMMON_EXCLUDE_TRANSIT_HUBS: Array<{ code: string; label: string; note: string }> = [
  { code: "LHR", label: "London (LHR)", note: "UK transit rules" },
  { code: "CDG", label: "Paris (CDG)", note: "Schengen transit" },
  { code: "FRA", label: "Frankfurt (FRA)", note: "Schengen transit" },
  { code: "AMS", label: "Amsterdam (AMS)", note: "Schengen transit" },
  { code: "MUC", label: "Munich (MUC)", note: "Schengen transit" },
  { code: "YYZ", label: "Toronto (YYZ)", note: "Canada transit" },
];

export function getAirportCity(code: string): string {
  return AIRPORTS[code.toUpperCase()]?.city ?? code.toUpperCase();
}

export function getAirportName(code: string): string {
  return AIRPORTS[code.toUpperCase()]?.name ?? code.toUpperCase();
}

export function normalizeIataList(input: string | string[]): string[] {
  const raw = Array.isArray(input) ? input : input.split(/[\s,;]+/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const code = item.trim().toUpperCase().replace(/[^A-Z]/g, "");
    if (code.length === 3 && !seen.has(code)) {
      seen.add(code);
      out.push(code);
    }
  }
  return out;
}

export function normalizeAirlineList(input: string | string[]): string[] {
  const raw = Array.isArray(input) ? input : input.split(/[\s,;]+/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const clean = item.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "");
    if (clean.length >= 2 && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}
