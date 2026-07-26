import { ENEMY_CONFIGS, TOWER_CONFIGS } from "./config";
import { GameEngine } from "./engine";
import type { Enemy, Obstacle, Tower, Vec2 } from "./types";

const WIDTH = 1280;
const HEIGHT = 720;

const hexToRgba = (hex: string, alpha: number): string => {
  const normalized = hex.replace("#", "");
  const value = Number.parseInt(normalized, 16);
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
};

const polygon = (context: CanvasRenderingContext2D, sides: number, radius: number, rotation = 0): void => {
  context.beginPath();
  for (let index = 0; index < sides; index += 1) {
    const angle = rotation + (Math.PI * 2 * index) / sides;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.closePath();
};

export class GameRenderer {
  readonly canvas: HTMLCanvasElement;

  private readonly context: CanvasRenderingContext2D;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.canvas.width = WIDTH;
    this.canvas.height = HEIGHT;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("浏览器不支持 Canvas 2D");
    this.context = context;
  }

  toWorld(clientX: number, clientY: number): Vec2 {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * WIDTH,
      y: ((clientY - rect.top) / rect.height) * HEIGHT,
    };
  }

  render(engine: GameEngine, timestamp: number): void {
    const context = this.context;
    const palette = engine.level.palette;
    context.clearRect(0, 0, WIDTH, HEIGHT);

    const background = context.createRadialGradient(WIDTH * 0.52, HEIGHT * 0.42, 40, WIDTH * 0.52, HEIGHT * 0.42, 850);
    background.addColorStop(0, palette.ground);
    background.addColorStop(1, palette.background);
    context.fillStyle = background;
    context.fillRect(0, 0, WIDTH, HEIGHT);

    this.drawGrid(palette.grid);
    this.drawPaths(engine);
    this.drawCore(engine, timestamp);
    this.drawPads(engine, timestamp);
    this.drawObstacles(engine, timestamp);
    this.drawTowerRanges(engine, timestamp);
    this.drawTowers(engine, timestamp);
    this.drawProjectiles(engine, timestamp);
    this.drawEnemies(engine, timestamp);
    this.drawEdgeVignette();
  }

  private drawGrid(color: string): void {
    const context = this.context;
    context.save();
    context.strokeStyle = color;
    context.lineWidth = 1;
    for (let x = 0; x <= WIDTH; x += 40) {
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, HEIGHT);
      context.stroke();
    }
    for (let y = 0; y <= HEIGHT; y += 40) {
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(WIDTH, y);
      context.stroke();
    }
    context.restore();
  }

  private drawPaths(engine: GameEngine): void {
    const context = this.context;
    for (const path of engine.level.paths) {
      context.save();
      context.lineCap = "round";
      context.lineJoin = "round";
      context.strokeStyle = engine.level.palette.pathEdge;
      context.lineWidth = 76;
      context.globalAlpha = 0.45;
      this.tracePath(path.waypoints);
      context.stroke();
      context.strokeStyle = engine.level.palette.path;
      context.lineWidth = 64;
      context.globalAlpha = 0.92;
      this.tracePath(path.waypoints);
      context.stroke();
      context.setLineDash([8, 17]);
      context.strokeStyle = "rgba(255,255,255,0.16)";
      context.lineWidth = 2;
      this.tracePath(path.waypoints);
      context.stroke();
      context.restore();

      const spawn = path.waypoints[0];
      if (spawn) {
        context.save();
        context.translate(Math.max(20, spawn.x + 28), spawn.y);
        context.fillStyle = "rgba(255, 96, 116, 0.2)";
        context.strokeStyle = "#ff7187";
        context.lineWidth = 2;
        polygon(context, 3, 19, 0);
        context.fill();
        context.stroke();
        context.restore();
      }
    }
  }

  private tracePath(points: Vec2[]): void {
    const context = this.context;
    const start = points[0];
    if (!start) return;
    context.beginPath();
    context.moveTo(start.x, start.y);
    for (const point of points.slice(1)) context.lineTo(point.x, point.y);
  }

  private drawCore(engine: GameEngine, timestamp: number): void {
    const context = this.context;
    const destinations: Vec2[] = [];
    for (const path of engine.level.paths) {
      const destination = path.waypoints[path.waypoints.length - 1];
      if (destination && !destinations.some((point) => Math.hypot(point.x - destination.x, point.y - destination.y) < 5)) {
        destinations.push(destination);
      }
    }
    for (const destination of destinations) {
      const x = Math.min(WIDTH - 32, destination.x - 26);
      const pulse = 1 + Math.sin(timestamp / 260) * 0.08;
      context.save();
      context.translate(x, destination.y);
      context.shadowColor = engine.level.palette.core;
      context.shadowBlur = 22;
      context.strokeStyle = engine.level.palette.core;
      context.fillStyle = hexToRgba(engine.level.palette.core, 0.22);
      context.lineWidth = 3;
      polygon(context, 6, 27 * pulse, Math.PI / 6);
      context.fill();
      context.stroke();
      context.shadowBlur = 0;
      context.fillStyle = "#eafff9";
      context.font = "700 11px system-ui";
      context.textAlign = "center";
      context.fillText("CORE", 0, 4);
      context.restore();
    }
  }

  private drawPads(engine: GameEngine, timestamp: number): void {
    const context = this.context;
    for (const pad of engine.level.buildPads) {
      if (engine.towers.some((tower) => tower.padId === pad.id)) continue;
      const locked = engine.isPadLocked(pad.id);
      const selected = engine.selectedPadId === pad.id;
      const pulse = 1 + Math.sin(timestamp / 300) * 0.05;
      context.save();
      context.translate(pad.x, pad.y);
      context.strokeStyle = locked ? "rgba(160,170,185,0.4)" : selected ? "#ffffff" : "rgba(119, 236, 214, 0.65)";
      context.fillStyle = locked ? "rgba(35,40,50,0.62)" : selected ? "rgba(92,235,210,0.26)" : "rgba(35,90,83,0.32)";
      context.lineWidth = selected ? 3 : 2;
      polygon(context, 6, (selected ? 31 : 27) * (selected ? pulse : 1), Math.PI / 6);
      context.fill();
      context.stroke();
      context.setLineDash([3, 5]);
      context.strokeStyle = locked ? "rgba(210,215,225,0.3)" : "rgba(188,255,238,0.42)";
      polygon(context, 6, 19, Math.PI / 6);
      context.stroke();
      context.setLineDash([]);
      context.fillStyle = locked ? "rgba(230,235,240,0.55)" : "rgba(207,255,245,0.8)";
      context.font = "700 14px system-ui";
      context.textAlign = "center";
      context.fillText(locked ? "×" : "+", 0, 5);
      context.restore();
    }
  }

  private drawObstacles(engine: GameEngine, timestamp: number): void {
    for (const obstacle of engine.obstacles) {
      if (!obstacle.alive) continue;
      this.drawObstacle(obstacle, obstacle.id === engine.selectedObstacleId, timestamp);
    }
  }

  private drawObstacle(obstacle: Obstacle, selected: boolean, timestamp: number): void {
    const context = this.context;
    context.save();
    context.translate(obstacle.x, obstacle.y);
    if (selected) {
      context.strokeStyle = "rgba(255, 212, 105, 0.9)";
      context.lineWidth = 2;
      context.setLineDash([5, 5]);
      context.beginPath();
      context.arc(0, 0, obstacle.radius + 10 + Math.sin(timestamp / 180) * 2, 0, Math.PI * 2);
      context.stroke();
      context.setLineDash([]);
    }
    context.fillStyle = "#576172";
    context.strokeStyle = "#919caf";
    context.lineWidth = 2;
    polygon(context, 7, obstacle.radius, 0.18);
    context.fill();
    context.stroke();
    context.fillStyle = "rgba(255,255,255,0.18)";
    polygon(context, 5, obstacle.radius * 0.48, -0.6);
    context.fill();
    context.restore();
    this.drawHealthBar(obstacle.x, obstacle.y - obstacle.radius - 13, 48, obstacle.hp / obstacle.maxHp, "#ffd36a");
  }

  private drawTowerRanges(engine: GameEngine, timestamp: number): void {
    const tower = engine.selectedTower;
    if (!tower) return;
    const level = TOWER_CONFIGS[tower.configId].levels[tower.level];
    const context = this.context;
    context.save();
    context.strokeStyle = hexToRgba(TOWER_CONFIGS[tower.configId].color, 0.7);
    context.fillStyle = hexToRgba(TOWER_CONFIGS[tower.configId].color, 0.08);
    context.lineWidth = 2;
    context.setLineDash([7, 7]);
    context.beginPath();
    context.arc(tower.x, tower.y, level.range + Math.sin(timestamp / 320), 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.restore();
  }

  private drawTowers(engine: GameEngine, timestamp: number): void {
    for (const tower of engine.towers) this.drawTower(tower, tower.id === engine.selectedTowerId, timestamp);
  }

  private drawTower(tower: Tower, selected: boolean, timestamp: number): void {
    const context = this.context;
    const config = TOWER_CONFIGS[tower.configId];
    context.save();
    context.translate(tower.x, tower.y);
    context.shadowColor = config.color;
    context.shadowBlur = selected ? 20 : 8;
    context.fillStyle = "rgba(6,16,25,0.92)";
    context.strokeStyle = selected ? "#ffffff" : config.color;
    context.lineWidth = selected ? 3 : 2;
    polygon(context, 6, 28, Math.PI / 6);
    context.fill();
    context.stroke();
    context.shadowBlur = 0;

    if (tower.configId === "amplifier") {
      context.rotate(timestamp / 1400);
      context.strokeStyle = config.accent;
      context.lineWidth = 4;
      polygon(context, 4, 15 + tower.level * 2, Math.PI / 4);
      context.stroke();
      context.rotate(-timestamp / 700);
      polygon(context, 3, 8, Math.PI / 2);
      context.fillStyle = config.color;
      context.fill();
    } else {
      context.rotate(tower.angle);
      context.fillStyle = config.color;
      context.fillRect(-3, -6, 25 + tower.level * 4, 12);
      context.beginPath();
      context.arc(0, 0, 12 + tower.level * 2, 0, Math.PI * 2);
      context.fill();
      if (tower.configId === "cannon") {
        context.strokeStyle = config.accent;
        context.lineWidth = 4;
        context.strokeRect(7, -8, 18, 16);
      }
      if (tower.configId === "frost") {
        context.strokeStyle = config.accent;
        context.lineWidth = 2;
        for (let index = 0; index < 6; index += 1) {
          context.rotate(Math.PI / 3);
          context.beginPath();
          context.moveTo(8, 0);
          context.lineTo(17, 0);
          context.stroke();
        }
      }
      if (tower.configId === "piercing") {
        context.fillStyle = config.accent;
        context.beginPath();
        context.moveTo(32 + tower.level * 4, 0);
        context.lineTo(21, -5);
        context.lineTo(21, 5);
        context.closePath();
        context.fill();
      }
    }

    context.rotate(-tower.angle);
    for (let index = 0; index <= tower.level; index += 1) {
      context.fillStyle = config.accent;
      context.beginPath();
      context.arc(-8 + index * 8, 21, 2.5, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }

  private drawProjectiles(engine: GameEngine, timestamp: number): void {
    const context = this.context;
    for (const projectile of engine.projectiles) {
      context.save();
      context.translate(projectile.x, projectile.y);
      context.shadowColor = projectile.color;
      context.shadowBlur = 14;
      context.fillStyle = projectile.color;
      if (projectile.kind === "cannon") {
        context.beginPath();
        context.arc(0, 0, 6, 0, Math.PI * 2);
        context.fill();
      } else if (projectile.kind === "frost") {
        context.rotate(timestamp / 180);
        polygon(context, 4, 5, Math.PI / 4);
        context.fill();
      } else {
        context.rotate(timestamp / 300);
        context.fillRect(-6, -2, 12, 4);
      }
      context.restore();
    }
  }

  private drawEnemies(engine: GameEngine, timestamp: number): void {
    for (const enemy of engine.enemies) this.drawEnemy(enemy, timestamp);
  }

  private drawEnemy(enemy: Enemy, timestamp: number): void {
    const context = this.context;
    const config = ENEMY_CONFIGS[enemy.configId];
    const angle = Math.atan2(enemy.forwardY, enemy.forwardX);
    const radius = config.radius * (enemy.elite ? 1.16 : 1);
    context.save();
    context.translate(enemy.x, enemy.y);
    context.rotate(angle);
    context.shadowColor = config.color;
    context.shadowBlur = enemy.elite || enemy.configId === "commander" ? 18 : 5;
    context.fillStyle = config.color;
    context.strokeStyle = enemy.elite ? "#fff3a1" : config.accent;
    context.lineWidth = enemy.elite ? 3 : 2;

    if (enemy.configId === "runner") {
      polygon(context, 3, radius, 0);
    } else if (enemy.configId === "shield") {
      polygon(context, 6, radius, 0);
    } else if (enemy.configId === "heavy") {
      context.fillRect(-radius, -radius, radius * 2, radius * 2);
      context.strokeRect(-radius, -radius, radius * 2, radius * 2);
    } else if (enemy.configId === "engineer") {
      polygon(context, 8, radius, Math.PI / 8);
    } else if (enemy.configId === "knight") {
      polygon(context, enemy.knightDismounted ? 5 : 4, radius, Math.PI / 4);
    } else if (enemy.configId === "commander") {
      context.rotate(timestamp / 1900);
      polygon(context, 8, radius, Math.PI / 8);
    } else {
      context.beginPath();
      context.arc(0, 0, radius, 0, Math.PI * 2);
    }
    context.fill();
    context.stroke();
    context.shadowBlur = 0;

    if (enemy.configId === "shield") {
      context.fillStyle = config.accent;
      context.fillRect(radius * 0.35, -radius * 0.9, 6, radius * 1.8);
    }
    if (enemy.configId === "engineer") {
      context.strokeStyle = "#d7fff6";
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(-7, 0);
      context.lineTo(7, 0);
      context.moveTo(0, -7);
      context.lineTo(0, 7);
      context.stroke();
    }
    if (enemy.configId === "commander") {
      context.rotate(-timestamp / 1900);
      context.fillStyle = "#5c1721";
      context.beginPath();
      context.arc(0, 0, radius * 0.45, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "#fff2a8";
      context.font = "900 13px system-ui";
      context.textAlign = "center";
      context.fillText(String(enemy.bossPhase), 0, 5);
    }
    context.restore();

    if (enemy.shieldHp > 0) {
      context.save();
      context.strokeStyle = "rgba(105, 235, 255, 0.88)";
      context.lineWidth = 2;
      context.setLineDash([4, 3]);
      context.beginPath();
      context.arc(enemy.x, enemy.y, radius + 7 + Math.sin(timestamp / 160), 0, Math.PI * 2);
      context.stroke();
      context.restore();
    }
    if (enemy.slowPercent > 0) {
      context.save();
      context.strokeStyle = "rgba(167, 145, 255, 0.85)";
      context.lineWidth = 3;
      context.beginPath();
      context.arc(enemy.x, enemy.y, radius + 3, 0, Math.PI * 2);
      context.stroke();
      context.restore();
    }
    this.drawHealthBar(
      enemy.x,
      enemy.y - radius - 12,
      enemy.configId === "commander" ? 74 : 38,
      enemy.hp / enemy.maxHp,
      enemy.configId === "commander" ? "#ffd05f" : "#ff6078",
    );
  }

  private drawHealthBar(x: number, y: number, width: number, ratio: number, color: string): void {
    const context = this.context;
    context.save();
    context.fillStyle = "rgba(5, 9, 15, 0.82)";
    context.fillRect(x - width / 2 - 1, y - 1, width + 2, 6);
    context.fillStyle = color;
    context.fillRect(x - width / 2, y, Math.max(0, width * Math.min(1, ratio)), 4);
    context.restore();
  }

  private drawEdgeVignette(): void {
    const context = this.context;
    const vignette = context.createRadialGradient(WIDTH / 2, HEIGHT / 2, 250, WIDTH / 2, HEIGHT / 2, 760);
    vignette.addColorStop(0, "rgba(0,0,0,0)");
    vignette.addColorStop(1, "rgba(0,0,0,0.42)");
    context.fillStyle = vignette;
    context.fillRect(0, 0, WIDTH, HEIGHT);
  }
}
