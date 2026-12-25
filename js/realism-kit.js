import * as THREE from "three";

/**
 * 捏捏烘焙坊 2.0 写实微距视觉套件
 * 提供：
 *  1. 11 款模型的微距程序化纹理与凹凸贴图（硅胶微粒、花生壳网格、烘烤焦皮、面包气孔、木纹冰棍棒等）
 *  2. 写实分区顶点色（白桃腮红渐变、猫爪粉红肉垫、马卡龙三层夹心、菠萝酥顶、红薯烤皮、甜甜圈炸圈腰线）
 *  3. 附属真实 3D 部件（梦龙倒角木冰棍棒、白桃立体绿叶与果蒂、果冻袋透明压封边）
 *  4. 托盘动态融合流心酱池（告别一颗颗圆豆子，真正融汇成亮晶晶的稠厚流动酱池！）
 */

const _texCache = new Map();

function seededRnd(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/** 细腻硅胶/奶油/脆壳通用微粒凹凸贴图 */
export function getMicroBumpTex(kind = "soft") {
  const key = "bump_" + kind;
  if (_texCache.has(key)) return _texCache.get(key);

  const S = 256;
  const cv = document.createElement("canvas");
  cv.width = cv.height = S;
  const g = cv.getContext("2d");
  const rnd = seededRnd(kind === "peanut" ? 71 : kind === "wax" ? 53 : 29);

  g.fillStyle = "#808080";
  g.fillRect(0, 0, S, S);

  if (kind === "peanut") {
    // 真实花生壳菱形凸起网格
    g.strokeStyle = "rgba(230,230,230,0.45)";
    g.lineWidth = 3.5;
    const step = 20;
    for (let i = -S; i < S * 2; i += step) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + S, S);
      g.stroke();
      g.beginPath();
      g.moveTo(i, S);
      g.lineTo(i + S, 0);
      g.stroke();
    }
    for (let k = 0; k < 1800; k++) {
      g.fillStyle = rnd() < 0.5 ? "rgba(255,255,255,0.12)" : "rgba(40,40,40,0.12)";
      g.fillRect(rnd() * S, rnd() * S, 2, 2);
    }
  } else if (kind === "bread") {
    // 面包/甜甜圈/菠萝包细腻气孔颗粒
    for (let k = 0; k < 3500; k++) {
      const r = 0.7 + rnd() * 2.1;
      g.fillStyle = rnd() < 0.58 ? "rgba(60,60,60,0.16)" : "rgba(240,240,240,0.14)";
      g.beginPath();
      g.arc(rnd() * S, rnd() * S, r, 0, Math.PI * 2);
      g.fill();
    }
  } else if (kind === "wax") {
    // 巧克力/脆蜡微霜淋面细微流纹
    for (let k = 0; k < 1400; k++) {
      g.fillStyle = rnd() < 0.5 ? "rgba(255,255,255,0.08)" : "rgba(40,40,40,0.08)";
      g.beginPath();
      g.arc(rnd() * S, rnd() * S, 0.8 + rnd() * 2.5, 0, Math.PI * 2);
      g.fill();
    }
  } else {
    // 细腻硅胶/奶油微粒
    for (let k = 0; k < 2600; k++) {
      g.fillStyle = rnd() < 0.5 ? "rgba(255,255,255,0.09)" : "rgba(50,50,50,0.08)";
      g.fillRect(rnd() * S, rnd() * S, 1.5, 1.5);
    }
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(kind === "peanut" ? 3 : 2, kind === "peanut" ? 2 : 2);
  _texCache.set(key, tex);
  return tex;
}

/** 真实木纹冰棍棒贴图 */
function getWoodStickTex() {
  if (_texCache.has("wood_stick")) return _texCache.get("wood_stick");
  const S = 256;
  const cv = document.createElement("canvas");
  cv.width = cv.height = S;
  const g = cv.getContext("2d");
  const rnd = seededRnd(103);

  g.fillStyle = "#e6c391";
  g.fillRect(0, 0, S, S);

  for (let y = 0; y < S; y++) {
    const wave = Math.sin(y * 0.12) * 8 + Math.sin(y * 0.04) * 14;
    const tone = Math.sin((y + wave) * 0.18) * 10;
    const r = Math.min(255, Math.max(0, 224 + tone + (rnd() - 0.5) * 6));
    const gr = Math.min(255, Math.max(0, 188 + tone * 0.85 + (rnd() - 0.5) * 5));
    const b = Math.min(255, Math.max(0, 138 + tone * 0.7 + (rnd() - 0.5) * 5));
    g.fillStyle = `rgb(${r | 0},${gr | 0},${b | 0})`;
    g.fillRect(0, y, S, 1.5);
  }
  // 细木纤维丝
  for (let i = 0; i < 420; i++) {
    g.fillStyle = rnd() < 0.5 ? "rgba(150,104,54,0.14)" : "rgba(255,244,220,0.18)";
    g.fillRect(rnd() * S, rnd() * S, 16 + rnd() * 52, 1);
  }
  // 淡棕色烘焙烙印小标志
  g.fillStyle = "rgba(138,88,42,0.28)";
  g.font = "bold 20px sans-serif";
  g.textAlign = "center";
  g.fillText("BAKERY", S * 0.5, S * 0.52);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  _texCache.set("wood_stick", tex);
  return tex;
}

/** 底部柔和接触阴影（Contact AO，让捏捏沉甸甸稳稳贴在托盘上） */
export function createContactShadowDisc() {
  const S = 256;
  const cv = document.createElement("canvas");
  cv.width = cv.height = S;
  const g = cv.getContext("2d");
  const gr = g.createRadialGradient(S / 2, S / 2, S * 0.06, S / 2, S / 2, S * 0.48);
  gr.addColorStop(0, "rgba(48, 30, 56, 0.34)");
  gr.addColorStop(0.55, "rgba(48, 30, 56, 0.16)");
  gr.addColorStop(1, "rgba(48, 30, 56, 0.0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, S, S);

  const tex = new THREE.CanvasTexture(cv);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(3.0, 2.4),
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false
    })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.004;
  return mesh;
}

/**
 * 为 11 款捏捏注入写实分区渐变顶点色（与用户所选颜色相乘融合，既逼真又能随配色变化！）
 * 注意：顶点色以 1.0 为基准微调或混合，保证在任意马卡龙配色下都自然好看
 */
export function applyRealisticVertexColors(geo, shape, baseHex) {
  const pos = geo.attributes.position;
  const count = pos.count;
  const colors = new Float32Array(count * 3);
  const base = new THREE.Color(baseHex);
  const c = new THREE.Color();
  const tmp = new THREE.Color();

  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const minY = bb.min.y, maxY = bb.max.y;
  const spanY = Math.max(0.01, maxY - minY);

  const sm01 = (v) => {
    const t = Math.max(0, Math.min(1, v));
    return t * t * (3 - 2 * t);
  };

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ty = (y - minY) / spanY; // 0(底) ~ 1(顶)

    c.setRGB(1, 1, 1);

    if (shape === "peach") {
      // 底部乳白奶黄 → 顶部娇嫩鲜活蜜桃红晕渐变
      const blush = sm01((ty - 0.22) / 0.68);
      const bottom = new THREE.Color(0xfff1df);
      const top = base.clone().lerp(new THREE.Color(0xff4778), 0.55);
      c.copy(bottom).lerp(top, blush);
    } else if (shape === "paw") {
      // 奶白半透明爪身 + 娇嫩鲜明樱花粉立体掌垫与4颗指头肉垫！
      const outer = new THREE.Color(0xfff4f7).lerp(base, 0.18);
      const padCol = new THREE.Color(0xff5c97);
      const palmD = Math.hypot(x, z - 0.26);
      let padMask = sm01((0.48 - palmD) / 0.12);
      const toes = [[-0.64, -0.52], [-0.22, -0.74], [0.22, -0.74], [0.64, -0.52]];
      for (const [tx, tz] of toes) {
        const td = Math.hypot(x - tx, z - tz);
        padMask = Math.max(padMask, sm01((0.26 - td) / 0.08));
      }
      padMask *= sm01((ty - 0.42) / 0.20);
      c.copy(outer).lerp(padCol, padMask);
    } else if (shape === "macaron") {
      // 上下两层哑光酥壳 + 中间奶油白/奶黄夹心层！
      const midDist = Math.abs(ty - 0.48);
      const fillingMask = sm01((0.17 - midDist) / 0.05);
      const shellCol = base.clone();
      const creamCol = new THREE.Color(0xfff8eb);
      // 裙边微微焦糖感
      const footShade = 1.0 - 0.06 * sm01((0.26 - midDist) / 0.08);
      c.copy(shellCol).multiplyScalar(footShade).lerp(creamCol, fillingMask);
    } else if (shape === "sweetpotato") {
      // 外皮紫红焦糖烘烤色渐变 + 局部烤焦深色斑 + 底部蜜薯金黄微透
      const roast = sm01((ty - 0.15) / 0.72);
      const charSpot = 0.5 + 0.5 * Math.sin(x * 6.5 + z * 5.0) * Math.cos(y * 8.0);
      const skinCol = new THREE.Color(0x8e3b46).lerp(new THREE.Color(0x5d2431), charSpot * 0.45);
      const honeyCol = base.clone().lerp(new THREE.Color(0xf6b73c), 0.65);
      c.copy(honeyCol).lerp(skinCol, roast * 0.88);
    } else if (shape === "pineapple") {
      // 经典港式菠萝包：底部奶白松软面包 + 顶部金黄烤酥皮 + 浅奶色菱格裂纹！
      const cap = sm01((ty - 0.36) / 0.26);
      const u = (x + z) * 4.8, v = (x - z) * 4.8;
      const groove = 1.0 - sm01(Math.min(Math.abs(Math.sin(u)), Math.abs(Math.sin(v))) * 3.8);
      const bunCol = new THREE.Color(0xfdf1d6);
      const crustCol = base.clone().lerp(new THREE.Color(0xe59a38), 0.58);
      const crackCol = new THREE.Color(0xfff4d4);
      tmp.copy(crustCol).lerp(crackCol, groove * 0.55);
      c.copy(bunCol).lerp(tmp, cap);
    } else if (shape === "donut") {
      // 油炸甜甜圈：上下暖金黄烘烤面团 + 侧面腰部经典浅奶色“油炸腰线”！
      const waist = 1.0 - sm01(Math.abs(ty - 0.48) / 0.22);
      const fried = base.clone().lerp(new THREE.Color(0xe8a85a), 0.55);
      const lightRing = new THREE.Color(0xfdf0d5);
      c.copy(fried).lerp(lightRing, waist * 0.68);
    } else if (shape === "icecream") {
      // 梦龙雪糕内芯：浓郁丝滑香草奶黄 + 边缘柔和霜光
      const edge = sm01(ty);
      c.copy(base).lerp(new THREE.Color(0xfff9ea), 0.25 + (1 - edge) * 0.15);
    } else if (shape === "peanut") {
      // 烘烤花生壳：暖焦糖浅棕 + 凹槽加深
      const ridge = 0.5 + 0.5 * Math.sin(x * 11.0) * Math.cos(z * 11.0);
      c.copy(base).lerp(new THREE.Color(0xd9a66c), 0.35).multiplyScalar(0.92 + ridge * 0.1);
    } else {
      // butter / crystal / jelly：细腻顶部柔光过渡 + 底部微暖环境反光
      const ao = 0.90 + 0.12 * sm01(ty);
      c.copy(base).multiplyScalar(ao);
    }

    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
}

/**
 * 为特定造型构建写实附属 3D 部件（梦龙木冰棍棒 / 白桃绿叶桃蒂 / 果冻袋塑封边）
 */
export function buildShapeProps(shape) {
  const group = new THREE.Group();

  if (shape === "icecream") {
    // 真实倒角木纹冰棍棒（从雪糕左侧末端自然伸出）
    const stickShape = new THREE.Shape();
    const w = 1.15, h = 0.26, r = 0.125;
    stickShape.moveTo(-w / 2 + r, -h / 2);
    stickShape.lineTo(w / 2 - r, -h / 2);
    stickShape.absarc(w / 2 - r, 0, r, -Math.PI / 2, Math.PI / 2, false);
    stickShape.lineTo(-w / 2 + r, h / 2);
    stickShape.absarc(-w / 2 + r, 0, r, Math.PI / 2, -Math.PI / 2, false);

    const stickGeo = new THREE.ExtrudeGeometry(stickShape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 4
    });
    stickGeo.rotateX(Math.PI / 2);
    stickGeo.center();

    const stickMat = new THREE.MeshStandardMaterial({
      map: getWoodStickTex(),
      roughness: 0.72,
      metalness: 0.0
    });
    const stick = new THREE.Mesh(stickGeo, stickMat);
    stick.position.set(-1.58, 0.36, 0);
    stick.castShadow = true;
    stick.receiveShadow = true;
    group.add(stick);
  } else if (shape === "peach") {
    // 白桃顶部木质果蒂 + 两片鲜嫩渐变绿桃叶
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.036, 0.22, 10),
      new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.8 })
    );
    stem.position.set(0, 1.56, -0.02);
    stem.rotation.z = -0.18;
    stem.castShadow = true;
    group.add(stem);

    const leafShape = new THREE.Shape();
    leafShape.moveTo(0, 0);
    leafShape.quadraticCurveTo(0.22, 0.16, 0.48, 0.04);
    leafShape.quadraticCurveTo(0.24, -0.14, 0, 0);
    const leafGeo = new THREE.ExtrudeGeometry(leafShape, {
      depth: 0.016,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 2
    });
    const leafMat = new THREE.MeshPhysicalMaterial({
      color: 0x5bb85d,
      roughness: 0.36,
      clearcoat: 0.35
    });
    const leaf1 = new THREE.Mesh(leafGeo, leafMat);
    leaf1.position.set(0.02, 1.54, -0.02);
    leaf1.rotation.set(0.35, -0.25, 0.28);
    leaf1.castShadow = true;
    group.add(leaf1);

    const leaf2 = leaf1.clone();
    leaf2.scale.set(0.75, 0.75, 0.75);
    leaf2.rotation.set(0.55, 2.3, 0.38);
    group.add(leaf2);
  } else if (shape === "jelly") {
    // 果冻袋外圈透明压封热合边（逼真解压果冻包质感）
    const rimGeo = new THREE.RingGeometry(1.06, 1.24, 4, 1);
    rimGeo.rotateZ(Math.PI / 4);
    rimGeo.rotateX(-Math.PI / 2);
    const rimMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.15,
      transmission: 0.78,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide
    });
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.scale.set(1.24, 1, 1.24);
    rim.position.y = 0.22;
    group.add(rim);
  }

  return group;
}

/**
 * 动态融合流心酱池（贴合托盘的高光泽 Canvas 液池）
 * 爆浆液滴落盘后直接融进同一滩反光稠厚酱汁里，自然向四周流淌摊开！
 */
export class OozePuddleLayer {
  constructor(radius = 2.08) {
    this.radius = radius;
    this.size = 512;
    this.canvas = document.createElement("canvas");
    this.canvas.width = this.canvas.height = this.size;
    this.ctx = this.canvas.getContext("2d");

    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;

    this.mat = new THREE.MeshPhysicalMaterial({
      map: this.tex,
      transparent: true,
      opacity: 0.96,
      roughness: 0.06,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      depthWrite: false
    });

    this.mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 64), this.mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = 0.011;
    this.mesh.receiveShadow = true;

    this.drops = [];
    this.dirty = false;
  }

  addLandingDrop(worldX, worldZ, hexColor, strength = 1.0) {
    const u = (worldX / this.radius) * 0.5 + 0.5;
    const v = 0.5 - (worldZ / this.radius) * 0.5;
    const cx = u * this.size;
    const cy = v * this.size;

    const col = new THREE.Color(hexColor);
    const r = Math.round(col.r * 255);
    const gr = Math.round(col.g * 255);
    const b = Math.round(col.b * 255);
    // 边缘略深更有厚重果酱感
    const dr = Math.max(0, r - 28);
    const dg = Math.max(0, gr - 28);
    const db = Math.max(0, b - 28);

    this.drops.push({
      x: cx,
      y: cy,
      curR: 12 * strength,
      maxR: (34 + Math.random() * 24) * strength,
      rgb: `${r},${gr},${b}`,
      darkRgb: `${dr},${dg},${db}`,
      wobble: Array.from({ length: 8 }, () => 0.86 + Math.random() * 0.28)
    });
    this.dirty = true;
  }

  step(dt, flowSpeed = 1.0) {
    let anyGrowing = false;
    for (const d of this.drops) {
      if (d.curR < d.maxR) {
        d.curR = Math.min(d.maxR, d.curR + dt * 36 * flowSpeed);
        anyGrowing = true;
      }
    }
    if (anyGrowing || this.dirty) {
      this._redraw();
      this.dirty = false;
    }
  }

  _redraw() {
    const g = this.ctx;
    const S = this.size;
    g.clearRect(0, 0, S, S);
    if (this.drops.length === 0) {
      this.tex.needsUpdate = true;
      return;
    }

    // 1. 先绘制外圈微暗厚度投影，让整滩流心有真实立体液膜边缘
    for (const d of this.drops) {
      this._drawOrganicBlob(g, d.x, d.y + 2, d.curR * 1.04, d.wobble);
      g.fillStyle = `rgba(${d.darkRgb}, 0.55)`;
      g.fill();
    }

    // 2. 绘制饱和流心主体（互相重叠融合为一整滩稠厚果酱）
    for (const d of this.drops) {
      this._drawOrganicBlob(g, d.x, d.y, d.curR, d.wobble);
      const grad = g.createRadialGradient(d.x - d.curR * 0.22, d.y - d.curR * 0.22, d.curR * 0.08, d.x, d.y, d.curR);
      grad.addColorStop(0, `rgba(${d.rgb}, 0.96)`);
      grad.addColorStop(0.82, `rgba(${d.rgb}, 0.92)`);
      grad.addColorStop(1, `rgba(${d.darkRgb}, 0.84)`);
      g.fillStyle = grad;
      g.fill();
    }

    // 3. 顶部柔亮镜面反光高光斑
    for (const d of this.drops) {
      g.beginPath();
      g.ellipse(d.x - d.curR * 0.26, d.y - d.curR * 0.24, d.curR * 0.28, d.curR * 0.14, -0.45, 0, Math.PI * 2);
      g.fillStyle = "rgba(255,255,255,0.42)";
      g.fill();
    }

    this.tex.needsUpdate = true;
  }

  _drawOrganicBlob(g, x, y, r, wobble) {
    const n = wobble.length;
    g.beginPath();
    for (let i = 0; i <= n; i++) {
      const i0 = i % n;
      const i1 = (i + 1) % n;
      const a0 = (i0 / n) * Math.PI * 2;
      const a1 = (i1 / n) * Math.PI * 2;
      const x0 = x + Math.cos(a0) * r * wobble[i0];
      const y0 = y + Math.sin(a0) * r * wobble[i0];
      const x1 = x + Math.cos(a1) * r * wobble[i1];
      const y1 = y + Math.sin(a1) * r * wobble[i1];
      const mx = (x0 + x1) * 0.5;
      const my = (y0 + y1) * 0.5;
      if (i === 0) g.moveTo(mx, my);
      else g.quadraticCurveTo(x0, y0, mx, my);
    }
    g.closePath();
  }

  clear() {
    this.drops = [];
    this.ctx.clearRect(0, 0, this.size, this.size);
    this.tex.needsUpdate = true;
  }
}
