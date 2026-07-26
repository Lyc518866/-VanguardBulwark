import { describe, expect, it } from "vitest";
import { isSaveDataV1 } from "../../src/storage/save";

describe("save validation", () => {
  it("accepts a valid version-one save", () => {
    expect(
      isSaveDataV1({
        version: 1,
        unlockedLevel: 2,
        bestStars: { "dawn-outpost": 3 },
        settings: {
          musicVolume: 0.5,
          effectsVolume: 0.8,
          muted: false,
          reducedMotion: false,
          powerSaving: false,
        },
      }),
    ).toBe(true);
  });

  it("rejects malformed or out-of-range save data", () => {
    expect(isSaveDataV1({ version: 2 })).toBe(false);
    expect(
      isSaveDataV1({
        version: 1,
        unlockedLevel: 9,
        bestStars: {},
        settings: {
          musicVolume: 2,
          effectsVolume: 0.8,
          muted: false,
          reducedMotion: false,
          powerSaving: false,
        },
      }),
    ).toBe(false);
  });
});
