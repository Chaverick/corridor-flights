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
  // India — Major Hubs
  DEL: { code: "DEL", city: "Delhi", name: "Indira Gandhi Intl", country: "India", region: "India" },
  BOM: { code: "BOM", city: "Mumbai", name: "Chhatrapati Shivaji Intl", country: "India", region: "India" },
  AMD: { code: "AMD", city: "Ahmedabad", name: "Sardar Vallabhbhai Patel Intl", country: "India", region: "India" },
  BLR: { code: "BLR", city: "Bengaluru", name: "Kempegowda Intl", country: "India", region: "India" },
  HYD: { code: "HYD", city: "Hyderabad", name: "Rajiv Gandhi Intl", country: "India", region: "India" },
  MAA: { code: "MAA", city: "Chennai", name: "Chennai Intl", country: "India", region: "India" },
  CCU: { code: "CCU", city: "Kolkata", name: "Netaji Subhas Chandra Bose Intl", country: "India", region: "India" },
  // India — Smaller International & Tier-2 Hubs (often cheaper fares!)
  ATQ: { code: "ATQ", city: "Amritsar", name: "Sri Guru Ram Dass Jee Intl", country: "India", region: "India" },
  IXC: { code: "IXC", city: "Chandigarh", name: "Shaheed Bhagat Singh Intl", country: "India", region: "India" },
  JAI: { code: "JAI", city: "Jaipur", name: "Jaipur Intl", country: "India", region: "India" },
  LKO: { code: "LKO", city: "Lucknow", name: "Chaudhary Charan Singh Intl", country: "India", region: "India" },
  COK: { code: "COK", city: "Kochi", name: "Cochin Intl", country: "India", region: "India" },
  PNQ: { code: "PNQ", city: "Pune", name: "Pune Intl", country: "India", region: "India" },
  NAG: { code: "NAG", city: "Nagpur", name: "Dr. Babasaheb Ambedkar Intl", country: "India", region: "India" },
  GOI: { code: "GOI", city: "Goa (Dabolim)", name: "Dabolim Intl", country: "India", region: "India" },
  GOX: { code: "GOX", city: "Goa (Mopa)", name: "Manohar Intl", country: "India", region: "India" },
  STV: { code: "STV", city: "Surat", name: "Surat Intl", country: "India", region: "India" },
  TRV: { code: "TRV", city: "Thiruvananthapuram", name: "Trivandrum Intl", country: "India", region: "India" },
  CCJ: { code: "CCJ", city: "Kozhikode", name: "Calicut Intl", country: "India", region: "India" },
  CJB: { code: "CJB", city: "Coimbatore", name: "Coimbatore Intl", country: "India", region: "India" },
  TRZ: { code: "TRZ", city: "Tiruchirappalli", name: "Trichy Intl", country: "India", region: "India" },
  BBI: { code: "BBI", city: "Bhubaneswar", name: "Biju Patnaik Intl", country: "India", region: "India" },
  GAU: { code: "GAU", city: "Guwahati", name: "Lokpriya Gopinath Bordoloi Intl", country: "India", region: "India" },

  // United States — East / NYC
  JFK: { code: "JFK", city: "New York", name: "John F. Kennedy Intl", country: "United States", region: "US East" },
  EWR: { code: "EWR", city: "Newark", name: "Newark Liberty Intl", country: "United States", region: "US East" },
  LGA: { code: "LGA", city: "New York", name: "LaGuardia", country: "United States", region: "US East" },
  BOS: { code: "BOS", city: "Boston", name: "Logan Intl", country: "United States", region: "US East" },
  IAD: { code: "IAD", city: "Washington DC", name: "Dulles Intl", country: "United States", region: "US East" },
  PHL: { code: "PHL", city: "Philadelphia", name: "Philadelphia Intl", country: "United States", region: "US East" },
  MIA: { code: "MIA", city: "Miami", name: "Miami Intl", country: "United States", region: "US East" },

  // United States — Central & South
  ORD: { code: "ORD", city: "Chicago", name: "O'Hare Intl", country: "United States", region: "US Central" },
  DFW: { code: "DFW", city: "Dallas", name: "Dallas/Fort Worth Intl", country: "United States", region: "US Central" },
  IAH: { code: "IAH", city: "Houston", name: "George Bush Intercontinental", country: "United States", region: "US Central" },
  ATL: { code: "ATL", city: "Atlanta", name: "Hartsfield-Jackson Intl", country: "United States", region: "US Central" },
  AUS: { code: "AUS", city: "Austin", name: "Austin-Bergstrom Intl", country: "United States", region: "US Central" },

  // United States — West
  SFO: { code: "SFO", city: "San Francisco", name: "San Francisco Intl", country: "United States", region: "US West" },
  LAX: { code: "LAX", city: "Los Angeles", name: "Los Angeles Intl", country: "United States", region: "US West" },
  SEA: { code: "SEA", city: "Seattle", name: "Seattle-Tacoma Intl", country: "United States", region: "US West" },
  SAN: { code: "SAN", city: "San Diego", name: "San Diego Intl", country: "United States", region: "US West" },
  SJC: { code: "SJC", city: "San Jose", name: "Mineta San Jose Intl", country: "United States", region: "US West" },

  // United Kingdom
  LHR: { code: "LHR", city: "London", name: "Heathrow", country: "United Kingdom", region: "United Kingdom" },
  LGW: { code: "LGW", city: "London", name: "Gatwick", country: "United Kingdom", region: "United Kingdom" },
  MAN: { code: "MAN", city: "Manchester", name: "Manchester Airport", country: "United Kingdom", region: "United Kingdom" },
  EDI: { code: "EDI", city: "Edinburgh", name: "Edinburgh Airport", country: "United Kingdom", region: "United Kingdom" },

  // Canada
  YYZ: { code: "YYZ", city: "Toronto", name: "Pearson Intl", country: "Canada", region: "Canada" },
  YVR: { code: "YVR", city: "Vancouver", name: "Vancouver Intl", country: "Canada", region: "Canada" },
  YUL: { code: "YUL", city: "Montreal", name: "Trudeau Intl", country: "Canada", region: "Canada" },

  // Europe
  CDG: { code: "CDG", city: "Paris", name: "Charles de Gaulle", country: "France", region: "Europe" },
  FRA: { code: "FRA", city: "Frankfurt", name: "Frankfurt Airport", country: "Germany", region: "Europe" },
  MUC: { code: "MUC", city: "Munich", name: "Munich Airport", country: "Germany", region: "Europe" },
  AMS: { code: "AMS", city: "Amsterdam", name: "Schiphol", country: "Netherlands", region: "Europe" },
  ZRH: { code: "ZRH", city: "Zurich", name: "Zurich Airport", country: "Switzerland", region: "Europe" },
  FCO: { code: "FCO", city: "Rome", name: "Fiumicino", country: "Italy", region: "Europe" },
  MAD: { code: "MAD", city: "Madrid", name: "Adolfo Suárez Barajas", country: "Spain", region: "Europe" },
  BCN: { code: "BCN", city: "Barcelona", name: "El Prat", country: "Spain", region: "Europe" },
  IST: { code: "IST", city: "Istanbul", name: "Istanbul Airport", country: "Turkey", region: "Europe" },
  WAW: { code: "WAW", city: "Warsaw", name: "Chopin Airport", country: "Poland", region: "Europe" },

  // Middle East
  DOH: { code: "DOH", city: "Doha", name: "Hamad Intl", country: "Qatar", region: "Middle East" },
  DXB: { code: "DXB", city: "Dubai", name: "Dubai Intl", country: "UAE", region: "Middle East" },
  AUH: { code: "AUH", city: "Abu Dhabi", name: "Zayed Intl", country: "UAE", region: "Middle East" },
  RUH: { code: "RUH", city: "Riyadh", name: "King Khalid Intl", country: "Saudi Arabia", region: "Middle East" },
  JED: { code: "JED", city: "Jeddah", name: "King Abdulaziz Intl", country: "Saudi Arabia", region: "Middle East" },
  KWI: { code: "KWI", city: "Kuwait City", name: "Kuwait Intl", country: "Kuwait", region: "Middle East" },

  // East & Southeast Asia
  NRT: { code: "NRT", city: "Tokyo", name: "Narita Intl", country: "Japan", region: "Japan" },
  HND: { code: "HND", city: "Tokyo", name: "Haneda", country: "Japan", region: "Japan" },
  KIX: { code: "KIX", city: "Osaka", name: "Kansai Intl", country: "Japan", region: "Japan" },
  SIN: { code: "SIN", city: "Singapore", name: "Changi", country: "Singapore", region: "SE Asia" },
  BKK: { code: "BKK", city: "Bangkok", name: "Suvarnabhumi", country: "Thailand", region: "SE Asia" },
  KUL: { code: "KUL", city: "Kuala Lumpur", name: "KLIA", country: "Malaysia", region: "SE Asia" },
  HKG: { code: "HKG", city: "Hong Kong", name: "Hong Kong Intl", country: "Hong Kong", region: "East Asia" },
  ICN: { code: "ICN", city: "Seoul", name: "Incheon Intl", country: "South Korea", region: "East Asia" },

  // Australia
  SYD: { code: "SYD", city: "Sydney", name: "Kingsford Smith", country: "Australia", region: "Australia" },
  MEL: { code: "MEL", city: "Melbourne", name: "Tullamarine", country: "Australia", region: "Australia" },
  BNE: { code: "BNE", city: "Brisbane", name: "Brisbane Airport", country: "Australia", region: "Australia" },
};

export const HUB_GROUPS: HubGroup[] = [
  {
    id: "india-major",
    label: "India — 7 Major Hubs (1 call)",
    country: "India",
    codes: ["DEL", "BOM", "AMD", "BLR", "HYD", "MAA", "CCU"],
  },
  {
    id: "india-north-tier2",
    label: "India — North + Amritsar & Chandigarh (1 call)",
    country: "India",
    codes: ["DEL", "ATQ", "IXC", "JAI", "LKO", "AMD"],
  },
  {
    id: "india-tier2",
    label: "India — 7 Smaller Intl Hubs (1 call)",
    country: "India",
    codes: ["ATQ", "IXC", "JAI", "LKO", "COK", "NAG", "PNQ"],
  },
  {
    id: "india-all-14",
    label: "India — All 14 Hubs: Major + Smaller (2 calls)",
    country: "India",
    codes: ["DEL", "BOM", "AMD", "BLR", "HYD", "MAA", "CCU", "ATQ", "IXC", "JAI", "LKO", "COK", "NAG", "PNQ"],
  },
  {
    id: "india-west-north",
    label: "India — West & North (1 call)",
    country: "India",
    codes: ["AMD", "BOM", "DEL", "ATQ", "IXC", "PNQ", "GOI"],
  },
  {
    id: "india-south",
    label: "India — South + Kerala (1 call)",
    country: "India",
    codes: ["BLR", "HYD", "MAA", "COK", "TRV", "CCJ", "CJB"],
  },
  {
    id: "us-nyc",
    label: "US — New York Area",
    country: "United States",
    codes: ["JFK", "EWR"],
  },
  {
    id: "us-east",
    label: "US — East Coast",
    country: "United States",
    codes: ["JFK", "EWR", "BOS", "IAD", "PHL", "MIA"],
  },
  {
    id: "us-west",
    label: "US — West Coast",
    country: "United States",
    codes: ["SFO", "LAX", "SEA", "SAN", "SJC"],
  },
  {
    id: "us-central",
    label: "US — Central & South",
    country: "United States",
    codes: ["ORD", "DFW", "IAH", "ATL", "AUS"],
  },
  {
    id: "uk",
    label: "United Kingdom",
    country: "United Kingdom",
    codes: ["LHR", "LGW", "MAN", "EDI"],
  },
  {
    id: "canada",
    label: "Canada",
    country: "Canada",
    codes: ["YYZ", "YVR", "YUL"],
  },
  {
    id: "europe-major",
    label: "Europe — Major Hubs",
    country: "Europe",
    codes: ["CDG", "FRA", "AMS", "ZRH", "MUC", "FCO", "MAD"],
  },
  {
    id: "middle-east",
    label: "UAE & Qatar",
    country: "Middle East",
    codes: ["DXB", "AUH", "DOH"],
  },
  {
    id: "japan",
    label: "Japan",
    country: "Japan",
    codes: ["HND", "NRT", "KIX"],
  },
  {
    id: "se-asia",
    label: "Singapore & SE Asia",
    country: "SE Asia",
    codes: ["SIN", "BKK", "KUL", "HKG"],
  },
  {
    id: "australia",
    label: "Australia",
    country: "Australia",
    codes: ["SYD", "MEL", "BNE"],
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

export function searchAirports(query: string, limit = 7): AirportInfo[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const all = Object.values(AIRPORTS);
  const scored: Array<{ info: AirportInfo; rank: number }> = [];
  for (const info of all) {
    const code = info.code.toLowerCase();
    const city = info.city.toLowerCase();
    const country = info.country.toLowerCase();
    const name = info.name.toLowerCase();
    let rank = 99;
    if (code === q) rank = 0;
    else if (code.startsWith(q)) rank = 1;
    else if (city.startsWith(q)) rank = 2;
    else if (country.startsWith(q)) rank = 3;
    else if (city.includes(q) || name.includes(q) || country.includes(q)) rank = 4;
    if (rank < 99) scored.push({ info, rank });
  }
  return scored
    .sort((a, b) => a.rank - b.rank || a.info.code.localeCompare(b.info.code))
    .slice(0, limit)
    .map((s) => s.info);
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
