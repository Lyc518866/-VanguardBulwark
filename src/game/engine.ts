import { ENEMY_CONFIGS, TOWER_CONFIGS } from "./config";
import type {
  Enemy,
  EnemyId,
  GameEventHandler,
  GameState,
  LevelConfig,
  Obstacle,
  Projectile,
  TargetMode,
  Tower,
  TowerId,
  Vec2,
  WaveGroup,
} from "./types";

const PREPARE_TIME_MS = 8000;
const TARGET_MODES: TargetMode[] = ["progress", "nearest", "strongest", "lowest"];
const EPSILON = 0.0001;

interface ActiveGroup {
  config: WaveGroup;
  elapsedMs: number;
  nextSpawnMs: number;
  spawned: number;
}

interface ActiveWave {
  groups: ActiveGroup[];
}

interface AmplifierBuff {
  damage: number;
  attackSpeed: number;
}

export const distance = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);

export const calculateArmoredDamage = (rawDamage: number, armor: number, armorPenetration = 0): number => {
  const effectiveArmor = Math.max(0, armor * (1 - armorPenetration));
  return Math.max(1, Math.round((rawDamage * 100) / (100 + effectiveArmor)));
};

export const calculateStars = (coreHp: number, maxCoreHp: number): number => {
  if (coreHp <= 0) return 0;
  if (coreHp === maxCoreHp) return 3;
  return coreHp >= Math.ceil(maxCoreHp / 2) ? 2 : 1;
};

export const getSellRefund = (tower: Tower): number => {
  const config = TOWER_CONFIGS[tower.configId];
  let investment = config.buildCost;
  if (tower.level >= 1) investment += config.levels[0].upgradeCost ?? 0;
  if (tower.level >= 2) investment += config.levels[1].upgradeCost ?? 0;
  return Math.floor((investment * 70) / 100);
};

export const chooseTarget = (
  candidates: Enemy[],
  mode: TargetMode,
  origin: Vec2,
): Enemy | undefined => {
  if (candidates.length === 0) return undefined;
  const sorted = [...candidates].sort((a, b) => {
    let delta = 0;
    if (mode === "progress") delta = b.progress - a.progress;
    if (mode === "nearest") delta = distance(a, origin) - distance(b, origin);
    if (mode === "strongest") delta = b.maxHp - a.maxHp;
    if (mode === "lowest") delta = a.hp - b.hp;
    if (Math.abs(delta) > EPSILON) return delta;
    return a.spawnOrder - b.spawnOrder;
  });
  return sorted[0];
};

const pathLength = (waypoints: Vec2[]): number => {
  let total = 0;
  for (let index = 1; index < waypoints.length; index += 1) {
    const previous = waypoints[index - 1];
    const current = waypoints[index];
    if (previous && current) total += distance(previous, current);
  }
  return total;
};

const pointToSegmentDistance = (point: Vec2, start: Vec2, end: Vec2): { distance: number; projection: number } => {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared <= EPSILON) return { distance: distance(point, start), projection: 0 };
  const rawProjection = ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared;
  const projection = Math.max(0, Math.min(1, rawProjection));
  const closest = { x: start.x + projection * dx, y: start.y + projection * dy };
  return { distance: distance(point, closest), projection: rawProjection };
};

export class GameEngine {
  readonly level: LevelConfig;

  readonly enemies: Enemy[] = [];

  readonly towers: Tower[] = [];

  readonly projectiles: Projectile[] = [];

  readonly obstacles: Obstacle[];

  state: GameState = "PLAYING";

  gold: number;

  coreHp: number;

  readonly maxCoreHp: number;

  currentWaveIndex = -1;

  preparing = true;

  prepareRemainingMs = PREPARE_TIME_MS;

  speed: 1 | 2 = 1;

  elapsedMs = 0;

  selectedPadId: string | null = null;

  selectedTowerId: number | null = null;

  selectedObstacleId: string | null = null;

  private activeWave: ActiveWave | null = null;

  private nextEntityId = 1;

  private nextSpawnOrder = 1;

  private readonly onEvent: GameEventHandler;

  constructor(level: LevelConfig, onEvent: GameEventHandler = () => undefined) {
    this.level = level;
    this.onEvent = onEvent;
    this.gold = level.startingGold;
    this.coreHp = level.coreHp;
    this.maxCoreHp = level.coreHp;
    this.obstacles = level.obstacles.map((obstacle) => ({
      ...obstacle,
      maxHp: obstacle.hp,
      alive: true,
    }));
    this.validateLevel();
    this.emitStatus();
  }

  get waveNumber(): number {
    return Math.max(0, this.currentWaveIndex + 1);
  }

  get totalWaves(): number {
    return this.level.waves.length;
  }

  get selectedTower(): Tower | undefined {
    return this.towers.find((tower) => tower.id === this.selectedTowerId);
  }

  get selectedObstacle(): Obstacle | undefined {
    return this.obstacles.find((obstacle) => obstacle.id === this.selectedObstacleId && obstacle.alive);
  }

  get remainingEnemies(): number {
    const pending =
      this.activeWave?.groups.reduce(
        (sum, group) => sum + Math.max(0, group.config.count - group.spawned),
        0,
      ) ?? 0;
    return pending + this.enemies.filter((enemy) => enemy.alive).length;
  }

  get nextWaveLabel(): string {
    const index = this.preparing ? this.currentWaveIndex + 1 : this.currentWaveIndex;
    const wave = this.level.waves[index];
    return wave?.name ?? `第 ${index + 1} 波`;
  }

  get nextWaveEnemyIds(): EnemyId[] {
    const index = this.preparing ? this.currentWaveIndex + 1 : this.currentWaveIndex;
    const wave = this.level.waves[index];
    return [...new Set(wave?.groups.map((group) => group.enemyId) ?? [])];
  }

  setSpeed(speed: 1 | 2): void {
    this.speed = speed;
    this.onEvent({ type: "message", message: `战斗速度：${speed} 倍` });
  }

  pause(message = "战斗已暂停"): void {
    if (this.state !== "PLAYING") return;
    this.state = "PAUSED";
    this.onEvent({ type: "state", state: this.state });
    this.onEvent({ type: "message", message });
  }

  resume(): void {
    if (this.state !== "PAUSED") return;
    this.state = "PLAYING";
    this.onEvent({ type: "state", state: this.state });
    this.onEvent({ type: "message", message: "防线重新运转", tone: "success" });
  }

  startWave(): boolean {
    if (this.state !== "PLAYING" || !this.preparing) return false;
    const nextIndex = this.currentWaveIndex + 1;
    const wave = this.level.waves[nextIndex];
    if (!wave) return false;

    const earlyBonus = Math.max(0, Math.ceil(this.prepareRemainingMs / 1000) * 2);
    if (earlyBonus > 0) {
      this.gold += earlyBonus;
      this.onEvent({ type: "economy", gold: this.gold });
      this.onEvent({ type: "message", message: `提前开波 +${earlyBonus} 金币`, tone: "success" });
    }

    this.currentWaveIndex = nextIndex;
    this.preparing = false;
    this.prepareRemainingMs = 0;
    this.activeWave = {
      groups: wave.groups.map((group) => ({
        config: group,
        elapsedMs: 0,
        nextSpawnMs: group.startDelayMs,
        spawned: 0,
      })),
    };
    this.onEvent({ type: "tutorial", action: "wave" });
    this.onEvent({ type: "wave", wave: this.waveNumber, total: this.totalWaves, preparing: false });
    this.onEvent({ type: "message", message: wave.warning ?? `${this.nextWaveLabel}开始`, tone: wave.warning ? "warning" : "info" });
    return true;
  }

  update(stepMs: number): void {
    if (this.state !== "PLAYING") return;
    this.elapsedMs += stepMs;

    if (this.preparing) {
      this.prepareRemainingMs = Math.max(0, this.prepareRemainingMs - stepMs);
      if (this.prepareRemainingMs <= 0) this.startWave();
    } else {
      this.updateWave(stepMs);
    }

    this.updateEnemyAbilities(stepMs);
    this.updateEnemies(stepMs);
    this.updateTowers(stepMs);
    this.updateProjectiles(stepMs);
    this.cleanupEntities();
    this.checkWaveCompletion();
  }

  buildTower(padId: string, towerId: TowerId): boolean {
    if (this.state !== "PLAYING" && this.state !== "PAUSED") return false;
    const pad = this.level.buildPads.find((candidate) => candidate.id === padId);
    if (!pad || this.towers.some((tower) => tower.padId === padId) || this.isPadLocked(padId)) {
      this.onEvent({ type: "message", message: "该建塔点当前不可用", tone: "warning" });
      return false;
    }
    const config = TOWER_CONFIGS[towerId];
    if (this.gold < config.buildCost) {
      this.onEvent({ type: "message", message: `金币不足，需要 ${config.buildCost}`, tone: "warning" });
      return false;
    }
    this.gold -= config.buildCost;
    const tower: Tower = {
      id: this.nextEntityId++,
      configId: towerId,
      padId,
      x: pad.x,
      y: pad.y,
      level: 0,
      cooldownMs: 150,
      targetMode: "progress",
      angle: -Math.PI / 2,
    };
    this.towers.push(tower);
    this.selectedPadId = null;
    this.selectedTowerId = tower.id;
    this.selectedObstacleId = null;
    this.onEvent({ type: "economy", gold: this.gold });
    this.onEvent({ type: "tutorial", action: "build" });
    this.onEvent({ type: "selection" });
    this.onEvent({ type: "message", message: `${config.name}部署完成`, tone: "success" });
    return true;
  }

  upgradeTower(towerId: number): boolean {
    const tower = this.towers.find((candidate) => candidate.id === towerId);
    if (!tower || tower.level >= 2) return false;
    const config = TOWER_CONFIGS[tower.configId];
    const cost = config.levels[tower.level].upgradeCost;
    if (cost === null) return false;
    if (this.gold < cost) {
      this.onEvent({ type: "message", message: `金币不足，需要 ${cost}`, tone: "warning" });
      return false;
    }
    this.gold -= cost;
    tower.level = (tower.level + 1) as 1 | 2;
    this.onEvent({ type: "economy", gold: this.gold });
    this.onEvent({ type: "tutorial", action: "upgrade" });
    this.onEvent({ type: "selection" });
    this.onEvent({ type: "message", message: `${config.name}升级至 ${tower.level + 1} 级`, tone: "success" });
    return true;
  }

  sellTower(towerId: number): boolean {
    const index = this.towers.findIndex((tower) => tower.id === towerId);
    if (index < 0) return false;
    const tower = this.towers[index];
    if (!tower) return false;
    const refund = getSellRefund(tower);
    this.gold += refund;
    this.towers.splice(index, 1);
    for (const projectile of this.projectiles) {
      if (projectile.sourceTowerId === towerId) projectile.alive = false;
    }
    this.selectedTowerId = null;
    this.selectedPadId = tower.padId;
    this.onEvent({ type: "economy", gold: this.gold });
    this.onEvent({ type: "tutorial", action: "sell" });
    this.onEvent({ type: "selection" });
    this.onEvent({ type: "message", message: `已出售，返还 ${refund} 金币` });
    return true;
  }

  cycleTargetMode(towerId: number): TargetMode | null {
    const tower = this.towers.find((candidate) => candidate.id === towerId);
    if (!tower || tower.configId === "amplifier") return null;
    const index = TARGET_MODES.indexOf(tower.targetMode);
    tower.targetMode = TARGET_MODES[(index + 1) % TARGET_MODES.length] ?? "progress";
    this.onEvent({ type: "selection" });
    return tower.targetMode;
  }

  selectAt(x: number, y: number): void {
    const tower = [...this.towers].reverse().find((candidate) => distance(candidate, { x, y }) <= 32);
    if (tower) {
      this.selectedTowerId = tower.id;
      this.selectedPadId = null;
      this.selectedObstacleId = null;
      this.onEvent({ type: "selection" });
      return;
    }

    const obstacle = this.obstacles.find(
      (candidate) => candidate.alive && distance(candidate, { x, y }) <= candidate.radius + 10,
    );
    if (obstacle) {
      this.selectedObstacleId = obstacle.id;
      this.selectedTowerId = null;
      this.selectedPadId = null;
      this.onEvent({ type: "selection" });
      this.onEvent({ type: "message", message: `已标记清除目标：${obstacle.name}` });
      return;
    }

    const pad = this.level.buildPads.find((candidate) => distance(candidate, { x, y }) <= 34);
    if (pad) {
      this.selectedPadId = pad.id;
      this.selectedTowerId = null;
      this.selectedObstacleId = null;
      if (this.isPadLocked(pad.id)) {
        const lock = this.obstacles.find((candidate) => candidate.id === pad.lockedBy && candidate.alive);
        if (lock) {
          this.selectedObstacleId = lock.id;
          this.selectedPadId = null;
          this.onEvent({ type: "message", message: `先清除 ${lock.name} 才能建塔`, tone: "warning" });
        }
      }
      this.onEvent({ type: "selection" });
      return;
    }
    this.clearSelection();
  }

  clearSelection(): void {
    this.selectedPadId = null;
    this.selectedTowerId = null;
    this.selectedObstacleId = null;
    this.onEvent({ type: "selection" });
  }

  isPadLocked(padId: string): boolean {
    const pad = this.level.buildPads.find((candidate) => candidate.id === padId);
    if (!pad?.lockedBy) return false;
    return this.obstacles.some((obstacle) => obstacle.id === pad.lockedBy && obstacle.alive);
  }

  private validateLevel(): void {
    if (this.level.waves.length !== 15) throw new Error(`${this.level.name} 必须包含 15 波`);
    const pathIds = new Set(this.level.paths.map((path) => path.id));
    for (const path of this.level.paths) {
      if (path.waypoints.length < 2 || pathLength(path.waypoints) <= 0) {
        throw new Error(`${this.level.name} 的路线 ${path.id} 无效`);
      }
    }
    for (const wave of this.level.waves) {
      for (const group of wave.groups) {
        if (!pathIds.has(group.spawnPointId)) {
          throw new Error(`${this.level.name} 的波次引用未知出生点 ${group.spawnPointId}`);
        }
        if (group.count <= 0 || group.spawnIntervalMs < 350 || group.startDelayMs < 0) {
          throw new Error(`${this.level.name} 包含非法波次参数`);
        }
      }
    }
  }

  private emitStatus(): void {
    this.onEvent({ type: "economy", gold: this.gold });
    this.onEvent({ type: "core", hp: this.coreHp, maxHp: this.maxCoreHp });
    this.onEvent({ type: "wave", wave: this.waveNumber, total: this.totalWaves, preparing: true });
  }

  private updateWave(stepMs: number): void {
    if (!this.activeWave) return;
    for (const group of this.activeWave.groups) {
      group.elapsedMs += stepMs;
      while (
        group.spawned < group.config.count &&
        group.elapsedMs >= group.nextSpawnMs &&
        this.enemies.filter((enemy) => enemy.alive).length < 120
      ) {
        this.spawnEnemy(group.config.enemyId, group.config.spawnPointId, group.config.elite ?? false);
        group.spawned += 1;
        group.nextSpawnMs += group.config.spawnIntervalMs;
      }
    }
  }

  private spawnEnemy(enemyId: EnemyId, pathId: string, elite: boolean): Enemy {
    const config = ENEMY_CONFIGS[enemyId];
    const path = this.level.paths.find((candidate) => candidate.id === pathId);
    if (!path) throw new Error(`Unknown path ${pathId}`);
    const start = path.waypoints[0];
    const next = path.waypoints[1];
    if (!start || !next) throw new Error(`Path ${pathId} has no start`);
    const waveMultiplier = 1 + 0.045 * Math.max(0, this.currentWaveIndex);
    const eliteMultiplier = elite ? 1.65 : 1;
    const hp = Math.round(config.maxHp * this.level.hpMultiplier * waveMultiplier * eliteMultiplier);
    const headingLength = Math.max(EPSILON, distance(start, next));
    const enemy: Enemy = {
      id: this.nextEntityId++,
      configId: enemyId,
      name: elite ? `精英${config.name}` : config.name,
      x: start.x,
      y: start.y,
      hp,
      maxHp: hp,
      speed: config.speed,
      armor: config.armor,
      leakDamage: config.leakDamage,
      reward: Math.round(config.reward * (elite ? 1.5 : 1)),
      pathId,
      waypointIndex: 1,
      distanceTravelled: 0,
      totalPathLength: pathLength(path.waypoints),
      progress: 0,
      forwardX: (next.x - start.x) / headingLength,
      forwardY: (next.y - start.y) / headingLength,
      slowPercent: 0,
      slowUntilMs: 0,
      shieldHp: 0,
      shieldUntilMs: 0,
      abilityCooldownMs: config.ability?.engineerCooldownMs ?? 0,
      knightDismounted: false,
      bossPhase: 1,
      bossReinforcementsSpawned: false,
      elite,
      alive: true,
      spawnOrder: this.nextSpawnOrder++,
    };
    this.enemies.push(enemy);
    return enemy;
  }

  private updateEnemyAbilities(stepMs: number): void {
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      if (enemy.shieldHp > 0 && this.elapsedMs >= enemy.shieldUntilMs) enemy.shieldHp = 0;
      if (enemy.slowPercent > 0 && this.elapsedMs >= enemy.slowUntilMs) enemy.slowPercent = 0;
      if (enemy.configId !== "engineer") continue;
      const ability = ENEMY_CONFIGS.engineer.ability;
      enemy.abilityCooldownMs -= stepMs;
      if (enemy.abilityCooldownMs > 0 || !ability) continue;
      const radius = ability.engineerRadius ?? 90;
      const targets = this.enemies
        .filter((candidate) => candidate.alive && candidate.id !== enemy.id && distance(candidate, enemy) <= radius)
        .sort((a, b) => a.shieldHp - b.shieldHp || a.spawnOrder - b.spawnOrder)
        .slice(0, 3);
      for (const target of targets) {
        target.shieldHp = Math.max(target.shieldHp, ability.engineerShield ?? 80);
        target.shieldUntilMs = this.elapsedMs + (ability.engineerShieldDurationMs ?? 4000);
      }
      enemy.abilityCooldownMs = ability.engineerCooldownMs ?? 7000;
    }
  }

  private updateEnemies(stepMs: number): void {
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      const path = this.level.paths.find((candidate) => candidate.id === enemy.pathId);
      if (!path) continue;
      const resistance = ENEMY_CONFIGS[enemy.configId].ability?.slowResistance ?? 0;
      const slow = Math.min(0.6, enemy.slowPercent * (1 - resistance));
      const auraBoost = this.getCommanderAuraBoost(enemy);
      let remaining = enemy.speed * (1 - slow) * (1 + auraBoost) * (stepMs / 1000);

      while (remaining > EPSILON && enemy.alive) {
        const target = path.waypoints[enemy.waypointIndex];
        if (!target) {
          this.leakEnemy(enemy);
          break;
        }
        const dx = target.x - enemy.x;
        const dy = target.y - enemy.y;
        const segmentRemaining = Math.hypot(dx, dy);
        if (segmentRemaining <= EPSILON) {
          enemy.waypointIndex += 1;
          continue;
        }
        enemy.forwardX = dx / segmentRemaining;
        enemy.forwardY = dy / segmentRemaining;
        const movement = Math.min(remaining, segmentRemaining);
        enemy.x += enemy.forwardX * movement;
        enemy.y += enemy.forwardY * movement;
        enemy.distanceTravelled += movement;
        enemy.progress = Math.min(1, enemy.distanceTravelled / enemy.totalPathLength);
        remaining -= movement;
        if (movement >= segmentRemaining - EPSILON) enemy.waypointIndex += 1;
      }
    }
  }

  private getCommanderAuraBoost(enemy: Enemy): number {
    if (enemy.configId === "commander") return 0;
    const ability = ENEMY_CONFIGS.commander.ability;
    const commander = this.enemies.find(
      (candidate) =>
        candidate.alive &&
        candidate.configId === "commander" &&
        candidate.bossPhase >= 2 &&
        distance(candidate, enemy) <= (ability?.auraRadius ?? 140),
    );
    return commander ? (ability?.auraSpeedBoost ?? 0.15) : 0;
  }

  private updateTowers(stepMs: number): void {
    for (const tower of this.towers) {
      if (tower.configId === "amplifier") continue;
      tower.cooldownMs -= stepMs;
      if (tower.cooldownMs > 0) continue;
      const config = TOWER_CONFIGS[tower.configId];
      const level = config.levels[tower.level];
      const buff = this.getAmplifierBuff(tower);
      const candidates = this.enemies.filter(
        (enemy) => enemy.alive && distance(enemy, tower) <= level.range,
      );
      const target = chooseTarget(candidates, tower.targetMode, tower);
      if (target) {
        tower.angle = Math.atan2(target.y - tower.y, target.x - tower.x);
        this.projectiles.push({
          id: this.nextEntityId++,
          sourceTowerId: tower.id,
          targetEnemyId: target.id,
          x: tower.x,
          y: tower.y,
          damage: level.damage * (1 + buff.damage),
          speed: config.projectileSpeed,
          kind: tower.configId,
          level: tower.level,
          color: config.accent,
          alive: true,
        });
        tower.cooldownMs += level.attackIntervalMs / (1 + buff.attackSpeed);
        continue;
      }

      const obstacle = this.chooseObstacleForTower(tower, level.range);
      if (obstacle) {
        tower.angle = Math.atan2(obstacle.y - tower.y, obstacle.x - tower.x);
        this.damageObstacle(obstacle, level.damage * (1 + buff.damage));
        tower.cooldownMs += level.attackIntervalMs / (1 + buff.attackSpeed);
      } else {
        tower.cooldownMs = 80;
      }
    }
  }

  private chooseObstacleForTower(tower: Tower, range: number): Obstacle | undefined {
    const available = this.obstacles.filter(
      (obstacle) => obstacle.alive && distance(obstacle, tower) <= range,
    );
    if (available.length === 0) return undefined;
    const selected = available.find((obstacle) => obstacle.id === this.selectedObstacleId);
    if (selected) return selected;
    return available.sort((a, b) => distance(a, tower) - distance(b, tower))[0];
  }

  private getAmplifierBuff(tower: Tower): AmplifierBuff {
    let bestLevel = -1;
    let buff: AmplifierBuff = { damage: 0, attackSpeed: 0 };
    for (const amplifier of this.towers) {
      if (amplifier.configId !== "amplifier" || amplifier.id === tower.id) continue;
      const level = TOWER_CONFIGS.amplifier.levels[amplifier.level];
      if (distance(tower, amplifier) > level.range || amplifier.level < bestLevel) continue;
      bestLevel = amplifier.level;
      buff = {
        damage: level.effect?.damageBoost ?? 0,
        attackSpeed: level.effect?.attackSpeedBoost ?? 0,
      };
    }
    return buff;
  }

  private updateProjectiles(stepMs: number): void {
    for (const projectile of this.projectiles) {
      if (!projectile.alive) continue;
      const target = this.enemies.find((enemy) => enemy.id === projectile.targetEnemyId && enemy.alive);
      const tower = this.towers.find((candidate) => candidate.id === projectile.sourceTowerId);
      if (!target || !tower) {
        projectile.alive = false;
        continue;
      }
      const targetDistance = distance(projectile, target);
      const movement = projectile.speed * (stepMs / 1000);
      if (targetDistance > movement) {
        projectile.x += ((target.x - projectile.x) / targetDistance) * movement;
        projectile.y += ((target.y - projectile.y) / targetDistance) * movement;
        continue;
      }
      projectile.x = target.x;
      projectile.y = target.y;
      this.resolveProjectileHit(projectile, tower, target);
      projectile.alive = false;
    }
  }

  private resolveProjectileHit(projectile: Projectile, tower: Tower, target: Enemy): void {
    const towerLevel = TOWER_CONFIGS[projectile.kind].levels[projectile.level];
    if (projectile.kind === "cannon") {
      const radius = towerLevel.effect?.splashRadius ?? 48;
      for (const enemy of this.enemies.filter((candidate) => candidate.alive && distance(candidate, target) <= radius)) {
        this.damageEnemy(enemy, projectile.damage, 0, true, tower);
      }
      return;
    }
    if (projectile.kind === "piercing") {
      const maxHits = towerLevel.effect?.maxHits ?? 1;
      const range = towerLevel.range;
      const directionLength = Math.max(EPSILON, distance(tower, target));
      const end = {
        x: tower.x + ((target.x - tower.x) / directionLength) * range,
        y: tower.y + ((target.y - tower.y) / directionLength) * range,
      };
      const targets = this.enemies
        .filter((enemy) => {
          if (!enemy.alive) return false;
          const line = pointToSegmentDistance(enemy, tower, end);
          return line.distance <= 24 && line.projection >= 0 && line.projection <= 1;
        })
        .sort((a, b) => distance(a, tower) - distance(b, tower))
        .slice(0, maxHits);
      for (const enemy of targets) {
        this.damageEnemy(enemy, projectile.damage, towerLevel.effect?.armorPenetration ?? 0, false, tower);
      }
      return;
    }
    this.damageEnemy(target, projectile.damage, 0, false, tower);
    if (projectile.kind === "frost" && target.alive) {
      target.slowPercent = Math.min(0.6, Math.max(target.slowPercent, towerLevel.effect?.slowPercent ?? 0));
      target.slowUntilMs = this.elapsedMs + (towerLevel.effect?.slowDurationMs ?? 1500);
    }
  }

  private damageEnemy(
    enemy: Enemy,
    rawDamage: number,
    armorPenetration: number,
    bypassFrontal: boolean,
    source: Vec2,
  ): void {
    if (!enemy.alive) return;
    let damage = calculateArmoredDamage(rawDamage, enemy.armor, armorPenetration);
    const frontalReduction = ENEMY_CONFIGS[enemy.configId].ability?.frontalReduction ?? 0;
    if (!bypassFrontal && frontalReduction > 0) {
      const sourceDx = source.x - enemy.x;
      const sourceDy = source.y - enemy.y;
      const sourceLength = Math.max(EPSILON, Math.hypot(sourceDx, sourceDy));
      const dot = enemy.forwardX * (sourceDx / sourceLength) + enemy.forwardY * (sourceDy / sourceLength);
      if (dot >= 0.5) damage = Math.max(1, Math.round(damage * (1 - frontalReduction)));
    }

    if (enemy.shieldHp > 0) {
      const absorbed = Math.min(enemy.shieldHp, damage);
      enemy.shieldHp -= absorbed;
      damage -= absorbed;
    }
    if (damage > 0) enemy.hp -= damage;
    if (enemy.hp > 0) {
      this.updateBossPhase(enemy);
      return;
    }

    if (enemy.configId === "knight" && !enemy.knightDismounted) {
      const ability = ENEMY_CONFIGS.knight.ability;
      const waveMultiplier = 1 + 0.045 * Math.max(0, this.currentWaveIndex);
      enemy.knightDismounted = true;
      enemy.maxHp = Math.round((ability?.dismountedHp ?? 220) * this.level.hpMultiplier * waveMultiplier);
      enemy.hp = enemy.maxHp;
      enemy.speed = ability?.dismountedSpeed ?? 46;
      enemy.armor = ability?.dismountedArmor ?? 25;
      enemy.shieldHp = 0;
      this.onEvent({ type: "message", message: "战争骑士失去坐骑，转入步战", tone: "warning" });
      return;
    }

    enemy.alive = false;
    this.gold += enemy.reward;
    this.onEvent({ type: "economy", gold: this.gold });
    if (enemy.configId === "commander") {
      this.onEvent({ type: "message", message: "军团统领已被击败！", tone: "success" });
    }
  }

  private updateBossPhase(enemy: Enemy): void {
    if (enemy.configId !== "commander") return;
    const ratio = enemy.hp / enemy.maxHp;
    if (ratio <= 0.35 && enemy.bossPhase < 3) {
      enemy.bossPhase = 3;
      this.onEvent({ type: "message", message: "军团统领进入最终阶段，并召集疾行兵！", tone: "warning" });
      if (!enemy.bossReinforcementsSpawned) {
        enemy.bossReinforcementsSpawned = true;
        for (let index = 0; index < 4; index += 1) this.spawnEnemy("runner", enemy.pathId, false);
      }
    } else if (ratio <= 0.7 && enemy.bossPhase < 2) {
      enemy.bossPhase = 2;
      this.onEvent({ type: "message", message: "军团统领展开疾行光环！", tone: "warning" });
    }
  }

  private damageObstacle(obstacle: Obstacle, rawDamage: number): void {
    if (!obstacle.alive) return;
    obstacle.hp -= Math.max(1, Math.round(rawDamage));
    if (obstacle.hp > 0) return;
    obstacle.hp = 0;
    obstacle.alive = false;
    this.gold += obstacle.reward;
    if (this.selectedObstacleId === obstacle.id) this.selectedObstacleId = null;
    this.onEvent({ type: "economy", gold: this.gold });
    this.onEvent({ type: "tutorial", action: "clear" });
    this.onEvent({ type: "selection" });
    this.onEvent({ type: "message", message: `${obstacle.name}已清除 +${obstacle.reward} 金币`, tone: "success" });
  }

  private leakEnemy(enemy: Enemy): void {
    if (!enemy.alive) return;
    enemy.alive = false;
    this.coreHp = Math.max(0, this.coreHp - enemy.leakDamage);
    this.onEvent({ type: "core", hp: this.coreHp, maxHp: this.maxCoreHp });
    this.onEvent({ type: "message", message: `${enemy.name}突破防线，核心 -${enemy.leakDamage}`, tone: "warning" });
    if (this.coreHp <= 0) this.defeat("核心生命归零");
  }

  private cleanupEntities(): void {
    for (let index = this.enemies.length - 1; index >= 0; index -= 1) {
      if (!this.enemies[index]?.alive) this.enemies.splice(index, 1);
    }
    for (let index = this.projectiles.length - 1; index >= 0; index -= 1) {
      if (!this.projectiles[index]?.alive) this.projectiles.splice(index, 1);
    }
  }

  private checkWaveCompletion(): void {
    if (this.preparing || !this.activeWave || this.state !== "PLAYING") return;
    const allSpawned = this.activeWave.groups.every((group) => group.spawned >= group.config.count);
    if (!allSpawned || this.enemies.some((enemy) => enemy.alive)) return;
    this.activeWave = null;
    if (this.currentWaveIndex >= this.level.waves.length - 1) {
      this.victory();
      return;
    }
    this.preparing = true;
    this.prepareRemainingMs = PREPARE_TIME_MS;
    this.onEvent({ type: "wave", wave: this.waveNumber, total: this.totalWaves, preparing: true });
    this.onEvent({ type: "message", message: `第 ${this.waveNumber} 波已清除，整备下一波`, tone: "success" });
  }

  private victory(): void {
    if (this.state === "VICTORY") return;
    const stars = calculateStars(this.coreHp, this.maxCoreHp);
    this.state = "VICTORY";
    this.onEvent({ type: "state", state: this.state });
    this.onEvent({ type: "victory", stars });
  }

  private defeat(reason: string): void {
    if (this.state === "DEFEAT") return;
    this.state = "DEFEAT";
    this.activeWave = null;
    this.onEvent({ type: "state", state: this.state });
    this.onEvent({ type: "defeat", reason });
  }
}
