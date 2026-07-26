import { describe, expect, it } from "vitest";
import { ENEMY_CONFIGS, LEVELS, TOWER_CONFIGS } from "../../src/game/config";
import {
  GameEngine,
  calculateArmoredDamage,
  calculateStars,
  chooseTarget,
  getSellRefund,
} from "../../src/game/engine";
import type { Enemy, Tower } from "../../src/game/types";

const makeEnemy = (overrides: Partial<Enemy>): Enemy => ({
  id: 1,
  configId: "scout",
  name: "测试敌人",
  x: 0,
  y: 0,
  hp: 80,
  maxHp: 80,
  speed: 62,
  armor: 0,
  leakDamage: 1,
  reward: 10,
  pathId: "main",
  waypointIndex: 1,
  distanceTravelled: 0,
  totalPathLength: 100,
  progress: 0,
  forwardX: 1,
  forwardY: 0,
  slowPercent: 0,
  slowUntilMs: 0,
  shieldHp: 0,
  shieldUntilMs: 0,
  abilityCooldownMs: 0,
  knightDismounted: false,
  bossPhase: 1,
  bossReinforcementsSpawned: false,
  elite: false,
  alive: true,
  spawnOrder: 1,
  ...overrides,
});

describe("combat rules", () => {
  it("applies armor and armor penetration in the documented order", () => {
    expect(calculateArmoredDamage(100, 100, 0)).toBe(50);
    expect(calculateArmoredDamage(100, 100, 0.5)).toBe(67);
    expect(calculateArmoredDamage(0, 999, 0)).toBe(1);
  });

  it("calculates victory stars from remaining core health", () => {
    expect(calculateStars(20, 20)).toBe(3);
    expect(calculateStars(10, 20)).toBe(2);
    expect(calculateStars(9, 20)).toBe(1);
    expect(calculateStars(0, 20)).toBe(0);
  });

  it("uses stable spawn order to break target ties", () => {
    const later = makeEnemy({ id: 2, spawnOrder: 2, progress: 0.5 });
    const earlier = makeEnemy({ id: 1, spawnOrder: 1, progress: 0.5 });
    expect(chooseTarget([later, earlier], "progress", { x: 0, y: 0 })?.id).toBe(1);
  });

  it("supports all four target modes", () => {
    const a = makeEnemy({ id: 1, x: 20, hp: 60, maxHp: 80, progress: 0.2, spawnOrder: 1 });
    const b = makeEnemy({ id: 2, x: 10, hp: 90, maxHp: 140, progress: 0.6, spawnOrder: 2 });
    expect(chooseTarget([a, b], "progress", { x: 0, y: 0 })?.id).toBe(2);
    expect(chooseTarget([a, b], "nearest", { x: 0, y: 0 })?.id).toBe(2);
    expect(chooseTarget([a, b], "strongest", { x: 0, y: 0 })?.id).toBe(2);
    expect(chooseTarget([a, b], "lowest", { x: 0, y: 0 })?.id).toBe(1);
  });
});

describe("economy and waves", () => {
  it("builds, upgrades and sells with a 70 percent refund", () => {
    const level = LEVELS[0];
    expect(level).toBeDefined();
    const engine = new GameEngine(level!);
    expect(engine.buildTower("d1", "rapid")).toBe(true);
    expect(engine.gold).toBe(300);
    const tower = engine.towers[0];
    expect(tower).toBeDefined();
    expect(engine.upgradeTower(tower!.id)).toBe(true);
    expect(engine.gold).toBe(220);
    expect(getSellRefund(tower!)).toBe(126);
    expect(engine.sellTower(tower!.id)).toBe(true);
    expect(engine.gold).toBe(346);
  });

  it("rejects construction on a locked pad", () => {
    const engine = new GameEngine(LEVELS[0]!);
    expect(engine.buildTower("d11", "rapid")).toBe(false);
    expect(engine.gold).toBe(400);
  });

  it("starts the first wave deterministically", () => {
    const engine = new GameEngine(LEVELS[0]!);
    expect(engine.startWave()).toBe(true);
    expect(engine.gold).toBe(416);
    engine.update(1000);
    expect(engine.waveNumber).toBe(1);
    expect(engine.enemies.length).toBeGreaterThan(0);
  });
});

describe("content configuration", () => {
  it("contains the required three maps, five towers and eight enemies", () => {
    expect(LEVELS).toHaveLength(3);
    expect(Object.keys(TOWER_CONFIGS)).toHaveLength(5);
    expect(Object.keys(ENEMY_CONFIGS)).toHaveLength(8);
  });

  it("contains 15 valid explicit waves per level", () => {
    for (const level of LEVELS) {
      expect(() => new GameEngine(level)).not.toThrow();
      expect(level.waves).toHaveLength(15);
      const pathIds = new Set(level.paths.map((path) => path.id));
      for (const wave of level.waves) {
        expect(wave.groups.length).toBeGreaterThan(0);
        for (const group of wave.groups) {
          expect(group.count).toBeGreaterThan(0);
          expect(group.spawnIntervalMs).toBeGreaterThanOrEqual(350);
          expect(pathIds.has(group.spawnPointId)).toBe(true);
        }
      }
    }
  });

  it("computes the documented level-three tower refund", () => {
    const tower: Tower = {
      id: 1,
      configId: "piercing",
      padId: "test",
      x: 0,
      y: 0,
      level: 2,
      cooldownMs: 0,
      targetMode: "progress",
      angle: 0,
    };
    expect(getSellRefund(tower)).toBe(Math.floor((170 + 140 + 220) * 0.7));
  });
});
