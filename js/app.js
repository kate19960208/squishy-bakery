import { SquishyAudio } from "./audio.js?v=20261225c";
import { SquishyEngine, DRIZZLE_COLORS, TEMP_CONFIG, FEEL_PRESETS } from "./squishy-engine.js?v=20261225c";
import { createRecorder } from "./recorder.js?v=20261225c";
import { TRAY_PRESETS } from "./tray-and-toys.js?v=20261225c";

const PASTEL_SWATCHES = [
  { name: "香芋紫", hex: "#c8b6ff" },
  { name: "奶油黄", hex: "#fde68a" },
  { name: "白桃粉", hex: "#ffb3c6" },
  { name: "薄荷蓝", hex: "#a8e6cf" },
  { name: "天空冰", hex: "#a5d8ff" },
  { name: "焦糖奶", hex: "#f2c68f" },
  { name: "生椰白", hex: "#f8f4ec" },
  { name: "抹茶绿", hex: "#b8d89c" }
];

const MAKE_STEPS = [
  {
    id: "shape",
    title: "步骤 1/4 · 选造型与材质",
    sub: "11 款造型任选 + 大理石混色/果冻/奶油/水晶/磨砂 5 种质感",
    nextLabel: "下一步：加填充物 →"
  },
  {
    id: "filling",
    title: "步骤 2/4 · 内部填充 & 爆浆流心",
    sub: "放进珍珠/闪片/气泡，再选一款按压时会涌出来的爆浆流心口味！",
    nextLabel: "下一步：裹脆壳与淋酱 →"
  },
  {
    id: "coating",
    title: "步骤 3/4 · 裹脆壳 & 裱花淋酱",
    sub: "支持「✍️ 自己淋」自由裱花，或「⚡ 一键速成」自动挤出精致花样",
    nextLabel: "下一步：贴 Toppings 装饰 →"
  },
  {
    id: "toppings",
    title: "步骤 4/4 · Toppings 甜品装饰",
    sub: "点击捏捏表面任意位置贴草莓/蓝莓/饼干，或一键精致撒料",
    nextLabel: "🎉 做好了，去开捏！"
  }
];

const audio = new SquishyAudio();
const canvas = document.getElementById("canvas");
const engine = new SquishyEngine(canvas, audio);

// DOM 元素
const modeTabs = document.querySelectorAll(".mode-tab");
const panelPlay = document.getElementById("panel-play");
const panelMake = document.getElementById("panel-make");
const panelPresets = document.getElementById("panel-presets");
const makeHeader = document.getElementById("make-header");
const hintBanner = document.getElementById("hint-banner");
const hintText = document.getElementById("hint-text");
const pipingCursor = document.getElementById("piping-cursor");
const bakeryRack = document.getElementById("bakery-rack");
const bottomDock = document.getElementById("bottom-dock");
const btnToggleDock = document.getElementById("btn-toggle-dock");
const dockToggleLabel = btnToggleDock.querySelector(".dock-toggle-label");
const zenDock = document.getElementById("zen-dock");
const toastEl = document.getElementById("toast");

let currentMode = "play";
let currentStepIndex = 0;
let isZenMode = false;
let isDockCollapsed = false;
let toastTimer = null;

function setDockCollapsed(collapsed) {
  isDockCollapsed = Boolean(collapsed);
  bottomDock.classList.toggle("collapsed", isDockCollapsed);
  document.body.classList.toggle("dock-collapsed", isDockCollapsed);
  btnToggleDock.setAttribute("aria-expanded", String(!isDockCollapsed));
  dockToggleLabel.textContent = isDockCollapsed ? "展开面板" : "隐藏面板";
}

btnToggleDock.addEventListener("click", () => {
  setDockCollapsed(!isDockCollapsed);
  audio.playUiTap();
});

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 1800);
}

// 渲染配色圆点
const swatchRow = document.getElementById("color-swatches");
PASTEL_SWATCHES.forEach((sw, idx) => {
  const btn = document.createElement("button");
  btn.className = "swatch" + (idx === 0 ? " active" : "");
  btn.style.background = sw.hex;
  btn.title = sw.name;
  btn.dataset.color = sw.hex;
  btn.addEventListener("click", () => {
    swatchRow.querySelectorAll(".swatch").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    engine.state.color = sw.hex;
    engine.updateMaterialOnly();
    audio.playPop();
  });
  swatchRow.appendChild(btn);
});

function setMode(mode) {
  currentMode = mode;
  modeTabs.forEach(t => t.classList.toggle("active", t.dataset.mode === mode));

  panelPlay.classList.toggle("hidden", mode !== "play");
  panelMake.classList.toggle("hidden", mode !== "make");
  panelPresets.classList.toggle("hidden", mode !== "presets");
  makeHeader.classList.toggle("hidden", mode !== "make");
  hintBanner.classList.toggle("hidden", mode === "make");

  if (mode === "play") {
    hintText.textContent = "按住压扁外扩 · 双指/滚轮或右侧±自由缩放 · 盘上碎片点一下可碾碎";
    pipingCursor.classList.add("hidden");
  } else if (mode === "presets") {
    hintText.textContent = "点击下方 11 款招牌捏捏即刻切换，也可以直接上手戳捏";
    pipingCursor.classList.add("hidden");
  }

  engine.setMode(mode, MAKE_STEPS[currentStepIndex].id);
  updatePipingCursorVisibility();
}

function setMakeStep(index) {
  currentStepIndex = Math.max(0, Math.min(MAKE_STEPS.length - 1, index));
  const step = MAKE_STEPS[currentStepIndex];

  document.querySelectorAll(".step-pill").forEach((p, idx) => {
    p.classList.toggle("active", idx === currentStepIndex);
  });
  document.querySelectorAll(".make-step-content").forEach(el => {
    el.classList.toggle("hidden", el.dataset.stepPanel !== step.id);
  });

  document.getElementById("step-card-title").textContent = step.title;
  document.getElementById("step-card-sub").textContent = step.sub;
  document.getElementById("btn-prev-step").classList.toggle("hidden", currentStepIndex === 0);
  document.getElementById("btn-next-step").textContent = step.nextLabel;

  engine.setMode("make", step.id);
  updatePipingCursorVisibility();
}

function updatePipingCursorVisibility() {
  const isCoating = !isZenMode && currentMode === "make" && MAKE_STEPS[currentStepIndex].id === "coating";
  const isManual = engine.state.drizzleMode === "manual";
  if (!isCoating || !isManual) {
    pipingCursor.classList.add("hidden");
  }
  bakeryRack.classList.toggle("hidden", !isCoating);
  const color = DRIZZLE_COLORS[engine.state.drizzleFlavor] || DRIZZLE_COLORS.dark;
  pipingCursor.style.setProperty("--drizzle-color", color);
  bakeryRack.style.setProperty("--drizzle-color", color);
}

// 裱花袋跟随鼠标移动与按压挤酱动效（仅「自己淋」模式激活）
window.addEventListener("pointermove", (e) => {
  if (
    !isZenMode &&
    currentMode === "make" &&
    MAKE_STEPS[currentStepIndex].id === "coating" &&
    engine.state.drizzleMode === "manual" &&
    e.target === canvas
  ) {
    pipingCursor.classList.remove("hidden");
    pipingCursor.style.left = `${e.clientX}px`;
    pipingCursor.style.top = `${e.clientY}px`;
  } else {
    pipingCursor.classList.add("hidden");
  }
});

window.addEventListener("pointerdown", (e) => {
  if (
    e.target === canvas &&
    currentMode === "make" &&
    MAKE_STEPS[currentStepIndex].id === "coating" &&
    engine.state.drizzleMode === "manual"
  ) {
    pipingCursor.classList.add("squeezing");
  }
});

window.addEventListener("pointerup", () => {
  pipingCursor.classList.remove("squeezing");
});

// 极简全屏模式切换
function setZenMode(enabled) {
  isZenMode = enabled;
  document.body.classList.toggle("zen-mode", enabled);
  zenDock.classList.toggle("hidden", !enabled);
  if (enabled) {
    setMode("play");
    showToast("已进入极简全屏开捏模式 🎬");
  }
  updatePipingCursorVisibility();
}

document.getElementById("btn-zen").addEventListener("click", () => {
  setZenMode(true);
  audio.playUiTap();
});

document.getElementById("btn-zen-exit").addEventListener("click", () => {
  setZenMode(false);
  audio.playUiTap();
});

document.getElementById("btn-zen-recoat").addEventListener("click", () => {
  engine.restoreAll();
  audio.playChime();
  showToast("已复原脆壳、淋酱与装饰 ✨");
});

document.getElementById("btn-zen-photo").addEventListener("click", () => {
  const url = engine.capturePhoto();
  const a = document.createElement("a");
  a.href = url;
  a.download = `squishy-bakery-${Date.now()}.png`;
  a.click();
  audio.playChime();
  showToast("已保存捏捏定妆照 📸");
});

// 右侧视角缩放胶囊（平滑推近特写 / 拉远看全景 / 一键居中适配）
document.getElementById("btn-zoom-in").addEventListener("click", () => {
  engine.zoomBy(0.80);
  audio.playUiTap();
});
document.getElementById("btn-zoom-out").addEventListener("click", () => {
  engine.zoomBy(1.25);
  audio.playUiTap();
});
document.getElementById("btn-zoom-reset").addEventListener("click", () => {
  engine.resetView();
  audio.playUiTap();
  showToast("已恢复完整视角 ⊡");
});

// 顶部模式切换
modeTabs.forEach(tab => {
  tab.addEventListener("click", () => {
    setMode(tab.dataset.mode);
    // 切换到「定制烘焙」或「招牌款」时若面板处于隐藏状态则自动展开，方便操作
    if (isDockCollapsed && tab.dataset.mode !== "play") {
      setDockCollapsed(false);
    }
    audio.playUiTap();
  });
});

// 顶部音效 & 复原 & 60fps 带声录屏
const btnSound = document.getElementById("btn-sound");
btnSound.addEventListener("click", () => {
  audio.setEnabled(!audio.enabled);
  btnSound.textContent = audio.enabled ? "🔊" : "🔇";
  if (audio.enabled) {
    audio.playPop();
  }
  showToast(audio.enabled ? "ASMR 音效已开启 🔊" : "已静音 🔇");
});

const btnRecord = document.getElementById("btn-record");
const recLabel = document.getElementById("rec-label");
const btnZenRecord = document.getElementById("btn-zen-record");

const recorder = createRecorder({
  canvas,
  getAudioStream: () => audio.getAudioStream(),
  onStateChange: (st) => {
    if (st.error) {
      showToast(st.error);
      return;
    }
    btnRecord.classList.toggle("recording", Boolean(st.active));
    btnZenRecord.classList.toggle("recording", Boolean(st.active));
    if (st.active) {
      recLabel.textContent = st.elapsed || "00:00";
      btnZenRecord.textContent = `⏹ ${st.elapsed || "00:00"}`;
    } else if (st.saving) {
      recLabel.textContent = "保存中";
      btnZenRecord.textContent = "保存中...";
    } else {
      recLabel.textContent = "录屏";
      btnZenRecord.textContent = "🔴 录屏";
      if (st.saved && !st.saved.cancelled) {
        showToast("已导出 60fps 立体声 ASMR 视频 🎬");
      }
    }
  }
});

function toggleRecording() {
  audio.unlock();
  if (recorder.isActive()) {
    recorder.stop();
  } else {
    if (recorder.start()) {
      showToast("开始录制 60fps 画面 + ASMR 立体声 🔴");
    }
  }
}

btnRecord.addEventListener("click", toggleRecording);
btnZenRecord.addEventListener("click", toggleRecording);

// 3 档真实软体手感切换（Q弹 / 奶油慢回弹留坑 / 水感果冻）
document.querySelectorAll("#feel-controls .mini-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#feel-controls .mini-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    const f = btn.dataset.feel;
    engine.state.feel = f;
    audio.playUiTap();
    showToast(`已切换手感：${FEEL_PRESETS[f].label}`);
  });
});

// 冰箱温度切换（-4°C / 22°C / 36°C）
document.querySelectorAll("#temp-controls .mini-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#temp-controls .mini-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    const t = btn.dataset.temp;
    engine.setTemp(t);
    audio.playUiTap();
    showToast(`已切换温度：${TEMP_CONFIG[t].label}`);
  });
});

// 托盘材质切换（陶瓷盘 / 胡桃木 / 粉紫硅胶垫）
document.querySelectorAll("#tray-controls .mini-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#tray-controls .mini-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    const kind = btn.dataset.tray;
    engine.setTray(kind);
    audio.unlock();
    audio.playTrayBounce(0, kind);
    showToast(`已切换托盘：${TRAY_PRESETS[kind].label}`);
  });
});

document.getElementById("btn-reset").addEventListener("click", () => {
  engine.restoreAll();
  audio.playChime();
  showToast("已一键复原脆壳、淋酱与全部装饰 ✨");
});

// 开捏工具栏
document.querySelectorAll(".tool-btn[data-tool]").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tool-btn[data-tool]").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    engine.state.tool = btn.dataset.tool;
    audio.playUiTap();
  });
});

document.getElementById("btn-recoat").addEventListener("click", () => {
  engine.restoreAll();
  audio.playChime();
  showToast("已复原脆壳、淋酱与装饰，继续捏吧！");
});

document.getElementById("btn-photo").addEventListener("click", () => {
  const url = engine.capturePhoto();
  const a = document.createElement("a");
  a.href = url;
  a.download = `squishy-bakery-${Date.now()}.png`;
  a.click();
  audio.playChime();
  showToast("已保存捏捏定妆照 📸");
});

// 定制步骤切换
document.querySelectorAll(".step-pill").forEach((pill, idx) => {
  pill.addEventListener("click", () => {
    setMakeStep(idx);
    audio.playPop();
  });
});

document.getElementById("btn-prev-step").addEventListener("click", () => {
  setMakeStep(currentStepIndex - 1);
});

document.getElementById("btn-next-step").addEventListener("click", () => {
  if (currentStepIndex < MAKE_STEPS.length - 1) {
    setMakeStep(currentStepIndex + 1);
    audio.playPop();
  } else {
    setMode("play");
    audio.playChime();
    showToast("你的专属捏捏出炉啦，快戳戳看！");
  }
});

// Step 1: 造型 & 材质
document.querySelectorAll("#shape-options .chip").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#shape-options .chip").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    engine.state.shape = btn.dataset.shape;
    engine.rebuildSquishy({ keepDecor: false });
    audio.playChime();
  });
});

document.querySelectorAll("#material-options .chip").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#material-options .chip").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    engine.state.material = btn.dataset.mat;
    engine.updateMaterialOnly();
    audio.playPop();
  });
});

// Step 2: 填充物、爆浆流心 & 密度
document.querySelectorAll("#filling-options .chip").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#filling-options .chip").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    engine.state.filling = btn.dataset.filling;
    engine.rebuildFillings();
    audio.playPop();
  });
});

document.querySelectorAll("#ooze-options .chip").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#ooze-options .chip").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    engine.state.oozeFlavor = btn.dataset.ooze;
    audio.playPop();
    showToast(btn.dataset.ooze === "none" ? "已关闭爆浆流心" : `已注入：${btn.textContent.trim()}（去开捏压压看！）`);
  });
});

document.querySelectorAll("#filling-density .chip").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#filling-density .chip").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    engine.state.density = btn.dataset.density;
    engine.rebuildFillings();
    audio.playPop();
  });
});

// Step 3: 脆壳 & 裱花淋酱
document.querySelectorAll("#shell-options .chip").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#shell-options .chip").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    engine.state.shell = btn.dataset.shell;
    engine.rebuildShell();
    audio.playChime();
  });
});

// 淋酱模式切换：自己淋 vs 一键速成
const autoDrizzleBar = document.getElementById("auto-drizzle-bar");
let lastAutoPattern = "zigzag";

document.querySelectorAll("#drizzle-mode-options .chip[data-dmode]").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#drizzle-mode-options .chip[data-dmode]").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    const mode = btn.dataset.dmode;
    engine.state.drizzleMode = mode;
    engine._updateCursorStyle();
    autoDrizzleBar.classList.toggle("hidden", mode !== "auto");
    updatePipingCursorVisibility();

    if (mode === "auto") {
      document.getElementById("step-card-sub").textContent = "已切至「一键速成」：点下方花样即可自动流畅挤出淋酱，可叠加多色！";
      engine.runAutoDrizzle(lastAutoPattern, engine.state.drizzleFlavor, { animated: true, replace: false });
      showToast("⚡ 一键速成淋酱中...");
    } else {
      document.getElementById("step-card-sub").textContent = "已切至「自己淋」：鼠标移到捏捏表面按住拖拽，自由裱花挤酱！";
      audio.playPop();
    }
  });
});

document.querySelectorAll("#drizzle-pattern-options .chip[data-pattern]").forEach(btn => {
  btn.addEventListener("click", () => {
    lastAutoPattern = btn.dataset.pattern;
    engine.runAutoDrizzle(lastAutoPattern, engine.state.drizzleFlavor, { animated: true, replace: false });
    showToast(`⚡ 自动挤出：${btn.textContent.trim()}`);
  });
});

document.querySelectorAll("#drizzle-options .chip[data-drizzle]").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#drizzle-options .chip[data-drizzle]").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    engine.state.drizzleFlavor = btn.dataset.drizzle;
    updatePipingCursorVisibility();
    audio.playPop();
  });
});

document.getElementById("btn-undo-drizzle").addEventListener("click", () => {
  engine.undoDrizzle();
  showToast("已撤销上一道淋酱");
});

document.getElementById("btn-clear-drizzle").addEventListener("click", () => {
  engine.clearDrizzle();
  showToast("已清空淋酱");
});

// Step 4: Toppings 装饰
document.querySelectorAll("#topping-options .chip").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#topping-options .chip").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    engine.state.toppingType = btn.dataset.topping;
    audio.playPop();
  });
});

document.getElementById("btn-auto-toppings").addEventListener("click", () => {
  engine.autoDecorate();
  showToast("已洒满精致甜品装饰 🍓");
});

document.getElementById("btn-undo-topping").addEventListener("click", () => {
  engine.undoTopping();
});

document.getElementById("btn-clear-toppings").addEventListener("click", () => {
  engine.clearToppings();
  showToast("已清空装饰");
});

// 招牌预设切换
document.querySelectorAll(".preset-card").forEach(card => {
  card.addEventListener("click", () => {
    document.querySelectorAll(".preset-card").forEach(c => c.classList.remove("active"));
    card.classList.add("active");
    engine.loadPreset(card.dataset.preset);
    syncMakeUiWithState();
    audio.playChime();
    showToast(`已切换：${card.querySelector(".preset-name").textContent}`);
  });
});

function syncMakeUiWithState() {
  document.querySelectorAll("#shape-options .chip").forEach(b =>
    b.classList.toggle("active", b.dataset.shape === engine.state.shape)
  );
  document.querySelectorAll("#material-options .chip").forEach(b =>
    b.classList.toggle("active", b.dataset.mat === engine.state.material)
  );
  swatchRow.querySelectorAll(".swatch").forEach(b =>
    b.classList.toggle("active", b.dataset.color === engine.state.color)
  );
  document.querySelectorAll("#filling-options .chip").forEach(b =>
    b.classList.toggle("active", b.dataset.filling === engine.state.filling)
  );
  document.querySelectorAll("#ooze-options .chip").forEach(b =>
    b.classList.toggle("active", b.dataset.ooze === engine.state.oozeFlavor)
  );
  document.querySelectorAll("#shell-options .chip").forEach(b =>
    b.classList.toggle("active", b.dataset.shell === engine.state.shell)
  );
}

// 初始化默认加载招牌「芋泥莓果黄油」
engine.loadPreset("lavender-butter");
syncMakeUiWithState();
setMode("play");
