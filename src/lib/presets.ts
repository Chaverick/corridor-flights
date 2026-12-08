import type { MonthlyQuotaState, TravelPreset, UserApiSettings } from "./types";

export const PRESETS_STORAGE_KEY = "corridor:presets:v2";
export const ACTIVE_PRESET_STORAGE_KEY = "corridor:active-preset:v2";
export const QUOTA_STORAGE_KEY = "corridor:quota:v2";
export const API_SETTINGS_STORAGE_KEY = "corridor:api-settings:v1";
export const THEME_STORAGE_KEY = "corridor:theme";

export const DEFAULT_MONTHLY_LIMIT = 250;

export const DEFAULT_PRESETS: TravelPreset[] = [
  {
    id: "india-nyc-late-night",
    name: "India → NYC",
    isDefault: true,
    origins: ["DEL", "BOM", "AMD", "BLR", "HYD", "MAA", "CCU"],
    destinations: ["JFK", "EWR"],
    tripType: "one_way",
    stops: 2, // <=1 stop
    maxDurationMinutes: 1800, // 30h
    layoverMinMinutes: null,
    layoverMaxMinutes: null,
    departureWindow: {
      enabled: true,
      startHour: 23,
      endHour: 4,
      includeNextDayEarlyMorning: true,
    },
    excludeConnections: [],
    includeAirlines: [],
    excludeAirlines: [],
    travelClass: 1,
    carryOnBags: 0,
    currency: "USD",
  },
  {
    id: "nyc-india-standard",
    name: "NYC → India",
    isDefault: true,
    origins: ["JFK", "EWR"],
    destinations: ["DEL", "BOM", "AMD", "BLR", "HYD", "MAA", "CCU"],
    tripType: "one_way",
    stops: 2,
    maxDurationMinutes: 1800,
    layoverMinMinutes: null,
    layoverMaxMinutes: null,
    departureWindow: {
      enabled: false,
      startHour: 0,
      endHour: 23,
      includeNextDayEarlyMorning: false,
    },
    excludeConnections: [],
    includeAirlines: [],
    excludeAirlines: [],
    travelClass: 1,
    carryOnBags: 0,
    currency: "USD",
  },
  {
    id: "west-india-nyc",
    name: "West India → NYC",
    isDefault: true,
    origins: ["AMD", "BOM", "DEL"],
    destinations: ["JFK", "EWR"],
    tripType: "one_way",
    stops: 2,
    maxDurationMinutes: 1800,
    layoverMinMinutes: null,
    layoverMaxMinutes: null,
    departureWindow: {
      enabled: true,
      startHour: 23,
      endHour: 4,
      includeNextDayEarlyMorning: true,
    },
    excludeConnections: [],
    includeAirlines: [],
    excludeAirlines: [],
    travelClass: 1,
    carryOnBags: 0,
    currency: "USD",
  },
];

export function loadSavedPresets(): TravelPreset[] {
  if (typeof window === "undefined") return DEFAULT_PRESETS;
  try {
    const raw = window.localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return DEFAULT_PRESETS;
    const parsed = JSON.parse(raw) as TravelPreset[];
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_PRESETS;
    return parsed;
  } catch {
    return DEFAULT_PRESETS;
  }
}

export function savePresets(presets: TravelPreset[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // Ignore storage errors
  }
}

export function getCurrentMonthKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function loadQuotaState(): MonthlyQuotaState {
  const monthKey = getCurrentMonthKey();
  const fallback: MonthlyQuotaState = { monthKey, callsUsed: 0 };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(QUOTA_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as MonthlyQuotaState;
    if (parsed.monthKey !== monthKey) return fallback;
    return {
      monthKey,
      callsUsed: typeof parsed.callsUsed === "number" ? parsed.callsUsed : 0,
    };
  } catch {
    return fallback;
  }
}

export function recordApiCalls(callsUsed: number): MonthlyQuotaState {
  const current = loadQuotaState();
  const updated: MonthlyQuotaState = {
    ...current,
    callsUsed: current.callsUsed + Math.max(0, callsUsed),
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(QUOTA_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage errors
    }
  }
  return updated;
}

export function loadApiSettings(): UserApiSettings {
  const fallback: UserApiSettings = {
    personalApiKey: "",
    personalMonthlyLimit: DEFAULT_MONTHLY_LIMIT,
  };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(API_SETTINGS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<UserApiSettings>;
    return {
      personalApiKey: typeof parsed.personalApiKey === "string" ? parsed.personalApiKey : "",
      personalMonthlyLimit:
        typeof parsed.personalMonthlyLimit === "number" && parsed.personalMonthlyLimit >= 1
          ? Math.round(parsed.personalMonthlyLimit)
          : DEFAULT_MONTHLY_LIMIT,
    };
  } catch {
    return fallback;
  }
}

export function saveApiSettings(settings: UserApiSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(API_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}
