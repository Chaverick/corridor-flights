export type TripType = "one_way" | "round_trip";

export type StopsLimit = 0 | 1 | 2; // 0 = Any, 1 = Nonstop only, 2 = 1 stop or fewer

export type TravelClass = 1 | 2 | 3 | 4; // 1 = Economy, 2 = Premium Economy, 3 = Business, 4 = First

export type CurrencyCode = "USD" | "INR";

export type DateFlexOption = 0 | 1 | 2;

export type SortOption = "best" | "cheapest" | "fastest" | "earliest" | "latest";

export type ViewMode = "ranked" | "grouped";

export type PriceLevel = "low" | "typical" | "high" | null;

export interface DepartureWindow {
  enabled: boolean;
  startHour: number;
  endHour: number;
  includeNextDayEarlyMorning: boolean;
}

export interface TravelPreset {
  id: string;
  name: string;
  isDefault?: boolean;
  origins: string[];
  destinations: string[];
  tripType: TripType;
  stops: StopsLimit;
  maxDurationMinutes: number | null;
  layoverMinMinutes: number | null;
  layoverMaxMinutes: number | null;
  departureWindow: DepartureWindow;
  excludeConnections: string[];
  includeAirlines: string[];
  excludeAirlines: string[];
  travelClass: TravelClass;
  carryOnBags: number;
  currency: CurrencyCode;
}

export interface FlightLeg {
  departureAirportCode: string;
  departureAirportName: string;
  departureTime: string;
  arrivalAirportCode: string;
  arrivalAirportName: string;
  arrivalTime: string;
  durationMinutes: number;
  airline: string;
  airlineCode: string;
  flightNumber: string;
  airplane?: string;
  legroom?: string;
  travelClass?: string;
  overnight?: boolean;
  oftenDelayed?: boolean;
}

export interface Layover {
  airportCode: string;
  airportName: string;
  durationMinutes: number;
  overnight?: boolean;
}

export interface FlightItinerary {
  id: string;
  searchDate: string;
  returnDate?: string;
  originCode: string;
  destinationCode: string;
  departureDate: string;
  departureTime: string;
  arrivalDate: string;
  arrivalTime: string;
  arrivalDayOffset: number;
  totalDurationMinutes: number;
  stops: number;
  airlines: string[];
  flightNumbers: string[];
  legs: FlightLeg[];
  layovers: Layover[];
  price: number;
  currency: CurrencyCode;
  priceLevel: PriceLevel;
  carbonEmissionsKg?: number;
  carbonDiffPercent?: number;
  isBestFlight?: boolean;
  isNextDayDeparture?: boolean;
  departureToken?: string;
  googleFlightsUrl?: string;
}

export interface PriceInsights {
  lowestPrice?: number;
  priceLevel?: PriceLevel;
  typicalPriceRange?: [number, number];
}

export interface SerpApiAccountInfo {
  planName: string;
  searchesPerMonth: number;
  thisMonthUsage: number;
  planSearchesLeft: number;
  totalSearchesLeft: number;
  source?: "personal" | "server";
}

export interface LiveSearchResponse {
  itineraries: FlightItinerary[];
  searchedDates: string[];
  cachedBatches: number;
  apiCallsUsed: number;
  batchesRun: number;
  priceInsights: PriceInsights | null;
  warnings: string[];
  account: SerpApiAccountInfo | null;
  searchedAt: string;
}

export interface ReturnFlightsResponse {
  returns: FlightItinerary[];
  cached: boolean;
  apiCallsUsed: number;
  account: SerpApiAccountInfo | null;
}

export interface ClientFilters {
  selectedDates: string[];
  selectedOrigins: string[];
  selectedDestinations: string[];
  stops: StopsLimit;
  maxDurationMinutes: number | null;
  departureWindow: DepartureWindow;
  excludedConnections: string[];
  selectedAirlines: string[];
}

export interface MonthlyQuotaState {
  monthKey: string;
  callsUsed: number;
}

export interface UserApiSettings {
  personalApiKey: string;
  personalMonthlyLimit: number;
}

export type FeedbackCategory = "idea" | "bug" | "route" | "ux";

export interface FeedbackAnchor {
  type: "element" | "page";
  selector?: string;
  regionLabel: string;
  elementSnippet?: string;
  relX?: number;
  relY?: number;
  docXPercent: number;
  docY: number;
  viewportWidth: number;
  viewportHeight: number;
}

export interface FeedbackSearchContext {
  route?: string;
  date?: string;
  stops?: string;
  resultsCount?: number;
}

export interface FeedbackPin {
  id: string;
  createdAt: string;
  author: string;
  category: FeedbackCategory;
  comment: string;
  status: "open" | "resolved";
  anchor: FeedbackAnchor;
  searchContext?: FeedbackSearchContext;
  pageUrl?: string;
  theme?: "light" | "dark";
}
