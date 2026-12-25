import * as THREE from 'three';

const sm01 = x => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

// ───────────────────────── 托盘材质（视觉 + 物理弹跳 + 碰撞声学） ─────────────────────────
export const TRAY_PRESETS = {
  ceramic: {
    id: 'ceramic',
    label: '陶瓷盘',
    restitution: 0.44,
    friction: 0.78,
    roughness: 0.24,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    metalness: 0.02,
    color: 0xfef8ff,
  },
  wood: {
    id: 'wood',
    label: '胡桃木',
    restitution: 0.34,
    friction: 0.72,
    roughness: 0.58,
    clearcoat: 0.22,
    clearcoatRoughness: 0.45,
    metalness: 0.0,
    color: 0xffffff,
  },
  silicone: {
    id: 'silicone',
    label: '硅胶垫',
    restitution: 0.16,
    friction: 0.52,
    roughness: 0.74,
    clearcoat: 0.04,
    clearcoatRoughness: 0.7,
    metalness: 0.0,
    color: 0xffffff,
  },
};

const _trayTexCache = {};

export function getTrayTextures(kind) {
  if (_trayTexCache[kind]) return _trayTexCache[kind];
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');

  const bcv = document.createElement('canvas');
  bcv.width = bcv.height = S;
  const bg = bcv.getContext('2d');

  let seed = kind === 'wood' ? 19 : kind === 'silicone' ? 37 : 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  if (kind === 'ceramic') {
    const gr = g.createRadialGradient(S * 0.5, S * 0.5, S * 0.05, S * 0.5, S * 0.5, S * 0.5);
    gr.addColorStop(0, '#fffcff');
    gr.addColorStop(0.74, '#f8f0f9');
    gr.addColorStop(0.88, '#efe3f3');
    gr.addColorStop(0.95, '#fbf4fc');
    gr.addColorStop(1, '#e6d6ec');
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);

    // 窑变细微釉点
    for (let i = 0; i < 650; i++) {
      g.fillStyle = rnd() < 0.65 ? 'rgba(180,150,190,0.06)' : 'rgba(255,255,255,0.22)';
      g.beginPath();
      g.arc(rnd() * S, rnd() * S, 0.7 + rnd() * 1.4, 0, Math.PI * 2);
      g.fill();
    }
    // 淡淡的拉坯同心圆与描金细边
    g.strokeStyle = 'rgba(218,195,160,0.38)';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(S * 0.5, S * 0.5, S * 0.455, 0, Math.PI * 2);
    g.stroke();

    bg.fillStyle = '#808080';
    bg.fillRect(0, 0, S, S);
    for (let r = 20; r < S * 0.48; r += 7) {
      bg.strokeStyle = r % 14 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';
      bg.lineWidth = 2;
      bg.beginPath();
      bg.arc(S * 0.5, S * 0.5, r, 0, Math.PI * 2);
      bg.stroke();
    }
  } else if (kind === 'wood') {
    g.fillStyle = '#8d5d3b';
    g.fillRect(0, 0, S, S);
    bg.fillStyle = '#808080';
    bg.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y++) {
      const wave = Math.sin(y * 0.045) * 14 + Math.sin(y * 0.013) * 26;
      const v = Math.sin((y + wave) * 0.16) * 0.5 + 0.5;
      const r = Math.round(112 + v * 46 + (rnd() - 0.5) * 8);
      const grn = Math.round(72 + v * 32 + (rnd() - 0.5) * 6);
      const b = Math.round(45 + v * 22 + (rnd() - 0.5) * 5);
      g.fillStyle = `rgb(${r},${grn},${b})`;
      g.fillRect(0, y, S, 1.5);

      const bv = Math.round(115 + v * 32);
      bg.fillStyle = `rgb(${bv},${bv},${bv})`;
      bg.fillRect(0, y, S, 1.5);
    }
    // 细木纤维
    for (let i = 0; i < 900; i++) {
      const x = rnd() * S, y = rnd() * S, len = 18 + rnd() * 65;
      g.strokeStyle = rnd() < 0.5 ? 'rgba(65,36,18,0.16)' : 'rgba(205,155,105,0.12)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + len, y + (rnd() - 0.5) * 3);
      g.stroke();
    }
    // 边缘微暗倒角
    const vg = g.createRadialGradient(S * 0.5, S * 0.5, S * 0.36, S * 0.5, S * 0.5, S * 0.5);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(42,22,10,0.28)');
    g.fillStyle = vg;
    g.fillRect(0, 0, S, S);
  } else {
    // 奶油硅胶防滑垫：柔和粉紫 + 细腻磨砂与防滑微凸点
    const gr = g.createRadialGradient(S * 0.5, S * 0.5, S * 0.04, S * 0.5, S * 0.5, S * 0.5);
    gr.addColorStop(0, '#f4e6f7');
    gr.addColorStop(0.85, '#ead8f2');
    gr.addColorStop(1, '#dfd0ea');
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);

    bg.fillStyle = '#787878';
    bg.fillRect(0, 0, S, S);
    const step = 16;
    for (let y = step / 2; y < S; y += step) {
      for (let x = step / 2; x < S; x += step) {
        const dx = x - S * 0.5, dy = y - S * 0.5;
        if (dx * dx + dy * dy > (S * 0.44) ** 2) continue;
        g.fillStyle = 'rgba(255,255,255,0.34)';
        g.beginPath();
        g.arc(x, y, 2.2, 0, Math.PI * 2);
        g.fill();
        bg.fillStyle = '#b4b4b4';
        bg.beginPath();
        bg.arc(x, y, 2.6, 0, Math.PI * 2);
        bg.fill();
      }
    }
  }

  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const bumpMap = new THREE.CanvasTexture(bcv);
  bumpMap.anisotropy = 4;

  _trayTexCache[kind] = { map, bumpMap, preset: TRAY_PRESETS[kind] };
  return _trayTexCache[kind];
}

// ───────────────────────── 新增 3 款爆款脆皮造型与贴图 ─────────────────────────

// 1) 流心烤红薯：微微弯曲的长椭球 + 烤焦微皱表皮
export function sweetPotatoShape(x, y, z) {
  const taper = 1 - 0.12 * x * x;
  const X = x * 1.48;
  let Y = y * 0.74 * taper + 0.14 * (x * x - 0.35);
  const Z = z * 0.78 * taper;
  const wrinkle = 1 + 0.025 * Math.sin(x * 16 + z * 9) * Math.cos(y * 12);
  const t = Y + 0.46;
  Y = -0.46 + 0.625 * t + 0.375 * Math.sqrt(t * t + 0.015);
  return [X * wrinkle, Y, Z * wrinkle];
}

export function sweetPotatoShellGrad(x, y, z) {
  // 红薯脆蜡皮：紫红焦糖色渐变
  const lin = c => c.map(v => Math.pow(Math.max(0.01, Math.min(1, v)), 2.2));
  const top = sm01((y - 0.15) / 0.75);
  const end = sm01(Math.abs(x) / 1.4);
  const n = 0.05 * Math.sin(x * 11 + z * 9) * Math.cos(y * 10);
  const r = 0.56 - 0.14 * top - 0.1 * end + n;
  const g = 0.23 - 0.07 * top - 0.04 * end + n * 0.5;
  const b = 0.28 - 0.06 * top + 0.02 * end + n * 0.4;
  return lin([r, g, b]);
}

export function makeSweetPotatoTex(bakeTex) {
  return bakeTex(256, 73, (dx, dy, dz) => {
    const core = 0.5 + 0.5 * Math.sin(dx * 10 + dy * 7) * Math.cos(dz * 9 + dx * 5);
    // 金黄蜜薯肉
    return [248 - 10 * core, 184 - 18 * core, 52 - 14 * core];
  });
}

// 2) 酥皮菠萝包：蓬松圆包 + 经典菱格菠萝酥纹
export function pineappleBunShape(x, y, z) {
  let r = 1.0;
  if (y > -0.1) {
    // 顶部经典菱格鼓纹
    const u = (x + z) * 5.2;
    const v = (x - z) * 5.2;
    const grid = Math.abs(Math.sin(u)) * Math.abs(Math.sin(v));
    const cap = sm01((y + 0.05) / 0.45);
    r += 0.055 * cap * Math.pow(grid, 0.55);
  }
  const X = x * 1.14 * r;
  let Y = y * 0.84 * r;
  const Z = z * 1.14 * r;
  const t = Y + 0.48;
  Y = -0.48 + 0.625 * t + 0.375 * Math.sqrt(t * t + 0.016);
  return [X, Y, Z];
}

export function pineappleShellGrad(x, y, z) {
  const lin = c => c.map(v => Math.pow(Math.max(0.01, Math.min(1, v)), 2.2));
  const u = (x + z) * 5.2, v = (x - z) * 5.2;
  const groove = 1 - sm01(Math.min(Math.abs(Math.sin(u)), Math.abs(Math.sin(v))) * 4.0);
  const top = sm01((y - 0.2) / 0.7);
  // 金黄酥皮 + 浅色菱格缝
  const r = 0.96 - 0.06 * top + 0.04 * groove;
  const g = 0.72 - 0.14 * top + 0.16 * groove;
  const b = 0.32 - 0.10 * top + 0.22 * groove;
  return lin([r, g, b]);
}

export function makePineappleTex(bakeTex) {
  return bakeTex(256, 79, (dx, dy, dz) => {
    const k = 0.5 + 0.5 * Math.sin(dx * 12 + dz * 8) * Math.sin(dy * 10);
    // 奶黄软面包芯
    return [255 - 6 * k, 232 - 12 * k, 168 - 16 * k];
  });
}

// 3) 爆浆白桃：带桃沟与微尖桃顶的可爱水蜜桃
export function peachShape(x, y, z) {
  // 桃顶微尖
  const tip = y > 0.25 ? 0.18 * Math.pow((y - 0.25) / 0.75, 1.6) : 0;
  // 正面桃沟（沿 z > 0, x ≈ 0 的柔和凹槽）
  const cleft = z > 0 ? 0.11 * Math.exp(-(x * x) / 0.045) * sm01(z * 2.2) * (1 - Math.abs(y) * 0.5) : 0;
  const r = 1.0 + tip - cleft;
  const X = x * 1.08 * r;
  let Y = y * 0.96 * r;
  const Z = z * 1.02 * r;
  const t = Y + 0.54;
  Y = -0.54 + 0.625 * t + 0.375 * Math.sqrt(t * t + 0.015);
  return [X, Y, Z];
}

export function peachShellGrad(x, y, z) {
  const lin = c => c.map(v => Math.pow(Math.max(0.01, Math.min(1, v)), 2.2));
  // 底部奶白 → 顶部娇嫩蜜桃粉
  const blush = sm01((y - 0.25) / 0.85) * 0.85 + sm01((z + 0.2) / 1.2) * 0.15;
  const r = 1.0;
  const g = 0.94 - 0.38 * blush;
  const b = 0.90 - 0.32 * blush;
  return lin([r, g, b]);
}

export function makePeachTex(bakeTex) {
  return bakeTex(256, 83, (dx, dy, dz) => {
    const blush = sm01((dy + 0.2) / 1.0);
    const v = 0.5 + 0.5 * Math.sin(dx * 9 + dz * 9);
    return [255, 224 - 46 * blush - 8 * v, 214 - 42 * blush - 8 * v];
  });
}

// ───────────────────────── DIY 工坊自定义配方工厂 ─────────────────────────
export const DIY_DEFAULTS = {
  shape: 'crisp',        // crisp | sweetpotato | pineapple | peach | egg | donut
  coreColor: '#ff96b2',  // 内芯主色
  marbleColor: '#fff0c8',// 混色副色（选大理石时生效）
  coreStyle: 'marble',   // solid | marble | burst
  juiceColor: '#ff9d24', // 爆浆流心色
  waxColor: '#fffaf5',   // 蜡壳色
  waxLayers: 2,          // 1 薄脆 | 2 标准 | 3 厚壳
  waxClear: 0.35,        // 0 不透明 ~ 0.85 晶透冰壳
  topping: 'sprinkles',  // none | sprinkles | nuts | gold
};

export function makeCustomClayTex(coreHex, marbleHex, isMarble) {
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  g.fillStyle = coreHex;
  g.fillRect(0, 0, S, S);

  let seed = 41;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  if (isMarble) {
    // 柔和奶油大理石条纹
    for (let i = 0; i < 16; i++) {
      g.strokeStyle = marbleHex;
      g.globalAlpha = 0.42 + rnd() * 0.35;
      g.lineWidth = 14 + rnd() * 28;
      g.lineCap = 'round';
      g.beginPath();
      const y0 = rnd() * S;
      g.moveTo(-20, y0);
      g.bezierCurveTo(S * 0.33, y0 + (rnd() - 0.5) * 180, S * 0.66, y0 + (rnd() - 0.5) * 180, S + 20, y0 + (rnd() - 0.5) * 120);
      g.stroke();
    }
    g.globalAlpha = 1;
  }

  for (let k = 0; k < 4200; k++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(60,30,50,0.05)';
    g.beginPath();
    g.arc(rnd() * S, rnd() * S, 1 + rnd() * 2.2, 0, Math.PI * 2);
    g.fill();
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
