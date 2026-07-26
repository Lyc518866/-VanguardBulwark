import "./styles.css";
import { ENEMY_CONFIGS, LEVELS, TOWER_CONFIGS, TOWER_ORDER, getLevel } from "./game/config";
import { GameEngine, getSellRefund } from "./game/engine";
import { GameRenderer } from "./game/renderer";
import type {
  GameEvent,
  SaveDataV1,
  TargetMode,
  TowerId,
  TutorialProgress,
} from "./game/types";
import { loadSave, persistSave, resetSave } from "./storage/save";

const FIXED_STEP_MS = 1000 / 60;
const loadResult = loadSave();
let save: SaveDataV1 = loadResult.data;
let engine: GameEngine | null = null;
let renderer: GameRenderer | null = null;
let animationFrame = 0;
let lastFrameTime = performance.now();
let accumulator = 0;
let lastHudRefresh = 0;
let lastRender = 0;
let tutorial: TutorialProgress = createTutorialProgress();
let toastTimer = 0;

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("Missing #app root");

app.innerHTML = `
  <div class="app-shell">
    <header class="topbar">
      <button class="brand" id="brand-home" aria-label="返回主菜单">
        <span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span>
        <span><b>VANGUARD</b><small>先锋壁垒</small></span>
      </button>
      <div class="topbar-actions">
        <span class="build-badge">MVP · DEV</span>
        <button class="icon-button" id="settings-button" aria-label="打开设置">⚙</button>
      </div>
    </header>

    <main class="screen-stack">
      <section class="screen home-screen is-active" id="home-screen" aria-labelledby="hero-title">
        <div class="hero-noise"></div>
        <div class="hero-copy">
          <p class="eyebrow">ORIGINAL ROUTE DEFENSE / 原创路线塔防</p>
          <h1 id="hero-title">守住最后的<br /><span>先锋壁垒</span></h1>
          <p class="hero-summary">五种防御塔，八级敌军，三条逐渐崩坏的防线。部署、升级、判断，然后坚持到军团统领倒下。</p>
          <div class="hero-actions">
            <button class="primary-button" id="continue-button"><span>进入防线</span><b>→</b></button>
            <button class="secondary-button" id="level-select-button">选择关卡</button>
          </div>
          <div class="hero-stats" aria-label="游戏内容">
            <div><strong>05</strong><span>防御塔</span></div>
            <div><strong>08</strong><span>敌军类型</span></div>
            <div><strong>45</strong><span>战斗波次</span></div>
          </div>
        </div>
        <div class="hero-visual" aria-hidden="true">
          <div class="radar-ring ring-one"></div>
          <div class="radar-ring ring-two"></div>
          <div class="radar-ring ring-three"></div>
          <div class="core-emblem"><span>VB</span></div>
          <div class="signal signal-a"></div>
          <div class="signal signal-b"></div>
          <div class="signal signal-c"></div>
          <p>CORE STATUS<br /><b>STANDBY</b></p>
        </div>
      </section>

      <section class="screen level-screen" id="level-screen" aria-labelledby="level-title">
        <div class="section-heading">
          <div>
            <p class="eyebrow">DEFENSE NETWORK</p>
            <h2 id="level-title">选择防线</h2>
          </div>
          <button class="ghost-button" id="level-back-button">← 返回</button>
        </div>
        <div class="level-grid" id="level-grid"></div>
      </section>

      <section class="screen game-screen" id="game-screen" aria-label="塔防战场">
        <div class="battle-hud" aria-live="polite">
          <div class="hud-cluster">
            <div class="hud-stat gold-stat"><small>资源</small><strong id="gold-value">400</strong></div>
            <div class="hud-stat core-stat"><small>核心</small><strong><span id="core-value">20</span>/20</strong></div>
            <div class="hud-stat"><small>波次</small><strong><span id="wave-value">0</span>/15</strong></div>
            <div class="hud-stat enemy-stat"><small>敌军</small><strong id="enemy-value">0</strong></div>
          </div>
          <div class="hud-actions">
            <button class="hud-button wave-button" id="start-wave-button">提前开波 <span>+16</span></button>
            <button class="hud-button speed-button" id="speed-button" aria-label="切换游戏速度">1×</button>
            <button class="hud-button" id="pause-button" aria-label="暂停">Ⅱ</button>
          </div>
        </div>

        <div class="battle-layout">
          <div class="canvas-frame">
            <canvas id="game-canvas" width="1280" height="720" aria-label="塔防游戏战场"></canvas>
            <div class="canvas-label top-left"><span id="level-name-label">晨曦前哨</span><small id="wave-name-label">整备防线</small></div>
            <div class="next-wave" id="next-wave-panel">
              <small>下一波</small>
              <strong id="next-wave-countdown">00:08</strong>
              <div id="wave-preview-icons"></div>
            </div>
          </div>

          <aside class="command-panel" aria-label="防线控制台">
            <div class="panel-header">
              <span>TACTICAL CONSOLE</span>
              <button class="panel-close" id="clear-selection-button" aria-label="清除选择">×</button>
            </div>
            <div id="context-panel" class="context-panel"></div>
            <div class="tutorial-card" id="tutorial-card">
              <div class="tutorial-heading"><span>新手训练</span><button id="hide-tutorial-button">收起</button></div>
              <ul id="tutorial-list"></ul>
            </div>
            <div class="event-log" id="event-log" aria-live="polite">
              <p><time>系统</time> 防线控制台已连接。</p>
            </div>
          </aside>
        </div>
      </section>
    </main>

    <div class="toast" id="toast" role="status"></div>

    <div class="modal-backdrop" id="modal-backdrop" aria-hidden="true">
      <section class="modal" id="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <button class="modal-close" id="modal-close-button" aria-label="关闭">×</button>
        <div id="modal-content"></div>
      </section>
    </div>
  </div>
`;

const must = <T extends Element>(selector: string): T => {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Missing element ${selector}`);
  return element;
};

const homeScreen = must<HTMLElement>("#home-screen");
const levelScreen = must<HTMLElement>("#level-screen");
const gameScreen = must<HTMLElement>("#game-screen");
const levelGrid = must<HTMLDivElement>("#level-grid");
const canvas = must<HTMLCanvasElement>("#game-canvas");
const contextPanel = must<HTMLDivElement>("#context-panel");
const eventLog = must<HTMLDivElement>("#event-log");
const modalBackdrop = must<HTMLDivElement>("#modal-backdrop");
const modalContent = must<HTMLDivElement>("#modal-content");
const toast = must<HTMLDivElement>("#toast");

const targetModeLabels: Record<TargetMode, string> = {
  progress: "最接近终点",
  nearest: "距离最近",
  strongest: "最强",
  lowest: "血量最低",
};

function createTutorialProgress(): TutorialProgress {
  return { build: false, upgrade: false, sell: false, clear: false, wave: false };
}

function showScreen(target: "home" | "levels" | "game"): void {
  homeScreen.classList.toggle("is-active", target === "home");
  levelScreen.classList.toggle("is-active", target === "levels");
  gameScreen.classList.toggle("is-active", target === "game");
  document.body.dataset.screen = target;
}

function renderLevelCards(): void {
  levelGrid.innerHTML = LEVELS.map((level) => {
    const locked = level.order > save.unlockedLevel;
    const stars = save.bestStars[level.id] ?? 0;
    const starLabel = [1, 2, 3].map((star) => `<span class="${star <= stars ? "earned" : ""}">★</span>`).join("");
    const enemies = [...new Set(level.waves.flatMap((wave) => wave.groups.map((group) => group.enemyId)))];
    return `
      <article class="level-card ${locked ? "is-locked" : ""}" style="--level-accent:${level.palette.core}">
        <div class="level-art">
          <span class="level-index">0${level.order}</span>
          <div class="mini-route"><i></i><i></i><i></i><i></i></div>
          <div class="level-lock">${locked ? "LOCKED" : level.subtitle}</div>
        </div>
        <div class="level-card-body">
          <div class="level-card-title"><div><small>${level.subtitle}</small><h3>${level.name}</h3></div><div class="stars">${starLabel}</div></div>
          <p>${level.description}</p>
          <div class="level-meta"><span>15 波</span><span>${level.buildPads.length} 建塔点</span><span>${enemies.length} 敌军</span></div>
          <button class="primary-button compact" data-level-id="${level.id}" ${locked ? "disabled" : ""}>
            ${locked ? "尚未解锁" : stars > 0 ? "再次防守" : "部署防线"}<b>${locked ? "◆" : "→"}</b>
          </button>
        </div>
      </article>
    `;
  }).join("");
}

function startLevel(levelId: string): void {
  closeModal();
  tutorial = createTutorialProgress();
  const level = getLevel(levelId);
  engine = new GameEngine(level, handleGameEvent);
  renderer = new GameRenderer(canvas);
  lastFrameTime = performance.now();
  accumulator = 0;
  lastHudRefresh = 0;
  lastRender = 0;
  must<HTMLElement>("#level-name-label").textContent = level.name;
  must<HTMLElement>("#wave-name-label").textContent = level.subtitle;
  showScreen("game");
  renderTutorial();
  refreshGameUi();
  cancelAnimationFrame(animationFrame);
  animationFrame = requestAnimationFrame(gameLoop);
  addLog(`${level.name}已载入，核心生命 ${level.coreHp}。`);
  showToast("选择建塔点，建立第一道防线", "info");
}

function stopGame(): void {
  cancelAnimationFrame(animationFrame);
  engine = null;
  renderer = null;
  accumulator = 0;
}

function gameLoop(timestamp: number): void {
  if (!engine || !renderer) return;
  const delta = Math.min(250, Math.max(0, timestamp - lastFrameTime));
  lastFrameTime = timestamp;
  accumulator += delta;
  let catchUpSteps = 0;
  while (accumulator >= FIXED_STEP_MS && catchUpSteps < 5) {
    for (let speedStep = 0; speedStep < engine.speed; speedStep += 1) engine.update(FIXED_STEP_MS);
    accumulator -= FIXED_STEP_MS;
    catchUpSteps += 1;
  }
  if (catchUpSteps >= 5 && accumulator >= FIXED_STEP_MS) accumulator = 0;

  const renderInterval = save.settings.powerSaving ? 1000 / 30 : 0;
  if (timestamp - lastRender >= renderInterval) {
    renderer.render(engine, timestamp);
    lastRender = timestamp;
  }
  if (timestamp - lastHudRefresh >= 180) {
    refreshHud();
    lastHudRefresh = timestamp;
  }
  animationFrame = requestAnimationFrame(gameLoop);
}

function handleGameEvent(event: GameEvent): void {
  if (event.type === "message") {
    addLog(event.message);
    showToast(event.message, event.tone ?? "info");
  }
  if (event.type === "tutorial") {
    tutorial[event.action] = true;
    renderTutorial();
  }
  if (event.type === "selection") renderContextPanel();
  if (event.type === "victory") handleVictory(event.stars);
  if (event.type === "defeat") showDefeat(event.reason);
  refreshGameUi();
}

function refreshGameUi(): void {
  refreshHud();
  renderContextPanel();
}

function refreshHud(): void {
  if (!engine) return;
  must<HTMLElement>("#gold-value").textContent = String(engine.gold);
  must<HTMLElement>("#core-value").textContent = String(engine.coreHp);
  must<HTMLElement>("#wave-value").textContent = String(engine.waveNumber);
  must<HTMLElement>("#enemy-value").textContent = String(engine.remainingEnemies);
  must<HTMLButtonElement>("#speed-button").textContent = `${engine.speed}×`;
  must<HTMLElement>("#wave-name-label").textContent = engine.nextWaveLabel;

  const startButton = must<HTMLButtonElement>("#start-wave-button");
  const countdown = Math.max(0, Math.ceil(engine.prepareRemainingMs / 1000));
  startButton.disabled = !engine.preparing || engine.state !== "PLAYING";
  startButton.innerHTML = engine.preparing
    ? `提前开波 <span>+${countdown * 2}</span>`
    : `战斗中 <span>${engine.remainingEnemies}</span>`;
  must<HTMLElement>("#next-wave-countdown").textContent = engine.preparing
    ? `00:${String(countdown).padStart(2, "0")}`
    : `${engine.remainingEnemies} 敌军`;
  must<HTMLElement>("#next-wave-panel").classList.toggle("is-live", !engine.preparing);
  must<HTMLElement>("#wave-preview-icons").innerHTML = engine.nextWaveEnemyIds
    .map((id) => `<span title="${ENEMY_CONFIGS[id].name}" style="--enemy:${ENEMY_CONFIGS[id].color}">${ENEMY_CONFIGS[id].tier}</span>`)
    .join("");
}

function renderContextPanel(): void {
  if (!engine) return;
  const selectedTower = engine.selectedTower;
  const selectedObstacle = engine.selectedObstacle;

  if (selectedTower) {
    const config = TOWER_CONFIGS[selectedTower.configId];
    const level = config.levels[selectedTower.level];
    const upgradeCost = level.upgradeCost;
    contextPanel.innerHTML = `
      <div class="selection-card" style="--selection:${config.color}">
        <div class="selection-title"><span class="tower-symbol">${config.shortName.slice(0, 1)}</span><div><small>${config.role}</small><h3>${config.name} <em>LV.${selectedTower.level + 1}</em></h3></div></div>
        <p>${config.description}</p>
        <div class="stat-grid">
          <div><small>伤害</small><strong>${level.damage || "—"}</strong></div>
          <div><small>射程</small><strong>${level.range}</strong></div>
          <div><small>间隔</small><strong>${level.attackIntervalMs ? `${(level.attackIntervalMs / 1000).toFixed(2)}s` : "光环"}</strong></div>
          <div><small>返还</small><strong>${getSellRefund(selectedTower)}</strong></div>
        </div>
        ${selectedTower.configId === "amplifier" ? "" : `<button class="target-button" id="target-mode-button"><span>目标优先</span><b>${targetModeLabels[selectedTower.targetMode]}</b></button>`}
        <div class="panel-actions">
          <button class="primary-button compact" id="upgrade-button" ${upgradeCost === null ? "disabled" : ""}>
            ${upgradeCost === null ? "已满级" : `升级 · ${upgradeCost}`}<b>↑</b>
          </button>
          <button class="danger-button" id="sell-button">出售 +${getSellRefund(selectedTower)}</button>
        </div>
      </div>
    `;
    document.querySelector<HTMLButtonElement>("#upgrade-button")?.addEventListener("click", () => {
      if (engine && selectedTower) engine.upgradeTower(selectedTower.id);
    });
    document.querySelector<HTMLButtonElement>("#sell-button")?.addEventListener("click", () => {
      if (engine && selectedTower) engine.sellTower(selectedTower.id);
    });
    document.querySelector<HTMLButtonElement>("#target-mode-button")?.addEventListener("click", () => {
      if (!engine || !selectedTower) return;
      const mode = engine.cycleTargetMode(selectedTower.id);
      if (mode) showToast(`目标优先：${targetModeLabels[mode]}`, "info");
    });
    return;
  }

  if (selectedObstacle) {
    const ratio = Math.max(0, selectedObstacle.hp / selectedObstacle.maxHp);
    contextPanel.innerHTML = `
      <div class="selection-card obstacle-card">
        <div class="selection-title"><span class="tower-symbol">◆</span><div><small>清除目标</small><h3>${selectedObstacle.name}</h3></div></div>
        <p>攻击塔在射程内没有敌人时会优先清除此目标。</p>
        <div class="obstacle-progress"><i style="width:${ratio * 100}%"></i></div>
        <div class="stat-grid two"><div><small>耐久</small><strong>${Math.ceil(selectedObstacle.hp)}/${selectedObstacle.maxHp}</strong></div><div><small>奖励</small><strong>+${selectedObstacle.reward}</strong></div></div>
      </div>
    `;
    return;
  }

  if (engine.selectedPadId) {
    contextPanel.innerHTML = `
      <div class="build-menu">
        <div class="panel-section-title"><small>BUILD PAD</small><h3>部署防御塔</h3></div>
        <div class="tower-list">
          ${TOWER_ORDER.map((id, index) => {
            const tower = TOWER_CONFIGS[id];
            return `<button class="tower-option" data-tower-id="${id}" style="--tower:${tower.color}" ${engine && engine.gold < tower.buildCost ? "disabled" : ""}>
              <span class="tower-key">${index + 1}</span><i>${tower.shortName.slice(0, 1)}</i><b>${tower.shortName}<small>${tower.role}</small></b><em>${tower.buildCost}</em>
            </button>`;
          }).join("")}
        </div>
      </div>
    `;
    contextPanel.querySelectorAll<HTMLButtonElement>("[data-tower-id]").forEach((button) => {
      button.addEventListener("click", () => {
        if (engine?.selectedPadId) engine.buildTower(engine.selectedPadId, button.dataset.towerId as TowerId);
      });
    });
    return;
  }

  contextPanel.innerHTML = `
    <div class="intel-panel">
      <div class="panel-section-title"><small>FIELD INTEL</small><h3>${engine.nextWaveLabel}</h3></div>
      <p>${engine.preparing ? "选择六边形建塔点部署防御塔，或提前开启下一波获取奖励。" : "防线正在自动攻击。选择防御塔可升级、出售或修改目标优先级。"}</p>
      <div class="intel-row"><span>地图</span><b>${engine.level.name}</b></div>
      <div class="intel-row"><span>当前进度</span><b>${engine.waveNumber} / ${engine.totalWaves}</b></div>
      <div class="intel-row"><span>核心状态</span><b>${engine.coreHp > 10 ? "稳定" : engine.coreHp > 0 ? "危险" : "失守"}</b></div>
    </div>
  `;
}

function renderTutorial(): void {
  const labels: Array<[keyof TutorialProgress, string]> = [
    ["build", "建造一座防御塔"],
    ["upgrade", "升级任意防御塔"],
    ["sell", "出售一座防御塔"],
    ["clear", "清除一个障碍物"],
    ["wave", "主动开启一波敌军"],
  ];
  must<HTMLUListElement>("#tutorial-list").innerHTML = labels
    .map(([key, label]) => `<li class="${tutorial[key] ? "done" : ""}"><span>${tutorial[key] ? "✓" : "○"}</span>${label}</li>`)
    .join("");
}

function addLog(message: string): void {
  const line = document.createElement("p");
  line.innerHTML = `<time>${new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}</time> ${message}`;
  eventLog.prepend(line);
  while (eventLog.children.length > 6) eventLog.lastElementChild?.remove();
}

function showToast(message: string, tone: "info" | "warning" | "success"): void {
  window.clearTimeout(toastTimer);
  toast.textContent = message;
  toast.dataset.tone = tone;
  toast.classList.add("is-visible");
  toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 2600);
}

function handleVictory(stars: number): void {
  if (!engine) return;
  const level = engine.level;
  save.bestStars[level.id] = Math.max(save.bestStars[level.id] ?? 0, stars);
  save.unlockedLevel = Math.min(3, Math.max(save.unlockedLevel, level.order + 1));
  persistSave(save);
  const nextLevel = LEVELS.find((candidate) => candidate.order === level.order + 1);
  openModal(`
    <div class="result-modal victory-result">
      <p class="eyebrow">DEFENSE COMPLETE</p>
      <h2 id="modal-title">${level.name}守住了</h2>
      <div class="result-stars">${[1, 2, 3].map((star) => `<span class="${star <= stars ? "earned" : ""}">★</span>`).join("")}</div>
      <p>核心剩余 ${engine.coreHp}/${engine.maxCoreHp}，最高星级已保存。</p>
      <div class="result-actions">
        ${nextLevel ? `<button class="primary-button" data-result="next" data-level-id="${nextLevel.id}"><span>下一防线</span><b>→</b></button>` : `<button class="primary-button" data-result="levels"><span>MVP 已通关</span><b>★</b></button>`}
        <button class="secondary-button" data-result="retry">再次防守</button>
        <button class="ghost-button" data-result="levels">返回关卡</button>
      </div>
    </div>
  `, false);
  bindResultButtons(level.id);
}

function showDefeat(reason: string): void {
  if (!engine) return;
  const levelId = engine.level.id;
  openModal(`
    <div class="result-modal defeat-result">
      <p class="eyebrow">CORE OFFLINE</p>
      <h2 id="modal-title">防线失守</h2>
      <div class="defeat-mark">×</div>
      <p>${reason}。调整塔型搭配、升级顺序或目标优先级后再次尝试。</p>
      <div class="result-actions">
        <button class="primary-button" data-result="retry"><span>重新部署</span><b>↻</b></button>
        <button class="ghost-button" data-result="levels">返回关卡</button>
      </div>
    </div>
  `, false);
  bindResultButtons(levelId);
}

function bindResultButtons(currentLevelId: string): void {
  modalContent.querySelectorAll<HTMLButtonElement>("[data-result]").forEach((button) => {
    button.addEventListener("click", () => {
      const action = button.dataset.result;
      if (action === "retry") startLevel(currentLevelId);
      if (action === "next" && button.dataset.levelId) startLevel(button.dataset.levelId);
      if (action === "levels") {
        stopGame();
        closeModal();
        renderLevelCards();
        showScreen("levels");
      }
    });
  });
}

function openSettings(): void {
  const inGameSettings = Boolean(engine && gameScreen.classList.contains("is-active") && (engine.state === "PLAYING" || engine.state === "PAUSED"));
  const pausedForSettings = engine?.state === "PLAYING";
  if (pausedForSettings) engine?.pause("打开设置，战斗已暂停");
  const settings = save.settings;
  openModal(`
    <div class="settings-modal">
      <p class="eyebrow">SYSTEM SETTINGS</p>
      <h2 id="modal-title">游戏设置</h2>
      <label class="setting-row"><span><b>静音</b><small>关闭所有游戏音频</small></span><input type="checkbox" id="setting-muted" ${settings.muted ? "checked" : ""} /></label>
      <label class="setting-row"><span><b>减少动态效果</b><small>减少脉冲和屏幕动画</small></span><input type="checkbox" id="setting-motion" ${settings.reducedMotion ? "checked" : ""} /></label>
      <label class="setting-row"><span><b>省电模式</b><small>限制为 30 FPS 和较低像素倍率</small></span><input type="checkbox" id="setting-power" ${settings.powerSaving ? "checked" : ""} /></label>
      <button class="danger-button wide" id="reset-save-button">重置全部进度</button>
      ${inGameSettings ? `<button class="primary-button settings-return" id="settings-return-button"><span>保存并返回战斗</span><b>▶</b></button>` : ""}
    </div>
  `, !inGameSettings);
  must<HTMLInputElement>("#setting-muted").addEventListener("change", (event) => updateSetting("muted", (event.target as HTMLInputElement).checked));
  must<HTMLInputElement>("#setting-motion").addEventListener("change", (event) => updateSetting("reducedMotion", (event.target as HTMLInputElement).checked));
  must<HTMLInputElement>("#setting-power").addEventListener("change", (event) => updateSetting("powerSaving", (event.target as HTMLInputElement).checked));
  must<HTMLButtonElement>("#reset-save-button").addEventListener("click", () => {
    openConfirm("重置全部进度？", "星级、关卡解锁和设置将恢复默认。此操作无法直接撤销。", () => {
      save = resetSave();
      applySettings();
      renderLevelCards();
      if (inGameSettings) engine?.resume();
      closeModal();
      showToast("进度已重置", "success");
    }, openSettings);
  });
  document.querySelector<HTMLButtonElement>("#settings-return-button")?.addEventListener("click", () => {
    engine?.resume();
    closeModal();
  });
}

function updateSetting(key: "muted" | "reducedMotion" | "powerSaving", value: boolean): void {
  save.settings[key] = value;
  persistSave(save);
  applySettings();
}

function applySettings(): void {
  document.documentElement.classList.toggle("reduced-motion", save.settings.reducedMotion);
  document.documentElement.classList.toggle("power-saving", save.settings.powerSaving);
}

function openPauseModal(): void {
  if (!engine) return;
  openModal(`
    <div class="pause-modal">
      <p class="eyebrow">TACTICAL PAUSE</p>
      <h2 id="modal-title">战斗已暂停</h2>
      <p>所有敌军、子弹、状态和波次计时均已停止。</p>
      <div class="result-actions">
        <button class="primary-button" id="resume-button"><span>继续防守</span><b>▶</b></button>
        <button class="secondary-button" id="restart-button">重新开始</button>
        <button class="ghost-button" id="exit-level-button">退出关卡</button>
      </div>
    </div>
  `, false);
  must<HTMLButtonElement>("#resume-button").addEventListener("click", () => {
    engine?.resume();
    closeModal();
  });
  must<HTMLButtonElement>("#restart-button").addEventListener("click", () => {
    if (!engine) return;
    const levelId = engine.level.id;
    openConfirm("重新开始当前关卡？", "本局未结算的进度将丢失。", () => startLevel(levelId));
  });
  must<HTMLButtonElement>("#exit-level-button").addEventListener("click", () => {
    openConfirm("退出当前关卡？", "本局未结算的进度将丢失。", () => {
      stopGame();
      closeModal();
      renderLevelCards();
      showScreen("levels");
    });
  });
}

function openConfirm(title: string, body: string, onConfirm: () => void, onCancel: () => void = closeModal): void {
  openModal(`
    <div class="confirm-modal">
      <p class="eyebrow">CONFIRM ACTION</p>
      <h2 id="modal-title">${title}</h2>
      <p>${body}</p>
      <div class="result-actions horizontal">
        <button class="danger-button" id="confirm-action-button">确认</button>
        <button class="secondary-button" id="cancel-action-button">取消</button>
      </div>
    </div>
  `);
  must<HTMLButtonElement>("#confirm-action-button").addEventListener("click", onConfirm);
  must<HTMLButtonElement>("#cancel-action-button").addEventListener("click", onCancel);
}

function openModal(content: string, closable = true): void {
  modalContent.innerHTML = content;
  modalBackdrop.classList.add("is-open");
  modalBackdrop.setAttribute("aria-hidden", "false");
  must<HTMLButtonElement>("#modal-close-button").hidden = !closable;
}

function closeModal(): void {
  modalBackdrop.classList.remove("is-open");
  modalBackdrop.setAttribute("aria-hidden", "true");
}

must<HTMLButtonElement>("#brand-home").addEventListener("click", () => {
  if (engine) {
    const shouldResume = engine.state === "PLAYING";
    if (shouldResume) engine.pause("离开确认期间战斗已暂停");
    openConfirm("返回主菜单？", "当前战斗不会保存。", () => {
      stopGame();
      closeModal();
      showScreen("home");
    }, () => {
      if (shouldResume) engine?.resume();
      closeModal();
    });
  } else showScreen("home");
});
must<HTMLButtonElement>("#settings-button").addEventListener("click", openSettings);
must<HTMLButtonElement>("#modal-close-button").addEventListener("click", closeModal);
must<HTMLButtonElement>("#continue-button").addEventListener("click", () => {
  const nextLevel = LEVELS.find((level) => level.order === save.unlockedLevel) ?? LEVELS[0];
  if (nextLevel) startLevel(nextLevel.id);
});
must<HTMLButtonElement>("#level-select-button").addEventListener("click", () => {
  renderLevelCards();
  showScreen("levels");
});
must<HTMLButtonElement>("#level-back-button").addEventListener("click", () => showScreen("home"));
levelGrid.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-level-id]");
  if (button?.dataset.levelId && !button.disabled) startLevel(button.dataset.levelId);
});
canvas.addEventListener("pointerdown", (event) => {
  if (!engine || !renderer || (engine.state !== "PLAYING" && engine.state !== "PAUSED")) return;
  const point = renderer.toWorld(event.clientX, event.clientY);
  engine.selectAt(point.x, point.y);
});
must<HTMLButtonElement>("#start-wave-button").addEventListener("click", () => engine?.startWave());
must<HTMLButtonElement>("#speed-button").addEventListener("click", () => {
  if (engine) engine.setSpeed(engine.speed === 1 ? 2 : 1);
});
must<HTMLButtonElement>("#pause-button").addEventListener("click", () => {
  if (!engine) return;
  engine.pause();
  openPauseModal();
});
must<HTMLButtonElement>("#clear-selection-button").addEventListener("click", () => engine?.clearSelection());
must<HTMLButtonElement>("#hide-tutorial-button").addEventListener("click", () => {
  must<HTMLElement>("#tutorial-card").classList.toggle("is-collapsed");
});

document.addEventListener("keydown", (event) => {
  if (!engine || !gameScreen.classList.contains("is-active")) return;
  if (event.code === "Space") {
    event.preventDefault();
    engine.startWave();
  }
  if (event.code === "Escape" && engine.state === "PLAYING") {
    engine.pause();
    openPauseModal();
  }
  const numeric = Number(event.key);
  if (numeric >= 1 && numeric <= 5 && engine.selectedPadId) {
    const towerId = TOWER_ORDER[numeric - 1];
    if (towerId) engine.buildTower(engine.selectedPadId, towerId);
  }
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden && engine?.state === "PLAYING") {
    engine.pause("页面进入后台，战斗已自动暂停");
  }
});

window.addEventListener("focus", () => {
  if (engine?.state === "PAUSED" && !modalBackdrop.classList.contains("is-open")) openPauseModal();
});

applySettings();
renderLevelCards();
renderTutorial();
showScreen("home");
if (loadResult.recovered) {
  window.setTimeout(() => showToast(loadResult.storageAvailable ? "检测到损坏存档，已恢复默认进度" : "本地存储不可用，将使用临时进度", "warning"), 400);
}
