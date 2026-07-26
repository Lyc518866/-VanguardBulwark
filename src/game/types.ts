export interface Vec2 {
  x: number;
  y: number;
}

export type GameState =
  | "BOOT"
  | "HOME"
  | "LEVEL_SELECT"
  | "PLAYING"
  | "PAUSED"
  | "VICTORY"
  | "DEFEAT";

export type TowerId = "rapid" | "cannon" | "frost" | "piercing" | "amplifier";

export type EnemyId =
  | "scout"
  | "infantry"
  | "runner"
  | "shield"
  | "heavy"
  | "engineer"
  | "knight"
  | "commander";

export type TargetMode = "progress" | "nearest" | "strongest" | "lowest";

export interface TowerEffect {
  splashRadius?: number;
  slowPercent?: number;
  slowDurationMs?: number;
  armorPenetration?: number;
  maxHits?: number;
  damageBoost?: number;
  attackSpeedBoost?: number;
}

export interface TowerLevelConfig {
  upgradeCost: number | null;
  damage: number;
  attackIntervalMs: number;
  range: number;
  effect?: TowerEffect;
}

export interface TowerConfig {
  id: TowerId;
  name: string;
  shortName: string;
  role: string;
  description: string;
  buildCost: number;
  color: string;
  accent: string;
  projectileSpeed: number;
  levels: [TowerLevelConfig, TowerLevelConfig, TowerLevelConfig];
}

export interface EnemyAbility {
  slowResistance?: number;
  frontalReduction?: number;
  engineerRadius?: number;
  engineerShield?: number;
  engineerCooldownMs?: number;
  engineerShieldDurationMs?: number;
  dismountedHp?: number;
  dismountedSpeed?: number;
  dismountedArmor?: number;
  auraRadius?: number;
  auraSpeedBoost?: number;
}

export interface EnemyConfig {
  id: EnemyId;
  name: string;
  tier: number;
  maxHp: number;
  speed: number;
  armor: number;
  leakDamage: number;
  reward: number;
  color: string;
  accent: string;
  radius: number;
  ability?: EnemyAbility;
}

export interface PathConfig {
  id: string;
  waypoints: Vec2[];
}

export interface BuildPadConfig extends Vec2 {
  id: string;
  lockedBy?: string;
}

export interface ObstacleConfig extends Vec2 {
  id: string;
  name: string;
  hp: number;
  reward: number;
  radius: number;
  padId?: string;
}

export interface WaveGroup {
  enemyId: EnemyId;
  count: number;
  startDelayMs: number;
  spawnIntervalMs: number;
  spawnPointId: string;
  elite?: boolean;
}

export interface WaveConfig {
  name?: string;
  groups: WaveGroup[];
  warning?: string;
}

export interface LevelConfig {
  id: string;
  order: number;
  name: string;
  subtitle: string;
  description: string;
  palette: {
    background: string;
    ground: string;
    path: string;
    pathEdge: string;
    grid: string;
    core: string;
  };
  startingGold: number;
  coreHp: number;
  hpMultiplier: number;
  paths: PathConfig[];
  buildPads: BuildPadConfig[];
  obstacles: ObstacleConfig[];
  waves: WaveConfig[];
}

export interface Enemy {
  id: number;
  configId: EnemyId;
  name: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  speed: number;
  armor: number;
  leakDamage: number;
  reward: number;
  pathId: string;
  waypointIndex: number;
  distanceTravelled: number;
  totalPathLength: number;
  progress: number;
  forwardX: number;
  forwardY: number;
  slowPercent: number;
  slowUntilMs: number;
  shieldHp: number;
  shieldUntilMs: number;
  abilityCooldownMs: number;
  knightDismounted: boolean;
  bossPhase: number;
  bossReinforcementsSpawned: boolean;
  elite: boolean;
  alive: boolean;
  spawnOrder: number;
}

export interface Tower {
  id: number;
  configId: TowerId;
  padId: string;
  x: number;
  y: number;
  level: 0 | 1 | 2;
  cooldownMs: number;
  targetMode: TargetMode;
  angle: number;
}

export interface Projectile {
  id: number;
  sourceTowerId: number;
  targetEnemyId: number;
  x: number;
  y: number;
  damage: number;
  speed: number;
  kind: TowerId;
  level: 0 | 1 | 2;
  color: string;
  alive: boolean;
}

export interface Obstacle {
  id: string;
  name: string;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  reward: number;
  padId?: string;
  alive: boolean;
}

export interface SaveDataV1 {
  version: 1;
  unlockedLevel: number;
  bestStars: Record<string, number>;
  settings: {
    musicVolume: number;
    effectsVolume: number;
    muted: boolean;
    reducedMotion: boolean;
    powerSaving: boolean;
  };
}

export type TutorialAction = "build" | "upgrade" | "sell" | "clear" | "wave";

export interface TutorialProgress {
  build: boolean;
  upgrade: boolean;
  sell: boolean;
  clear: boolean;
  wave: boolean;
}

export type GameEvent =
  | { type: "state"; state: GameState }
  | { type: "economy"; gold: number }
  | { type: "wave"; wave: number; total: number; preparing: boolean }
  | { type: "core"; hp: number; maxHp: number }
  | { type: "message"; message: string; tone?: "info" | "warning" | "success" }
  | { type: "tutorial"; action: TutorialAction }
  | { type: "victory"; stars: number }
  | { type: "defeat"; reason: string }
  | { type: "selection" };

export type GameEventHandler = (event: GameEvent) => void;
