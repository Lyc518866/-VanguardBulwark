import type { SaveDataV1 } from "../game/types";

export const SAVE_KEY = "vanguard-bulwark:save:v1";
const BACKUP_KEY = `${SAVE_KEY}:corrupt`;

export interface LoadResult {
  data: SaveDataV1;
  recovered: boolean;
  storageAvailable: boolean;
}

export const createDefaultSave = (): SaveDataV1 => ({
  version: 1,
  unlockedLevel: 1,
  bestStars: {},
  settings: {
    musicVolume: 0.65,
    effectsVolume: 0.8,
    muted: false,
    reducedMotion: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
    powerSaving: false,
  },
});

const isFiniteRange = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

export const isSaveDataV1 = (value: unknown): value is SaveDataV1 => {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<SaveDataV1>;
  if (candidate.version !== 1) return false;
  if (!Number.isInteger(candidate.unlockedLevel) || !isFiniteRange(candidate.unlockedLevel, 1, 3)) return false;
  if (typeof candidate.bestStars !== "object" || candidate.bestStars === null) return false;
  if (
    !Object.values(candidate.bestStars).every(
      (stars) => Number.isInteger(stars) && isFiniteRange(stars, 0, 3),
    )
  ) {
    return false;
  }
  const settings = candidate.settings;
  if (!settings || typeof settings !== "object") return false;
  return (
    isFiniteRange(settings.musicVolume, 0, 1) &&
    isFiniteRange(settings.effectsVolume, 0, 1) &&
    typeof settings.muted === "boolean" &&
    typeof settings.reducedMotion === "boolean" &&
    typeof settings.powerSaving === "boolean"
  );
};

export const loadSave = (): LoadResult => {
  const fallback = createDefaultSave();
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (raw === null) {
      return { data: fallback, recovered: false, storageAvailable: true };
    }
    const parsed: unknown = JSON.parse(raw);
    if (isSaveDataV1(parsed)) {
      return { data: parsed, recovered: false, storageAvailable: true };
    }
    window.localStorage.setItem(BACKUP_KEY, raw);
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(fallback));
    return { data: fallback, recovered: true, storageAvailable: true };
  } catch {
    return { data: fallback, recovered: true, storageAvailable: false };
  }
};

export const persistSave = (save: SaveDataV1): boolean => {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
};

export const resetSave = (): SaveDataV1 => {
  const clean = createDefaultSave();
  persistSave(clean);
  return clean;
};
