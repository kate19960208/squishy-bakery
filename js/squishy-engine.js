import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  TRAY_PRESETS,
  getTrayTextures,
  pineappleBunShape,
  makeCustomClayTex
} from "./tray-and-toys.js";
import {
  getMicroBumpTex,
  createContactShadowDisc,
  applyRealisticVertexColors,
  buildShapeProps,
  OozePuddleLayer
} from "./realism-kit.js";

export const FEEL_PRESETS = {
  bouncy: { label: "Q弹硅胶", stiffness: 22.0, damping: 0.87, bulge: 0.40, jiggleK: 105, jiggleD: 8.8 },
  slow:   { label: "奶油慢回弹", stiffness: 4.8,  damping: 0.72, bulge: 0.24, jiggleK: 42,  jiggleD: 12.5 },
  water:  { label: "水感果冻", stiffness: 12.0, damping: 0.94, bulge: 0.56, jiggleK: 68,  jiggleD: 4.5 }
};

const SHELL_COLORS = {
  whitechoc: { color: 0xfff8f0, roughness: 0.16, metalness: 0.02, transmission: 0.12, opacity: 0.94 },
  choco: { color: 0x452319, roughness: 0.15, metalness: 0.06, transmission: 0.0, opacity: 0.98 },
  strawberry: { color: 0xfba8c8, roughness: 0.18, metalness: 0.02, transmission: 0.12, opacity: 0.95 },
  matcha: { color: 0x8fb872, roughness: 0.22, metalness: 0.02, transmission: 0.08, opacity: 0.95 },
  ice: { color: 0xf0f8ff, roughness: 0.08, metalness: 0.0, transmission: 0.80, opacity: 0.58 }
};

export const DRIZZLE_COLORS = {
  dark: "#3b1f16",
  pink: "#f48fb1",
  cream: "#fff6e5",
  matcha: "#7da860",
  caramel: "#c97b36"
};

export const OOZE_FLAVORS = {
  none: null,
  mango: { label: "🥭 芒果流心", color: 0xffad1f, emissive: 0x3a1c00 },
  taro: { label: "🍠 香芋流心", color: 0xb695ff, emissive: 0x1e1138 },
  berry: { label: "🍓 草莓果酱", color: 0xf43f6e, emissive: 0x350814 },
  choco: { label: "🍫 熔岩巧克", color: 0x4b2416, emissive: 0x140804 },
  milk: { label: "🥛 炼乳爆浆", color: 0xfff3d6, emissive: 0x2a2114 },
  peach: { label: "🍑 白桃蜜浆", color: 0xff8fab, emissive: 0x33101a },
  matcha: { label: "🍵 抹茶熔岩", color: 0x7cb053, emissive: 0x142609 }
};

export const TEMP_CONFIG = {
  cold: {
    id: "cold",
    label: "❄️ -4°C 冰脆",
    stiffMult: 1.42,
    dampOffset: 0.02,
    crackRadiusMult: 1.28,
    shardSpeedMult: 1.45,
    frostSheen: 0.72
  },
  room: {
    id: "room",
    label: "🌤️ 22°C 室温",
    stiffMult: 1.0,
    dampOffset: 0.0,
    crackRadiusMult: 1.0,
    shardSpeedMult: 1.0,
    frostSheen: 0.0
  },
  warm: {
    id: "warm",
    label: "🔥 36°C 软糯",
    stiffMult: 0.62,
    dampOffset: -0.025,
    crackRadiusMult: 0.72,
    shardSpeedMult: 0.72,
    frostSheen: 0.0
  }
};

export class SquishyEngine {
  constructor(canvas, audio) {
    this.canvas = canvas;
    this.audio = audio;

    this.state = {
      shape: "butter",
      material: "jelly",
      color: "#c8b6ff",
      filling: "pearls",
      oozeFlavor: "taro", // 爆浆流心口味（none 则不流心）
      density: "mid",
      shell: "whitechoc",
      drizzleFlavor: "dark",
      drizzleMode: "manual", // manual(自己淋) | auto(一键速成)
      toppingType: "strawberry",
      tray: "ceramic",    // ceramic | wood | silicone
      temp: "room",       // cold | room | warm
      feel: "slow",       // bouncy | slow | water（默认奶油慢回弹留坑感）
      mode: "play",       // play | make | presets
      makeStep: "shape",
      tool: "poke"        // poke | knead | palm | peel
    };

    this.clock = new THREE.Clock();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();

    this.isPointerDown = false;
    this.isSquishing = false;
    this.isPeeling = false;
    this.isDrizzling = false;
    this.activePointers = new Map(); // 追踪多指坐标，实现丝滑零冲突双指捏合缩放
    this.lastPinchDist = null;
    this.wasMultiTouch = false;
    this.holdPoint = null;
    this.holdNormal = null;
    this.holdCompress = 0; // 按住持续压扁外扩缩放量
    this.pressPulse = 0;   // 点击瞬间弹性压扁+微推镜脉冲
    this.baseFov = 36;
    this.targetZoomDist = null; // 平滑缩放目标距离
    this.lastHitPoint = null;
    this.activeStroke = null;
    this.autoDrizzleQueue = []; // 一键速成淋酱逐帧动画队列

    // 软体顶点物理
    this.squishyMesh = null;
    this.restPos = null;
    this.curPos = null;
    this.vel = null;
    this.vertCount = 0;

    // 整体果冻 Q 弹晃动 & 破壳镜头微震
    this.jiggleY = 0;
    this.jiggleVelY = 0;
    this.cameraShake = 0;
    this._shakeVec = new THREE.Vector3();

    // 托盘材质引用
    this.trayTopMesh = null;
    this.trayRimMesh = null;
    this.contactShadow = null;
    this.oozePuddle = null;

    // 子组件容器
    this.rootGroup = new THREE.Group();
    this.propsGroup = new THREE.Group(); // 真实附属部件（木冰棍棒/桃叶/果冻封边）
    this.fillingGroup = new THREE.Group();
    this.shellGroup = new THREE.Group();
    this.drizzleGroup = new THREE.Group();
    this.toppingGroup = new THREE.Group();
    this.shardGroup = new THREE.Group();
    this.crumbGroup = new THREE.Group(); // 二次碾碎的细蜡渣
    this.oozeGroup = new THREE.Group();  // 涌出的黏稠爆浆流心液滴

    this.fillings = [];
    this.shellChunks = [];
    this.activeShards = [];
    this.activeToppings = []; // 脱落滚落到托盘上的装饰物（饼干/草莓等）
    this.activeCrumbs = [];
    this.activeBlobs = [];    // 爆浆流心液滴与铺展浆池
    this.drizzleStrokes = [];
    this.toppings = [];

    this._initScene();
    this._initPedestal();
    this._bindEvents();
    this._animate();
  }

  _initScene() {
    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(
      36,
      window.innerWidth / window.innerHeight,
      0.1,
      80
    );
    this.camera.position.set(0, 2.65, 4.15);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xffffff, 0xeae0f8, 1.12);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffaf2, 1.42);
    keyLight.position.set(3.4, 6.4, 4.0);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 16;
    const d = 3.8;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.radius = 4;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xf6dcff, 0.85);
    rimLight.position.set(-4, 3.2, -3.5);
    this.scene.add(rimLight);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.enableZoom = true;
    this.controls.zoomSpeed = 1.15;
    this.controls.minDistance = 2.0;
    this.controls.maxDistance = 13.5;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.minPolarAngle = 0.18;
    this.controls.target.set(0, 0.38, 0);
    this.fitCameraToViewport(true);

    this.scene.add(this.rootGroup);
    this.rootGroup.add(this.propsGroup);
    this.rootGroup.add(this.fillingGroup);
    this.rootGroup.add(this.shellGroup);
    this.rootGroup.add(this.drizzleGroup);
    this.rootGroup.add(this.toppingGroup);
    this.scene.add(this.shardGroup);
    this.scene.add(this.crumbGroup);
    this.scene.add(this.oozeGroup);

    // 柔和底部接触阴影 + 托盘动态融合流心酱池
    this.contactShadow = createContactShadowDisc();
    this.scene.add(this.contactShadow);
    this.oozePuddle = new OozePuddleLayer(2.06);
    this.scene.add(this.oozePuddle.mesh);
  }

  /** 融合开源 tray-and-toys.js 的 3 种高精程序化质感托盘 */
  _initPedestal() {
    this.pedestalGroup = new THREE.Group();

    // 托盘面（圆柱顶部贴图完整映射）
    const topGeo = new THREE.CylinderGeometry(2.18, 2.24, 0.22, 64);
    const topMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.24,
      clearcoat: 0.85
    });
    this.trayTopMesh = new THREE.Mesh(topGeo, topMat);
    this.trayTopMesh.position.y = -0.12;
    this.trayTopMesh.receiveShadow = true;
    this.trayTopMesh.castShadow = true;
    this.pedestalGroup.add(this.trayTopMesh);

    // 优雅的浅盘边沿
    const rimGeo = new THREE.TorusGeometry(2.14, 0.065, 16, 64);
    rimGeo.rotateX(Math.PI / 2);
    const rimMat = new THREE.MeshPhysicalMaterial({
      color: 0xf7eef9,
      roughness: 0.25,
      clearcoat: 0.8
    });
    this.trayRimMesh = new THREE.Mesh(rimGeo, rimMat);
    this.trayRimMesh.position.y = -0.01;
    this.trayRimMesh.receiveShadow = true;
    this.pedestalGroup.add(this.trayRimMesh);

    // 底座
    const baseGeo = new THREE.CylinderGeometry(1.72, 1.84, 0.52, 64);
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0xf1ebf9,
      roughness: 0.52
    });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.y = -0.50;
    baseMesh.receiveShadow = true;
    this.pedestalGroup.add(baseMesh);

    this.scene.add(this.pedestalGroup);
    this.setTray(this.state.tray);
  }

  /** 切换托盘材质（陶瓷盘 / 胡桃木 / 粉紫硅胶垫） */
  setTray(kind) {
    if (!TRAY_PRESETS[kind]) return;
    this.state.tray = kind;
    const { map, bumpMap, preset } = getTrayTextures(kind);

    const mat = this.trayTopMesh.material;
    mat.map = map;
    mat.bumpMap = bumpMap;
    mat.bumpScale = kind === "silicone" ? 0.018 : 0.01;
    mat.color.setHex(preset.color);
    mat.roughness = preset.roughness;
    mat.metalness = preset.metalness;
    mat.clearcoat = preset.clearcoat;
    mat.clearcoatRoughness = preset.clearcoatRoughness;
    mat.needsUpdate = true;

    const rimColors = { ceramic: 0xf6edf9, wood: 0x7c4e2e, silicone: 0xe6d3ef };
    this.trayRimMesh.material.color.setHex(rimColors[kind] || 0xf6edf9);
    this.trayRimMesh.material.roughness = preset.roughness;
    this.trayRimMesh.material.clearcoat = preset.clearcoat;
    this.trayRimMesh.material.needsUpdate = true;
  }

  /** 切换冰箱冷藏温度（-4°C 冰脆 / 22°C 室温 / 36°C 软糯） */
  setTemp(tempId) {
    if (!TEMP_CONFIG[tempId]) return;
    this.state.temp = tempId;
    const cfg = TEMP_CONFIG[tempId];

    // 冷藏时给脆壳叠加淡淡冰霜光泽
    for (const chunk of this.shellChunks) {
      if (chunk.cracked) continue;
      const mat = chunk.mesh.material;
      if (mat && "sheen" in mat) {
        mat.sheen = cfg.frostSheen;
        mat.sheenColor = new THREE.Color(0xdff4ff);
        mat.sheenRoughness = 0.35;
        mat.needsUpdate = true;
      }
    }
  }

  /** 构建 11 种招牌捏捏几何体（含开源版经典酥皮菠萝包） */
  _createShapeGeometry(shape) {
    let geo;
    if (shape === "butter") {
      geo = new THREE.BoxGeometry(2.35, 0.92, 1.18, 38, 18, 22);
      const pos = geo.attributes.position;
      const hx = 1.175, hy = 0.46, hz = 0.59, r = 0.25;
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const cx = Math.max(-(hx - r), Math.min(hx - r, v.x));
        const cy = Math.max(-(hy - r), Math.min(hy - r, v.y));
        const cz = Math.max(-(hz - r), Math.min(hz - r, v.z));
        const dx = v.x - cx, dy = v.y - cy, dz = v.z - cz;
        const len = Math.hypot(dx, dy, dz);
        if (len > 0.0001) {
          v.set(cx + (dx / len) * r, cy + (dy / len) * r, cz + (dz / len) * r);
        }
        v.y += Math.cos((v.x / hx) * 1.1) * 0.035 + 0.46;
        pos.setXYZ(i, v.x, v.y, v.z);
      }
    } else if (shape === "peanut") {
      geo = new THREE.SphereGeometry(1, 56, 40);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const nx = x * 1.48;
        const pinch = 1.0 - 0.36 * Math.exp(-nx * nx * 2.2);
        const lobeAsym = 1.0 + 0.08 * Math.sin(nx * 1.6);
        const ripple = 1.0 + 0.025 * Math.sin(nx * 9.0) * Math.cos(y * 8.0);
        const ny = y * 0.68 * pinch * lobeAsym * ripple;
        const nz = z * 0.72 * pinch * lobeAsym * ripple;
        pos.setXYZ(i, nx, Math.max(-0.52, ny) + 0.55, nz);
      }
    } else if (shape === "crystal") {
      geo = new THREE.SphereGeometry(1.06, 56, 42);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const fy = y < -0.78 ? -0.78 - (y + 0.78) * 0.25 : y;
        pos.setXYZ(i, x, fy + 0.88, z);
      }
    } else if (shape === "donut") {
      geo = new THREE.TorusGeometry(0.84, 0.44, 34, 64);
      geo.rotateX(Math.PI / 2);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const fy = y < -0.34 ? -0.34 - (y + 0.34) * 0.22 : y * 1.08;
        pos.setXYZ(i, x, fy + 0.42, z);
      }
    } else if (shape === "icecream") {
      geo = new THREE.BoxGeometry(2.45, 0.78, 1.15, 38, 16, 22);
      const pos = geo.attributes.position;
      const hx = 1.225, hy = 0.39, hz = 0.575, r = 0.28;
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const taper = v.x > 0 ? 1.0 - 0.14 * Math.pow(v.x / hx, 2) : 1.0 - 0.04 * Math.pow(v.x / hx, 2);
        v.z *= taper;
        const cx = Math.max(-(hx - r), Math.min(hx - r, v.x));
        const cy = Math.max(-(hy - r), Math.min(hy - r, v.y));
        const cz = Math.max(-(hz * taper - r), Math.min(hz * taper - r, v.z));
        const dx = v.x - cx, dy = v.y - cy, dz = v.z - cz;
        const len = Math.hypot(dx, dy, dz);
        if (len > 0.0001) {
          v.set(cx + (dx / len) * r, cy + (dy / len) * r, cz + (dz / len) * r);
        }
        pos.setXYZ(i, v.x, v.y + 0.42, v.z);
      }
    } else if (shape === "peach") {
      geo = new THREE.SphereGeometry(0.88, 56, 44);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const angle = Math.atan2(z, x);
        const cleft = 1.0 - 0.14 * Math.exp(-Math.pow(angle - Math.PI / 2, 2) * 5.0);
        const tip = y > 0.18 ? 1.0 - 0.18 * Math.pow((y - 0.18) / 0.72, 1.8) : 1.0;
        const ny = y < -0.62 ? -0.62 - (y + 0.62) * 0.2 : y * 0.94 + (y > 0.42 ? (y - 0.42) * 0.32 : 0);
        pos.setXYZ(i, x * 1.12 * cleft * tip, ny + 0.72, z * 1.08 * cleft * tip);
      }
    } else if (shape === "sweetpotato") {
      geo = new THREE.SphereGeometry(1, 56, 40);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const nx = x * 1.58;
        const taper = Math.pow(Math.max(0.08, 1.0 - x * x * 0.72), 0.55);
        const curveZ = z * 0.74 * taper + Math.sin(x * 1.9) * 0.12;
        const organic = 1.0 + 0.04 * Math.sin(x * 7.5 + z * 4.0);
        const ny = y * 0.66 * taper * organic;
        pos.setXYZ(i, nx, Math.max(-0.46, ny) + 0.50, curveZ);
      }
    } else if (shape === "macaron") {
      geo = new THREE.SphereGeometry(1.12, 56, 42);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const ny = y * 0.64;
        const groove = 1.0 - 0.14 * Math.exp(-Math.pow(y * 5.2, 2));
        const frill = 1.0 + 0.04 * Math.sin(Math.atan2(z, x) * 24) * Math.exp(-Math.pow((Math.abs(y) - 0.22) * 8, 2));
        const flatY = ny < -0.52 ? -0.52 - (ny + 0.52) * 0.2 : ny;
        pos.setXYZ(i, x * 1.12 * groove * frill, flatY + 0.60, z * 1.12 * groove * frill);
      }
    } else if (shape === "paw") {
      geo = new THREE.SphereGeometry(1.18, 60, 46);
      const pos = geo.attributes.position;
      const toes = [
        [-0.64, -0.52, 0.34],
        [-0.22, -0.74, 0.36],
        [0.22, -0.74, 0.36],
        [0.64, -0.52, 0.34]
      ];
      for (let i = 0; i < pos.count; i++) {
        let x = pos.getX(i) * 1.08;
        let y = pos.getY(i) * 0.46;
        let z = pos.getZ(i) * 1.02;
        const palmDist = Math.hypot(x, z - 0.26);
        let bump = 0.24 * Math.exp(-palmDist * palmDist * 2.2);
        for (const [tx, tz, rad] of toes) {
          const td = Math.hypot(x - tx, z - tz);
          bump += 0.22 * Math.exp(-(td * td) / (rad * rad * 0.55));
        }
        y = y > 0 ? y + bump : Math.max(-0.34, y);
        pos.setXYZ(i, x, y + 0.36, z);
      }
    } else if (shape === "pineapple") {
      // 融合开源项目经典菱格鼓纹酥皮菠萝包
      geo = new THREE.SphereGeometry(1.0, 60, 46);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const [px, py, pz] = pineappleBunShape(x, y, z);
        pos.setXYZ(i, px * 1.05, py * 1.05 + 0.56, pz * 1.05);
      }
    } else {
      geo = new THREE.BoxGeometry(1.95, 0.84, 1.95, 34, 16, 34);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const rx = x / 0.975, rz = z / 0.975;
        const distSq = Math.min(1.0, rx * rx * 0.52 + rz * rz * 0.52);
        const pillow = Math.sqrt(Math.max(0.06, 1.0 - distSq * 0.82));
        const roundX = x * (1.0 - 0.08 * rz * rz);
        const roundZ = z * (1.0 - 0.08 * rx * rx);
        const ny = y * pillow * 1.15 + 0.43;
        pos.setXYZ(i, roundX, Math.max(0.02, ny), roundZ);
      }
    }
    geo.computeVertexNormals();
    return geo;
  }

  _createSquishyMaterial() {
    const matType = this.state.material;
    const shape = this.state.shape;
    const bumpKind =
      shape === "peanut" ? "peanut" :
      (shape === "donut" || shape === "pineapple" || shape === "sweetpotato" || shape === "macaron") ? "bread" :
      "soft";
    const bumpMap = getMicroBumpTex(bumpKind);
    const bumpScale = shape === "peanut" ? 0.028 : bumpKind === "bread" ? 0.014 : 0.006;

    if (matType === "marble") {
      const tex = makeCustomClayTex(this.state.color, "#fff5e6", true);
      return new THREE.MeshPhysicalMaterial({
        map: tex,
        bumpMap,
        bumpScale,
        roughness: 0.28,
        metalness: 0.0,
        clearcoat: 0.46,
        clearcoatRoughness: 0.22,
        sheen: 0.42,
        sheenColor: new THREE.Color(0xfffaf4)
      });
    }
    // 其他材质启用写实分区渐变顶点色（白桃腮红/猫爪肉垫/马卡龙夹心/红薯烤皮/菠萝酥纹等）
    if (matType === "jelly") {
      return new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        vertexColors: true,
        bumpMap,
        bumpScale: bumpScale * 0.5,
        roughness: 0.10,
        metalness: 0.0,
        transmission: shape === "paw" ? 0.26 : 0.48,
        thickness: 1.4,
        ior: 1.38,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        transparent: true,
        opacity: 0.94
      });
    }
    if (matType === "crystal") {
      return new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: 0.06,
        metalness: 0.04,
        transmission: 0.74,
        thickness: 1.8,
        ior: 1.48,
        iridescence: 0.9,
        iridescenceIOR: 1.36,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        transparent: true,
        opacity: 0.94
      });
    }
    if (matType === "frost") {
      return new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        vertexColors: true,
        bumpMap,
        bumpScale,
        roughness: 0.50,
        metalness: 0.0,
        transmission: 0.22,
        thickness: 1.1,
        sheen: 0.58,
        sheenRoughness: 0.55,
        sheenColor: new THREE.Color(0xffffff),
        transparent: true,
        opacity: 0.97
      });
    }
    return new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      bumpMap,
      bumpScale,
      roughness: shape === "peach" ? 0.44 : 0.32,
      metalness: 0.0,
      clearcoat: shape === "peach" ? 0.18 : 0.34,
      clearcoatRoughness: 0.28,
      sheen: shape === "peach" ? 0.62 : 0.38,
      sheenColor: new THREE.Color(0xfff9f0)
    });
  }

  rebuildSquishy({ keepDecor = false } = {}) {
    if (this.squishyMesh) {
      this.rootGroup.remove(this.squishyMesh);
      this.squishyMesh.geometry.dispose();
      this.squishyMesh.material.dispose();
    }

    const geo = this._createShapeGeometry(this.state.shape);
    applyRealisticVertexColors(geo, this.state.shape, this.state.color);
    const mat = this._createSquishyMaterial();
    this.squishyMesh = new THREE.Mesh(geo, mat);
    this.squishyMesh.castShadow = true;
    this.squishyMesh.receiveShadow = true;
    this.rootGroup.add(this.squishyMesh);

    // 同步对应造型的写实 3D 附属件（木纹冰棍棒 / 白桃绿叶桃蒂 / 果冻袋塑封边）
    this._clearGroup(this.propsGroup);
    const props = buildShapeProps(this.state.shape);
    this.propsGroup.add(props);

    // 根据造型尺寸动态调整底部柔和接触阴影大小
    geo.computeBoundingBox();
    const sz = geo.boundingBox.getSize(new THREE.Vector3());
    if (this.contactShadow) {
      this.contactShadow.scale.set(Math.max(0.75, sz.x / 2.3), Math.max(0.75, sz.z / 1.8), 1);
    }

    const posAttr = geo.attributes.position;
    this.vertCount = posAttr.count;
    this.restPos = new Float32Array(posAttr.array);
    this.curPos = new Float32Array(posAttr.array);
    this.vel = new Float32Array(posAttr.array.length);

    if (!keepDecor) {
      this.clearDrizzle();
      this.clearToppings();
    }

    this.rebuildFillings();
    this.rebuildShell();
    this.clearOoze();
  }

  updateMaterialOnly() {
    if (!this.squishyMesh) return;
    applyRealisticVertexColors(this.squishyMesh.geometry, this.state.shape, this.state.color);
    if (this.squishyMesh.geometry.attributes.color) {
      this.squishyMesh.geometry.attributes.color.needsUpdate = true;
    }
    if (this.squishyMesh.material.map) {
      this.squishyMesh.material.map.dispose();
    }
    this.squishyMesh.material.dispose();
    this.squishyMesh.material = this._createSquishyMaterial();
  }

  clearOoze() {
    this._clearGroup(this.oozeGroup);
    this.activeBlobs = [];
    this.oozePuddle?.clear();
  }

  /**
   * 爆浆流心涌出系统：按压时从压坑喷涌黏稠光泽流心，顺着表面滑落并在托盘上摊开成诱人浆池
   */
  _spawnOozeBurst(worldPoint, worldNormal, count = 4) {
    const cfg = OOZE_FLAVORS[this.state.oozeFlavor];
    if (!cfg) return;

    // 限制场景最大流心数量保持 60fps 流畅
    while (this.activeBlobs.length > 95) {
      const old = this.activeBlobs.shift();
      this.oozeGroup.remove(old.mesh);
    }

    if (!this._oozeGeo) {
      this._oozeGeo = new THREE.SphereGeometry(0.088, 16, 14);
    }
    const mat = new THREE.MeshPhysicalMaterial({
      color: cfg.color,
      emissive: cfg.emissive,
      emissiveIntensity: 0.22,
      roughness: 0.08,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transmission: this.state.oozeFlavor === "peach" || this.state.oozeFlavor === "berry" ? 0.35 : 0.12,
      thickness: 0.8,
      transparent: true,
      opacity: 0.94
    });

    const n = worldNormal.clone().normalize();
    const warmFlow = this.state.temp === "warm" ? 1.32 : this.state.temp === "cold" ? 0.72 : 1.0;

    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this._oozeGeo, mat);
      const baseScale = 0.72 + Math.random() * 0.68;
      mesh.scale.set(baseScale, baseScale * 0.85, baseScale);
      mesh.position.copy(worldPoint).add(new THREE.Vector3(
        (Math.random() - 0.5) * 0.16,
        0.02 + Math.random() * 0.06,
        (Math.random() - 0.5) * 0.16
      ));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.oozeGroup.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const radialSpd = (0.45 + Math.random() * 1.15) * warmFlow;
      const vel = new THREE.Vector3(
        Math.cos(angle) * radialSpd + n.x * 0.4,
        (0.55 + Math.random() * 0.95) * warmFlow,
        Math.sin(angle) * radialSpd + n.z * 0.4
      );

      this.activeBlobs.push({
        mesh,
        vel,
        baseScale,
        colorHex: cfg.color,
        landed: false
      });
    }

    const pan = Math.max(-0.8, Math.min(0.8, worldPoint.x * 0.45));
    this.audio.playOoze(pan, this.state.temp);
  }

  rebuildFillings() {
    this._clearGroup(this.fillingGroup);
    this.fillings = [];
    if (this.state.filling === "none" || !this.squishyMesh) return;

    const countMap = { low: 18, mid: 34, high: 56 };
    const count = countMap[this.state.density] || 34;

    const bbox = new THREE.Box3().setFromObject(this.squishyMesh);
    const center = bbox.getCenter(new THREE.Vector3());
    const size = bbox.getSize(new THREE.Vector3());

    let geo, mats;
    if (this.state.filling === "pearls") {
      geo = new THREE.SphereGeometry(0.082, 14, 14);
      mats = [
        new THREE.MeshStandardMaterial({ color: 0x3b2420, roughness: 0.2 }),
        new THREE.MeshStandardMaterial({ color: 0x623d34, roughness: 0.24 }),
        new THREE.MeshStandardMaterial({ color: 0xf4a8c4, roughness: 0.18 })
      ];
    } else if (this.state.filling === "glitter") {
      geo = new THREE.CylinderGeometry(0.055, 0.055, 0.012, 6);
      mats = [
        new THREE.MeshStandardMaterial({ color: 0xffd166, metalness: 0.9, roughness: 0.14 }),
        new THREE.MeshStandardMaterial({ color: 0xf472b6, metalness: 0.85, roughness: 0.14 }),
        new THREE.MeshStandardMaterial({ color: 0x93c5fd, metalness: 0.85, roughness: 0.14 }),
        new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.92, roughness: 0.1 })
      ];
    } else if (this.state.filling === "bubbles") {
      geo = new THREE.SphereGeometry(0.065, 12, 12);
      mats = [
        new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          roughness: 0.05,
          transmission: 0.86,
          transparent: true,
          opacity: 0.55
        })
      ];
    } else {
      geo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
      mats = [
        new THREE.MeshStandardMaterial({ color: 0xff6b81, roughness: 0.28 }),
        new THREE.MeshStandardMaterial({ color: 0xffbe76, roughness: 0.28 }),
        new THREE.MeshStandardMaterial({ color: 0x7bed9f, roughness: 0.28 }),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.28 })
      ];
    }

    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mats[i % mats.length]);
      const px = center.x + (Math.random() - 0.5) * size.x * 0.62;
      const py = center.y + (Math.random() - 0.5) * size.y * 0.54;
      const pz = center.z + (Math.random() - 0.5) * size.z * 0.62;
      m.position.set(px, py, pz);
      m.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      m.scale.setScalar(0.72 + Math.random() * 0.52);
      this.fillingGroup.add(m);

      const nearestVert = this._findNearestVertex(m.position);
      this.fillings.push({
        mesh: m,
        basePos: m.position.clone(),
        vertIdx: nearestVert,
        phase: Math.random() * Math.PI * 2
      });
    }
  }

  /** 一键复原脆壳 + 所有脱落的饼干/装饰 + 断裂的淋酱 + 涌出的爆浆流心 */
  restoreAll() {
    this.rebuildShell();
    this.clearOoze();

    // 复原所有脱落的 Toppings 装饰回捏捏表面
    this.activeToppings = [];
    for (const t of this.toppings) {
      if (t.detached) {
        t.detached = false;
        t.stress = 0;
        this.shardGroup.remove(t.mesh);
        this.toppingGroup.add(t.mesh);
      }
      const ix = t.vertIdx * 3;
      t.mesh.position.set(
        this.curPos[ix] + t.offset.x,
        this.curPos[ix + 1] + t.offset.y,
        this.curPos[ix + 2] + t.offset.z
      );
      t.mesh.quaternion.copy(t.restQuat);
    }

    // 复原所有断裂的淋酱条
    for (const s of this.drizzleStrokes) {
      for (const a of s.anchors) {
        a.broken = false;
        const vi = a.vertIdx * 3;
        a.pos.set(
          this.curPos[vi] + a.offset.x,
          this.curPos[vi + 1] + a.offset.y,
          this.curPos[vi + 2] + a.offset.z
        );
      }
      this._rebuildStrokeMesh(s);
    }
  }

  /** 一体贴合式光泽釉面脆壳（Voronoi 曲面分块，支持剥壳与二次碾碎） */
  rebuildShell() {
    this._clearGroup(this.shellGroup);
    for (const s of this.activeShards) {
      this.shardGroup.remove(s.mesh);
    }
    this._clearGroup(this.crumbGroup);
    this.shellChunks = [];
    this.activeShards = [];
    this.activeCrumbs = [];

    if (this.state.shell === "none" || !this.squishyMesh) return;

    const cfg = SHELL_COLORS[this.state.shell] || SHELL_COLORS.whitechoc;
    const tempCfg = TEMP_CONFIG[this.state.temp] || TEMP_CONFIG.room;
    const mat = new THREE.MeshPhysicalMaterial({
      color: cfg.color,
      bumpMap: getMicroBumpTex("wax"),
      bumpScale: 0.008,
      roughness: cfg.roughness,
      metalness: cfg.metalness,
      transmission: cfg.transmission,
      clearcoat: 0.95,
      clearcoatRoughness: 0.1,
      sheen: tempCfg.frostSheen,
      sheenColor: new THREE.Color(0xdff4ff),
      transparent: cfg.opacity < 0.99,
      opacity: cfg.opacity,
      side: THREE.DoubleSide
    });

    const baseGeo = this.squishyMesh.geometry;
    const pos = baseGeo.attributes.position;
    const norm = baseGeo.attributes.normal;
    const index = baseGeo.index;

    const bbox = new THREE.Box3().setFromBufferAttribute(pos);
    // 梦龙脆皮冰棍、烤红薯、花生等脆皮包裹得更饱满自然（更接近整层蘸巧克力的实感）
    const wrapRatio = (this.state.shape === "icecream" || this.state.shape === "peanut" || this.state.shape === "sweetpotato") ? 0.24 : 0.42;
    const minY = bbox.min.y + (bbox.max.y - bbox.min.y) * wrapRatio;
    const minNy = wrapRatio < 0.3 ? -0.15 : 0.14;

    const upperTris = [];
    const triCount = index ? index.count / 3 : pos.count / 3;
    for (let t = 0; t < triCount; t++) {
      const a = index ? index.getX(t * 3) : t * 3;
      const b = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const c = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      const cy = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3;
      const ny = (norm.getY(a) + norm.getY(b) + norm.getY(c)) / 3;
      if (cy > minY && ny > minNy) {
        const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
        const cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
        upperTris.push({ a, b, c, cx, cy, cz });
      }
    }

    if (upperTris.length === 0) return;

    // 升级为 84 块精细自然曲面脆壳（彻底告别粗锯齿大片感！）
    const numSites = Math.min(84, upperTris.length);
    const sites = [];
    const step = Math.max(1, Math.floor(upperTris.length / numSites));
    for (let i = 0; i < upperTris.length && sites.length < numSites; i += step) {
      const pick = upperTris[Math.min(upperTris.length - 1, i + Math.floor(Math.random() * Math.min(step, 5)))];
      sites.push({ x: pick.cx, y: pick.cy, z: pick.cz, tris: [] });
    }

    for (const tri of upperTris) {
      let best = 0;
      let bestD = Infinity;
      for (let s = 0; s < sites.length; s++) {
        const dx = tri.cx - sites[s].x;
        const dy = tri.cy - sites[s].y;
        const dz = tri.cz - sites[s].z;
        const d = dx * dx + dy * dy + dz * dz;
        if (d < bestD) { bestD = d; best = s; }
      }
      sites[best].tris.push(tri);
    }

    const offsetDist = 0.014;
    for (const s of sites) {
      if (s.tris.length === 0) continue;
      const vertCount = s.tris.length * 3;
      const positions = new Float32Array(vertCount * 3);
      const srcVertIndices = new Int32Array(vertCount);
      const srcNormals = new Float32Array(vertCount * 3);

      let sumX = 0, sumY = 0, sumZ = 0;
      let ptr = 0;
      for (const tri of s.tris) {
        for (const vIdx of [tri.a, tri.b, tri.c]) {
          const nx = norm.getX(vIdx), ny = norm.getY(vIdx), nz = norm.getZ(vIdx);
          const vx = pos.getX(vIdx) + nx * offsetDist;
          const vy = pos.getY(vIdx) + ny * offsetDist;
          const vz = pos.getZ(vIdx) + nz * offsetDist;
          positions[ptr * 3] = vx;
          positions[ptr * 3 + 1] = vy;
          positions[ptr * 3 + 2] = vz;
          srcNormals[ptr * 3] = nx;
          srcNormals[ptr * 3 + 1] = ny;
          srcNormals[ptr * 3 + 2] = nz;
          srcVertIndices[ptr] = vIdx;
          sumX += vx; sumY += vy; sumZ += vz;
          ptr++;
        }
      }

      const chunkGeo = new THREE.BufferGeometry();
      chunkGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      // 复用母体平滑法线（彻底消除非索引三角面的平面锯齿感，让巧克力脆壳丝滑如镜！）
      chunkGeo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(srcNormals), 3));

      const mesh = new THREE.Mesh(chunkGeo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.shellGroup.add(mesh);

      this.shellChunks.push({
        mesh,
        geo: chunkGeo,
        srcVertIndices,
        srcNormals,
        center: new THREE.Vector3(sumX / vertCount, sumY / vertCount, sumZ / vertCount),
        cracked: false
      });
    }
  }

  _crackShellNear(worldPoint, radius, isPeel = false) {
    let crackedAny = false;
    const tempCfg = TEMP_CONFIG[this.state.temp] || TEMP_CONFIG.room;
    const effRadius = radius * (isPeel ? 1.15 : 0.82) * tempCfg.crackRadiusMult;
    const localPt = this.rootGroup.worldToLocal(worldPoint.clone());

    for (const chunk of this.shellChunks) {
      if (chunk.cracked) continue;
      if (chunk.center.distanceTo(localPt) < effRadius) {
        chunk.cracked = true;
        crackedAny = true;

        const posAttr = chunk.geo.attributes.position;
        const c = chunk.center;
        for (let i = 0; i < posAttr.count; i++) {
          posAttr.setXYZ(
            i,
            posAttr.getX(i) - c.x,
            posAttr.getY(i) - c.y,
            posAttr.getZ(i) - c.z
          );
        }
        posAttr.needsUpdate = true;
        chunk.geo.computeBoundingSphere();

        const worldCenter = this.rootGroup.localToWorld(c.clone());
        this.shellGroup.remove(chunk.mesh);
        chunk.mesh.position.copy(worldCenter);
        chunk.mesh.quaternion.copy(this.rootGroup.quaternion);
        this.shardGroup.add(chunk.mesh);

        const pushDir = worldCenter.clone().sub(worldPoint);
        if (pushDir.lengthSq() < 0.001) pushDir.set(Math.random() - 0.5, 1, Math.random() - 0.5);
        pushDir.normalize();

        const spd = tempCfg.shardSpeedMult * (isPeel ? 1.2 : 1.0);
        const velocity = new THREE.Vector3(
          pushDir.x * (1.2 + Math.random() * 1.4) * spd,
          (isPeel ? 2.1 : 1.45) * spd + Math.random() * 1.3,
          pushDir.z * (1.2 + Math.random() * 1.4) * spd
        );
        const rotVel = new THREE.Vector3(
          (Math.random() - 0.5) * 11,
          (Math.random() - 0.5) * 11,
          (Math.random() - 0.5) * 11
        );
        this.activeShards.push({
          mesh: chunk.mesh,
          vel: velocity,
          rotVel,
          bounces: 0,
          crushed: false
        });
      }
    }

    if (crackedAny) {
      // 破壳瞬间触发细微镜头微震 + 飞溅细蜡渣
      this.cameraShake = Math.min(0.05, this.cameraShake + (isPeel ? 0.014 : 0.026));
      const crumbMat = this.shellChunks[0]?.mesh?.material;
      if (crumbMat) {
        const cGeo = new THREE.DodecahedronGeometry(0.032, 0);
        for (let k = 0; k < 4; k++) {
          const m = new THREE.Mesh(cGeo, crumbMat);
          m.position.copy(worldPoint).add(new THREE.Vector3((Math.random() - 0.5) * 0.18, 0.05, (Math.random() - 0.5) * 0.18));
          m.scale.set(0.6 + Math.random() * 0.8, 0.35 + Math.random() * 0.4, 0.6 + Math.random() * 0.8);
          this.crumbGroup.add(m);
          this.activeCrumbs.push({
            mesh: m,
            vel: new THREE.Vector3((Math.random() - 0.5) * 2.2, 1.3 + Math.random() * 1.4, (Math.random() - 0.5) * 2.2),
            rotVel: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14),
            bounces: 0
          });
        }
      }
      const pan = Math.max(-0.8, Math.min(0.8, worldPoint.x * 0.5));
      if (isPeel) {
        this.audio.playPeel(pan, this.state.temp);
      } else {
        this.audio.playCrack(0.92, pan, this.state.temp);
      }
    }
    return crackedAny;
  }

  /** 融合开源核心爽点：点击或划过掉落在托盘上的脆壳/酱条二次咔嚓碾碎，点到掉落饼干/草莓也会弹跳翻滚 */
  _tryCrushShardAt(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const aliveMeshes = this.activeShards.filter(s => !s.crushed).map(s => s.mesh);
    if (aliveMeshes.length > 0) {
      const hits = this.raycaster.intersectObjects(aliveMeshes, false);
      if (hits.length > 0) {
        const hitMesh = hits[0].object;
        const shard = this.activeShards.find(s => s.mesh === hitMesh && !s.crushed);
        if (shard) {
          shard.crushed = true;
          const pos = shard.mesh.position.clone();
          const mat = shard.mesh.material;
          this.shardGroup.remove(shard.mesh);

          const crumbCount = 6;
          const crumbGeo = new THREE.DodecahedronGeometry(0.055, 0);
          for (let i = 0; i < crumbCount; i++) {
            const m = new THREE.Mesh(crumbGeo, mat);
            m.position.copy(pos).add(new THREE.Vector3(
              (Math.random() - 0.5) * 0.09,
              0.04 + Math.random() * 0.05,
              (Math.random() - 0.5) * 0.09
            ));
            m.scale.set(
              0.65 + Math.random() * 0.8,
              0.35 + Math.random() * 0.4,
              0.65 + Math.random() * 0.8
            );
            m.castShadow = true;
            this.crumbGroup.add(m);

            const ang = (i / crumbCount) * Math.PI * 2 + Math.random() * 0.6;
            const spd = 0.7 + Math.random() * 1.1;
            this.activeCrumbs.push({
              mesh: m,
              vel: new THREE.Vector3(Math.cos(ang) * spd, 0.9 + Math.random() * 1.2, Math.sin(ang) * spd),
              rotVel: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14),
              bounces: 0
            });
          }

          const pan = Math.max(-0.8, Math.min(0.8, pos.x * 0.45));
          this.audio.playShatter(pan, this.state.temp);
          return true;
        }
      }
    }

    // 点到盘子上掉落的饼干/草莓等装饰物，让它轻快弹跳翻滚
    if (this.activeToppings.length > 0) {
      const topRoots = this.activeToppings.map(t => t.mesh);
      const tHits = this.raycaster.intersectObjects(topRoots, true);
      if (tHits.length > 0) {
        let obj = tHits[0].object;
        while (obj.parent && obj.parent !== this.shardGroup) obj = obj.parent;
        const item = this.activeToppings.find(t => t.mesh === obj);
        if (item) {
          item.bounces = 0;
          item.vel.set((Math.random() - 0.5) * 1.6, 1.45 + Math.random() * 0.6, (Math.random() - 0.5) * 1.6);
          item.rotVel.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12);
          this.audio.playPop(Math.max(-0.8, Math.min(0.8, item.mesh.position.x * 0.45)));
          return true;
        }
      }
    }

    return false;
  }

  /** 平滑连续 3D TubeGeometry 淋酱（支持按压断裂成脆酱条弹飞落盘） */
  beginDrizzleStroke(worldPoint, worldNormal) {
    const colorHex = DRIZZLE_COLORS[this.state.drizzleFlavor] || DRIZZLE_COLORS.dark;
    const mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(colorHex),
      roughness: 0.12,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06
    });
    const stroke = { anchors: [], mat, meshes: [] };
    this.drizzleStrokes.push(stroke);
    this.activeStroke = stroke;
    this.extendDrizzleStroke(worldPoint, worldNormal);
  }

  extendDrizzleStroke(worldPoint, worldNormal) {
    if (!this.activeStroke || !this.squishyMesh) return;
    const localPt = this.rootGroup.worldToLocal(worldPoint.clone());
    const localNorm = worldNormal.clone().normalize();
    localPt.addScaledVector(localNorm, 0.032);

    const anchors = this.activeStroke.anchors;
    if (anchors.length > 0) {
      const dist = localPt.distanceTo(anchors[anchors.length - 1].pos);
      if (dist < 0.065) return;
      // 跨过甜甜圈中空或跳距过大时自动断开另起一段，避免空中架桥
      if (dist > 0.36) {
        this.beginDrizzleStroke(worldPoint, worldNormal);
        return;
      }
    }

    const vIdx = this._findNearestVertex(localPt);
    const offset = new THREE.Vector3(
      localPt.x - this.curPos[vIdx * 3],
      localPt.y - this.curPos[vIdx * 3 + 1],
      localPt.z - this.curPos[vIdx * 3 + 2]
    );
    anchors.push({ vertIdx: vIdx, offset, pos: localPt.clone(), broken: false });

    this._rebuildStrokeMesh(this.activeStroke);
    this.audio.playDrizzle(Math.max(-0.7, Math.min(0.7, worldPoint.x * 0.5)));
  }

  _disposeStrokeMeshes(stroke) {
    for (const m of stroke.meshes) {
      this.drizzleGroup.remove(m);
      m.geometry.dispose();
    }
    stroke.meshes = [];
  }

  _rebuildStrokeMesh(stroke) {
    this._disposeStrokeMeshes(stroke);
    // 把未断裂的连续段分别生成平滑 TubeGeometry
    let seg = [];
    const flush = () => {
      if (seg.length >= 2) {
        const curve = new THREE.CatmullRomCurve3(seg, false, "centripetal", 0.5);
        const tubularSegments = Math.min(120, Math.max(8, seg.length * 4));
        const geo = new THREE.TubeGeometry(curve, tubularSegments, 0.036, 10, false);
        const mesh = new THREE.Mesh(geo, stroke.mat);
        mesh.castShadow = true;
        this.drizzleGroup.add(mesh);
        stroke.meshes.push(mesh);
      }
      seg = [];
    };

    for (const a of stroke.anchors) {
      if (a.broken) {
        flush();
      } else {
        seg.push(a.pos);
      }
    }
    flush();
  }

  /** 按压/剥壳时让附近的立体淋酱断裂成脆酱条弹飞落盘（可二次碾碎！） */
  _breakDrizzleNear(worldPoint, radius, isPeel = false) {
    if (this.drizzleStrokes.length === 0) return false;
    const localPt = this.rootGroup.worldToLocal(worldPoint.clone());
    const tempCfg = TEMP_CONFIG[this.state.temp] || TEMP_CONFIG.room;
    const effRadius = radius * (isPeel ? 1.05 : 0.72) * tempCfg.crackRadiusMult;
    let brokeAny = false;

    for (const stroke of this.drizzleStrokes) {
      let strokeChanged = false;
      let snappedPts = [];

      const spawnDrizzleShard = (pts) => {
        if (pts.length < 2) return;
        const center = new THREE.Vector3();
        pts.forEach(p => center.add(p));
        center.divideScalar(pts.length);

        const relPts = pts.map(p => p.clone().sub(center));
        const curve = new THREE.CatmullRomCurve3(relPts, false, "centripetal", 0.5);
        const geo = new THREE.TubeGeometry(curve, Math.max(8, relPts.length * 4), 0.036, 8, false);
        const shardMesh = new THREE.Mesh(geo, stroke.mat);
        shardMesh.castShadow = true;

        const worldCenter = this.rootGroup.localToWorld(center.clone());
        shardMesh.position.copy(worldCenter);
        shardMesh.quaternion.copy(this.rootGroup.quaternion);
        this.shardGroup.add(shardMesh);

        const pushDir = worldCenter.clone().sub(worldPoint);
        if (pushDir.lengthSq() < 0.001) pushDir.set(Math.random() - 0.5, 1, Math.random() - 0.5);
        pushDir.normalize();

        const spd = tempCfg.shardSpeedMult * (isPeel ? 1.15 : 1.0);
        this.activeShards.push({
          mesh: shardMesh,
          vel: new THREE.Vector3(
            pushDir.x * (1.1 + Math.random() * 1.2) * spd,
            (1.4 + Math.random() * 1.4) * spd,
            pushDir.z * (1.1 + Math.random() * 1.2) * spd
          ),
          rotVel: new THREE.Vector3(
            (Math.random() - 0.5) * 11,
            (Math.random() - 0.5) * 11,
            (Math.random() - 0.5) * 11
          ),
          bounces: 0,
          crushed: false
        });
      };

      for (let i = 0; i < stroke.anchors.length; i++) {
        const a = stroke.anchors[i];
        if (!a.broken && a.pos.distanceTo(localPt) < effRadius) {
          a.broken = true;
          strokeChanged = true;
          brokeAny = true;
          snappedPts.push(a.pos.clone());
        } else if (snappedPts.length > 0) {
          // 单个点也补上相邻点构成可掉落小段
          if (snappedPts.length === 1) snappedPts.push(a.pos.clone());
          spawnDrizzleShard(snappedPts);
          snappedPts = [];
        }
      }
      if (snappedPts.length >= 2) {
        spawnDrizzleShard(snappedPts);
      }

      if (strokeChanged) {
        this._rebuildStrokeMesh(stroke);
      }
    }

    if (brokeAny) {
      const pan = Math.max(-0.8, Math.min(0.8, worldPoint.x * 0.5));
      this.audio.playCrack(0.8, pan, this.state.temp);
    }
    return brokeAny;
  }

  /** 按压/剥壳时让附近的 Toppings（饼干/草莓/蓝莓/奶油花/蝴蝶结等）松动脱落滚落托盘 */
  _detachToppingsNear(worldPoint, radius, isPeel = false) {
    if (this.toppings.length === 0) return false;
    const localPt = this.rootGroup.worldToLocal(worldPoint.clone());
    const tempCfg = TEMP_CONFIG[this.state.temp] || TEMP_CONFIG.room;
    const effRadius = radius * (isPeel ? 1.15 : 0.86);
    let detachedAny = false;

    for (const t of this.toppings) {
      if (t.detached) continue;
      const dist = t.mesh.position.distanceTo(localPt);
      if (dist < effRadius) {
        t.stress = (t.stress || 0) + (isPeel || this.state.tool === "palm" ? 1.0 : 0.65);
        if (t.stress >= 0.55) {
          t.detached = true;
          detachedAny = true;

          const worldPos = t.mesh.getWorldPosition(new THREE.Vector3());
          const worldQuat = t.mesh.getWorldQuaternion(new THREE.Quaternion());
          this.toppingGroup.remove(t.mesh);
          t.mesh.position.copy(worldPos);
          t.mesh.quaternion.copy(worldQuat);
          this.shardGroup.add(t.mesh);

          const pushDir = worldPos.clone().sub(worldPoint);
          if (pushDir.lengthSq() < 0.001) pushDir.set(Math.random() - 0.5, 1, Math.random() - 0.5);
          pushDir.normalize();

          const spd = tempCfg.shardSpeedMult;
          this.activeToppings.push({
            mesh: t.mesh,
            vel: new THREE.Vector3(
              pushDir.x * (1.25 + Math.random() * 1.1) * spd,
              (1.6 + Math.random() * 1.3) * spd,
              pushDir.z * (1.25 + Math.random() * 1.1) * spd
            ),
            rotVel: new THREE.Vector3(
              (Math.random() - 0.5) * 10,
              (Math.random() - 0.5) * 10,
              (Math.random() - 0.5) * 10
            ),
            bounces: 0,
            crushed: false
          });
        }
      }
    }

    if (detachedAny) {
      const pan = Math.max(-0.8, Math.min(0.8, worldPoint.x * 0.5));
      this.audio.playPop(pan);
    }
    return detachedAny;
  }

  addSignatureDrizzle(flavor = "dark") {
    this.runAutoDrizzle("zigzag", flavor, { animated: false, replace: false });
  }

  /**
   * 一键速成淋酱（支持 3 种精致花样：zigzag 波浪 / spiral 漩涡 / lattice 交叉格）
   * animated=true 时流畅逐帧挤出，适配所有 11 款造型（含甜甜圈中空避让）
   */
  runAutoDrizzle(pattern = "zigzag", flavor = this.state.drizzleFlavor, { animated = true, replace = false } = {}) {
    if (!this.squishyMesh) return;
    if (replace) this.clearDrizzle();

    const bbox = new THREE.Box3().setFromObject(this.squishyMesh);
    const size = bbox.getSize(new THREE.Vector3());
    const rx = Math.max(0.45, size.x * 0.39);
    const rz = Math.max(0.32, size.z * 0.36);

    const paths = [];
    if (pattern === "spiral") {
      const pts = [];
      const steps = 64;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const angle = t * Math.PI * 5.2;
        const r = 0.14 + t * 0.86;
        pts.push([Math.cos(angle) * rx * r, Math.sin(angle) * rz * r]);
      }
      paths.push(pts);
    } else if (pattern === "lattice") {
      // 双向精致交叉格
      const p1 = [];
      const p2 = [];
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        p1.push([-rx + t * rx * 2, Math.sin(t * Math.PI * 5) * rz * 0.9]);
        p2.push([Math.sin(t * Math.PI * 5) * rx * 0.85, -rz + t * rz * 2]);
      }
      paths.push(p1, p2);
    } else {
      // zigzag 经典 Z 字波浪
      const pts = [];
      const steps = 44;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        pts.push([-rx + t * rx * 2, Math.sin(t * Math.PI * 5.5) * rz * 0.92]);
      }
      paths.push(pts);
    }

    const downDir = new THREE.Vector3(0, -1, 0);
    const hitSegments = [];

    for (const path of paths) {
      let currentSeg = [];
      for (const [x, z] of path) {
        this.raycaster.set(new THREE.Vector3(x, 3.5, z), downDir);
        const hits = this.raycaster.intersectObject(this.squishyMesh, false);
        if (hits.length > 0 && hits[0].face.normal.y > 0.15) {
          currentSeg.push({ point: hits[0].point.clone(), normal: hits[0].face.normal.clone() });
        } else if (currentSeg.length >= 2) {
          hitSegments.push(currentSeg);
          currentSeg = [];
        } else {
          currentSeg = [];
        }
      }
      if (currentSeg.length >= 2) hitSegments.push(currentSeg);
    }

    if (!animated) {
      const prevFlavor = this.state.drizzleFlavor;
      this.state.drizzleFlavor = flavor;
      for (const seg of hitSegments) {
        this.activeStroke = null;
        seg.forEach((h, idx) => {
          if (idx === 0) this.beginDrizzleStroke(h.point, h.normal);
          else this.extendDrizzleStroke(h.point, h.normal);
        });
      }
      this.activeStroke = null;
      this.state.drizzleFlavor = prevFlavor;
      return;
    }

    // 动画队列逐帧挤出
    for (const seg of hitSegments) {
      this.autoDrizzleQueue.push({ flavor, points: seg, cursor: 0, stroke: null });
    }
  }

  undoDrizzle() {
    this.autoDrizzleQueue = [];
    const last = this.drizzleStrokes.pop();
    if (last) {
      this._disposeStrokeMeshes(last);
      last.mat.dispose();
    }
  }

  clearDrizzle() {
    this.autoDrizzleQueue = [];
    for (const s of this.drizzleStrokes) {
      this._disposeStrokeMeshes(s);
      s.mat.dispose();
    }
    this.drizzleStrokes = [];
    this.activeStroke = null;
  }

  /** 精致 3D Toppings */
  _buildToppingMesh(type) {
    const g = new THREE.Group();

    if (type === "strawberry") {
      const berryGeo = new THREE.SphereGeometry(0.115, 20, 16);
      const bp = berryGeo.attributes.position;
      for (let i = 0; i < bp.count; i++) {
        const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i);
        const taper = y > 0 ? 1 - y * 2.8 : 1 + y * 0.55;
        bp.setXYZ(i, x * Math.max(0.32, taper), y * 1.24, z * Math.max(0.32, taper));
      }
      berryGeo.computeVertexNormals();
      const berry = new THREE.Mesh(
        berryGeo,
        new THREE.MeshPhysicalMaterial({ color: 0xe63946, roughness: 0.2, clearcoat: 0.78 })
      );
      berry.position.y = 0.09;
      berry.castShadow = true;
      g.add(berry);

      const seedGeo = new THREE.SphereGeometry(0.0085, 6, 6);
      const seedMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.4 });
      for (let k = 0; k < 14; k++) {
        const ang = k * 2.39996;
        const h = -0.02 + (k / 14) * 0.14;
        const rad = 0.105 * (1 - Math.max(0, h) * 2.2);
        const seed = new THREE.Mesh(seedGeo, seedMat);
        seed.position.set(Math.cos(ang) * rad, 0.08 + h, Math.sin(ang) * rad);
        g.add(seed);
      }

      const leafMat = new THREE.MeshStandardMaterial({ color: 0x4caf50, roughness: 0.45 });
      for (let l = 0; l < 5; l++) {
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.075, 4), leafMat);
        const a = (l / 5) * Math.PI * 2;
        leaf.position.set(Math.cos(a) * 0.04, 0.025, Math.sin(a) * 0.04);
        leaf.rotation.z = -Math.cos(a) * 1.1;
        leaf.rotation.x = Math.sin(a) * 1.1;
        g.add(leaf);
      }
      g.rotation.z = 0.22;
    } else if (type === "blueberry") {
      const b = new THREE.Mesh(
        new THREE.SphereGeometry(0.088, 18, 16),
        new THREE.MeshPhysicalMaterial({
          color: 0x3b4482, roughness: 0.26, clearcoat: 0.5,
          sheen: 0.4, sheenColor: new THREE.Color(0x93a8ff)
        })
      );
      b.scale.set(1, 0.84, 1);
      b.position.y = 0.068;
      b.castShadow = true;
      g.add(b);

      const crown = new THREE.Mesh(
        new THREE.TorusGeometry(0.024, 0.008, 6, 5),
        new THREE.MeshStandardMaterial({ color: 0x22264d, roughness: 0.6 })
      );
      crown.rotation.x = Math.PI / 2;
      crown.position.y = 0.138;
      g.add(crown);
    } else if (type === "oreo") {
      const cookieMat = new THREE.MeshStandardMaterial({ color: 0x261b18, roughness: 0.7 });
      const creamMat = new THREE.MeshStandardMaterial({ color: 0xfffaf2, roughness: 0.35 });
      const c1 = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.034, 22), cookieMat);
      const cr = new THREE.Mesh(new THREE.CylinderGeometry(0.114, 0.114, 0.026, 22), creamMat);
      const c2 = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.034, 22), cookieMat);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.008, 6, 20), cookieMat);
      c1.position.y = 0.02;
      cr.position.y = 0.048;
      c2.position.y = 0.076;
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.094;
      c1.castShadow = c2.castShadow = true;
      g.add(c1, cr, c2, ring);
      g.rotation.z = 0.32;
    } else if (type === "cream") {
      const mat = new THREE.MeshPhysicalMaterial({ color: 0xfffdf8, roughness: 0.24, clearcoat: 0.3 });
      const pts = [];
      for (let i = 0; i <= 36; i++) {
        const t = i / 36;
        const angle = t * Math.PI * 5.2;
        const rad = 0.098 * (1 - t * 0.92);
        pts.push(new THREE.Vector3(Math.cos(angle) * rad, 0.025 + t * 0.165, Math.sin(angle) * rad));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const swirl = new THREE.Mesh(new THREE.TubeGeometry(curve, 44, 0.032, 8, false), mat);
      swirl.castShadow = true;
      g.add(swirl);
    } else if (type === "bow") {
      const bowMat = new THREE.MeshPhysicalMaterial({ color: 0xff9ec7, roughness: 0.22, clearcoat: 0.65 });
      const leftLoop = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.026, 10, 18), bowMat);
      leftLoop.position.set(-0.065, 0.055, 0);
      leftLoop.scale.set(1.15, 0.82, 0.7);
      const rightLoop = leftLoop.clone();
      rightLoop.position.x = 0.065;
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 12), bowMat);
      knot.position.set(0, 0.055, 0);
      leftLoop.castShadow = rightLoop.castShadow = knot.castShadow = true;
      g.add(leftLoop, rightLoop, knot);
    } else if (type === "sprinkle") {
      const palette = [0xff7eb3, 0xffd166, 0x70d6ff, 0x9bf6ff, 0xcaffbf, 0xbdb2ff];
      for (let i = 0; i < 5; i++) {
        const rod = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.015, 0.062, 4, 8),
          new THREE.MeshStandardMaterial({
            color: palette[Math.floor(Math.random() * palette.length)],
            roughness: 0.22
          })
        );
        rod.position.set((Math.random() - 0.5) * 0.18, 0.02, (Math.random() - 0.5) * 0.18);
        rod.rotation.set(Math.PI / 2, Math.random() * Math.PI, Math.random() * Math.PI);
        g.add(rod);
      }
    } else if (type === "pearl") {
      const p = new THREE.Mesh(
        new THREE.SphereGeometry(0.055, 16, 14),
        new THREE.MeshPhysicalMaterial({
          color: 0xfff7fa, roughness: 0.06, metalness: 0.15,
          iridescence: 0.95, clearcoat: 1.0
        })
      );
      p.position.y = 0.048;
      p.castShadow = true;
      g.add(p);
    } else {
      const foil = new THREE.Mesh(
        new THREE.PlaneGeometry(0.11, 0.09),
        new THREE.MeshStandardMaterial({
          color: 0xffd75e, metalness: 0.96, roughness: 0.16, side: THREE.DoubleSide
        })
      );
      foil.rotation.x = -Math.PI / 2 + 0.15;
      foil.rotation.z = Math.random() * Math.PI;
      foil.position.y = 0.022;
      g.add(foil);
    }

    return g;
  }

  addToppingAt(worldPoint, worldNormal, type = this.state.toppingType, silent = false) {
    if (!this.squishyMesh) return;
    const localPt = this.rootGroup.worldToLocal(worldPoint.clone());
    const n = worldNormal.clone().normalize();
    const mesh = this._buildToppingMesh(type);

    mesh.position.copy(localPt).addScaledVector(n, 0.014);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
    mesh.quaternion.copy(q);
    mesh.rotateY(Math.random() * Math.PI * 2);

    this.toppingGroup.add(mesh);

    const vIdx = this._findNearestVertex(localPt);
    const offset = new THREE.Vector3(
      mesh.position.x - this.curPos[vIdx * 3],
      mesh.position.y - this.curPos[vIdx * 3 + 1],
      mesh.position.z - this.curPos[vIdx * 3 + 2]
    );
    this.toppings.push({
      mesh,
      vertIdx: vIdx,
      offset,
      restQuat: mesh.quaternion.clone(),
      detached: false,
      stress: 0
    });

    if (!silent) {
      this.audio.playPop(Math.max(-0.7, Math.min(0.7, worldPoint.x * 0.5)));
    }
  }

  autoDecorate(mix = ["strawberry", "blueberry", "oreo", "cream", "bow", "pearl", "sprinkle", "gold"]) {
    if (!this.squishyMesh) return;
    const downDir = new THREE.Vector3(0, -1, 0);
    const spots = [
      [-0.65, 0.18], [-0.25, -0.22], [0.18, 0.24], [0.62, -0.14],
      [-0.48, -0.26], [0.44, 0.22], [0.0, 0.02], [-0.12, 0.28],
      [0.32, -0.26], [-0.72, -0.08], [0.74, 0.12], [-0.32, 0.05]
    ];

    spots.forEach(([x, z], i) => {
      const jitterX = x + (Math.random() - 0.5) * 0.14;
      const jitterZ = z + (Math.random() - 0.5) * 0.14;
      this.raycaster.set(new THREE.Vector3(jitterX, 3.0, jitterZ), downDir);
      const hits = this.raycaster.intersectObject(this.squishyMesh, false);
      if (hits.length > 0) {
        const type = mix[i % mix.length];
        this.addToppingAt(hits[0].point, hits[0].face.normal, type, true);
      }
    });
    this.audio.playChime();
  }

  undoTopping() {
    const last = this.toppings.pop();
    if (last) {
      this.toppingGroup.remove(last.mesh);
      this.shardGroup.remove(last.mesh);
      this.activeToppings = this.activeToppings.filter(a => a.mesh !== last.mesh);
    }
  }

  clearToppings() {
    for (const t of this.toppings) {
      this.toppingGroup.remove(t.mesh);
      this.shardGroup.remove(t.mesh);
    }
    this.toppings = [];
    this.activeToppings = [];
  }

  /** 施加软体戳/揉/掌压/剥壳力 */
  applySquishForce(worldPoint, worldNormal, dragDelta = null) {
    if (!this.squishyMesh) return;
    const tool = this.state.tool;

    // 剥壳手势：沿表面滑过能成片掀下脆壳、酱条与饼干装饰
    if (tool === "peel") {
      if (this.state.shell !== "none") {
        this._crackShellNear(worldPoint, 0.85, true);
      }
      if (this.state.mode !== "make") {
        this._breakDrizzleNear(worldPoint, 0.85, true);
        this._detachToppingsNear(worldPoint, 0.9, true);
      }
      this.jiggleVelY -= 0.35;
      return;
    }

    const localPt = this.rootGroup.worldToLocal(worldPoint.clone());
    const localNorm = worldNormal.clone().normalize();
    const tempCfg = TEMP_CONFIG[this.state.temp] || TEMP_CONFIG.room;
    const warmBoost = this.state.temp === "warm" ? 1.24 : this.state.temp === "cold" ? 0.82 : 1.0;

    const radius = tool === "palm" ? 1.25 : tool === "knead" ? 0.88 : 0.72;
    const strength = (tool === "palm" ? 0.58 : tool === "knead" ? 0.38 : 0.44) * warmBoost;
    const sigmaSq = (radius * 0.52) ** 2;
    const bulgeRadius = radius * 1.85;

    for (let i = 0; i < this.vertCount; i++) {
      const ix = i * 3;
      const dx = this.curPos[ix] - localPt.x;
      const dy = this.curPos[ix + 1] - localPt.y;
      const dz = this.curPos[ix + 2] - localPt.z;
      const dSq = dx * dx + dy * dy + dz * dz;

      if (dSq < radius * radius) {
        const falloff = Math.exp(-dSq / (2 * sigmaSq));
        this.vel[ix] -= localNorm.x * strength * falloff;
        this.vel[ix + 1] -= Math.max(0.45, localNorm.y) * strength * falloff;
        this.vel[ix + 2] -= localNorm.z * strength * falloff;

        if (dragDelta && tool === "knead") {
          this.vel[ix] += dragDelta.x * 0.65 * falloff;
          this.vel[ix + 2] += dragDelta.z * 0.65 * falloff;
        }
      } else if (dSq < bulgeRadius * bulgeRadius) {
        const dist = Math.sqrt(dSq);
        const ring = Math.sin(((dist - radius) / (bulgeRadius - radius)) * Math.PI);
        const push = ring * strength * 0.34;
        const inv = 1 / (dist + 0.001);
        this.vel[ix] += dx * inv * push;
        this.vel[ix + 2] += dz * inv * push;
      }
    }

    this.jiggleVelY -= (tool === "palm" ? 1.55 : 0.95) * (1 / tempCfg.stiffMult);
    this.pressPulse = Math.min(1.0, this.pressPulse + (tool === "palm" ? 0.58 : 0.38));

    if (this.state.shell !== "none") {
      this._crackShellNear(worldPoint, radius, false);
    }
    if (this.state.mode !== "make") {
      this._breakDrizzleNear(worldPoint, radius, false);
      this._detachToppingsNear(worldPoint, radius, false);
      // 只要开启了流心口味，按压/掌压/揉捏就会涌出黏稠爆浆流心！
      if (this.state.oozeFlavor && this.state.oozeFlavor !== "none") {
        const burstChance = tool === "palm" ? 0.95 : tool === "knead" ? 0.52 : 0.72;
        if (Math.random() < burstChance) {
          const cnt = tool === "palm" ? 6 : tool === "knead" ? 2 : 3;
          this._spawnOozeBurst(worldPoint, worldNormal, cnt);
        }
      }
    }

    const pan = Math.max(-0.8, Math.min(0.8, worldPoint.x * 0.45));
    this.audio.playSquish(tool === "palm" ? 0.98 : 0.76, pan, {
      tempMode: this.state.temp,
      material: this.state.material,
      feel: this.state.feel,
      tool
    });
  }

  /** 应用 11 款招牌预设（自带对应口味爆浆流心） */
  loadPreset(presetId) {
    if (presetId === "lavender-butter") {
      Object.assign(this.state, {
        shape: "butter", material: "jelly", color: "#c8b6ff",
        filling: "pearls", oozeFlavor: "taro", density: "mid", shell: "whitechoc"
      });
      this.rebuildSquishy();
      this.addSignatureDrizzle("dark");
      this.autoDecorate(["strawberry", "blueberry", "oreo", "cream", "bow", "pearl", "sprinkle"]);
    } else if (presetId === "crispy-peanut") {
      Object.assign(this.state, {
        shape: "peanut", material: "butter", color: "#f2c68f",
        filling: "none", oozeFlavor: "mango", density: "low", shell: "choco"
      });
      this.rebuildSquishy();
      this.addSignatureDrizzle("caramel");
      this.autoDecorate(["gold", "pearl", "oreo"]);
    } else if (presetId === "dream-crystal") {
      Object.assign(this.state, {
        shape: "crystal", material: "crystal", color: "#d8b4fe",
        filling: "glitter", oozeFlavor: "taro", density: "high", shell: "ice"
      });
      this.rebuildSquishy();
      this.autoDecorate(["bow", "pearl", "gold", "sprinkle"]);
    } else if (presetId === "peach-jelly") {
      Object.assign(this.state, {
        shape: "jelly", material: "jelly", color: "#ffb3c6",
        filling: "bubbles", oozeFlavor: "peach", density: "high", shell: "strawberry"
      });
      this.rebuildSquishy();
      this.addSignatureDrizzle("cream");
      this.autoDecorate(["strawberry", "cream", "bow", "pearl"]);
    } else if (presetId === "berry-donut") {
      Object.assign(this.state, {
        shape: "donut", material: "butter", color: "#f6c98e",
        filling: "fruit", oozeFlavor: "berry", density: "mid", shell: "strawberry"
      });
      this.rebuildSquishy();
      this.addSignatureDrizzle("cream");
      this.autoDecorate(["sprinkle", "pearl", "strawberry", "blueberry"]);
    } else if (presetId === "choco-icecream") {
      Object.assign(this.state, {
        shape: "icecream", material: "butter", color: "#fde68a",
        filling: "pearls", oozeFlavor: "choco", density: "mid", shell: "choco"
      });
      this.rebuildSquishy();
      this.addSignatureDrizzle("caramel");
      this.autoDecorate(["oreo", "gold", "cream", "pearl"]);
    } else if (presetId === "juicy-peach") {
      Object.assign(this.state, {
        shape: "peach", material: "butter", color: "#ff85a2",
        filling: "bubbles", oozeFlavor: "peach", density: "high", shell: "ice"
      });
      this.rebuildSquishy();
      this.autoDecorate(["pearl", "gold"]);
    } else if (presetId === "honey-potato") {
      Object.assign(this.state, {
        shape: "sweetpotato", material: "butter", color: "#f2c68f",
        filling: "fruit", oozeFlavor: "mango", density: "low", shell: "whitechoc"
      });
      this.rebuildSquishy();
      this.addSignatureDrizzle("caramel");
      this.autoDecorate(["cream", "gold", "pearl"]);
    } else if (presetId === "matcha-macaron") {
      Object.assign(this.state, {
        shape: "macaron", material: "frost", color: "#b8d89c",
        filling: "pearls", oozeFlavor: "matcha", density: "mid", shell: "matcha"
      });
      this.rebuildSquishy();
      this.addSignatureDrizzle("cream");
      this.autoDecorate(["blueberry", "pearl", "gold", "cream"]);
    } else if (presetId === "sakura-paw") {
      Object.assign(this.state, {
        shape: "paw", material: "jelly", color: "#ffb3c6",
        filling: "glitter", oozeFlavor: "milk", density: "high", shell: "ice"
      });
      this.rebuildSquishy();
      this.autoDecorate(["bow", "pearl", "sprinkle", "gold"]);
    } else if (presetId === "golden-pineapple") {
      Object.assign(this.state, {
        shape: "pineapple", material: "butter", color: "#f6c96c",
        filling: "pearls", oozeFlavor: "mango", density: "low", shell: "whitechoc"
      });
      this.rebuildSquishy();
      this.addSignatureDrizzle("caramel");
      this.autoDecorate(["cream", "gold", "pearl"]);
    }
  }

  setMode(mode, makeStep = this.state.makeStep) {
    this.state.mode = mode;
    this.state.makeStep = makeStep;
    this._updateCursorStyle();
  }

  _updateCursorStyle() {
    this.canvas.classList.remove("cursor-piping", "cursor-topping");
    if (this.state.mode === "make" && this.state.makeStep === "coating" && this.state.drizzleMode === "manual") {
      this.canvas.classList.add("cursor-piping");
    } else if (this.state.mode === "make" && this.state.makeStep === "toppings") {
      this.canvas.classList.add("cursor-topping");
    }
  }

  capturePhoto() {
    this.renderer.render(this.scene, this.camera);
    return this.canvas.toDataURL("image/png");
  }

  _findNearestVertex(localVec) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < this.vertCount; i++) {
      const dx = this.restPos[i * 3] - localVec.x;
      const dy = this.restPos[i * 3 + 1] - localVec.y;
      const dz = this.restPos[i * 3 + 2] - localVec.z;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bestDist) { bestDist = d; bestIdx = i; }
    }
    return bestIdx;
  }

  _clearGroup(group) {
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
  }

  _getHit(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    if (!this.squishyMesh) return null;
    const hits = this.raycaster.intersectObject(this.squishyMesh, false);
    return hits.length > 0 ? hits[0] : null;
  }

  /**
   * 手机竖屏 / 平板 / 电脑横屏精确视锥镜头适配：
   * 保证完整显示直径 4.48 的托盘、全部 11 款捏捏与梦龙木冰棍棒，零裁切！
   */
  fitCameraToViewport(immediate = false) {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const tanHalfV = Math.tan(THREE.MathUtils.degToRad(this.baseFov * 0.5));
    const tanHalfH = tanHalfV * aspect;

    const isPortrait = aspect < 1.0;
    const reqH = isPortrait ? 2.52 : 2.45;
    const reqV = isPortrait ? 2.25 : 2.08;
    const dist = Math.max(reqH / Math.max(0.08, tanHalfH), reqV / tanHalfV);

    const elevRad = THREE.MathUtils.degToRad(isPortrait ? 34 : 31);
    const targetY = isPortrait ? -0.18 : 0.06;
    const camY = targetY + Math.sin(elevRad) * dist;
    const camZ = Math.cos(elevRad) * dist;

    this.controls.maxDistance = Math.max(24, dist * 1.55);
    this.controls.minDistance = isPortrait ? 3.2 : 2.1;
    this.controls.target.set(0, targetY, 0);

    if (immediate) {
      this.camera.position.set(0, camY, camZ);
      this.targetZoomDist = null;
      this.controls.update();
    } else {
      this.targetZoomDist = dist;
    }
  }

  /** 平滑缩放视角（factor < 1 拉近特写，factor > 1 拉远看全景） */
  zoomBy(factor) {
    const curDist = this.targetZoomDist ?? this.camera.position.distanceTo(this.controls.target);
    const next = Math.max(this.controls.minDistance, Math.min(this.controls.maxDistance, curDist * factor));
    this.targetZoomDist = next;
  }

  /** 一键复位最佳完整视角 */
  resetView() {
    this.fitCameraToViewport(true);
  }

  _bindEvents() {
    window.addEventListener("resize", () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.fitCameraToViewport(true);
    });

    // 用户手动滚轮或手势缩放时取消按钮自动过渡目标
    this.controls.addEventListener("start", () => {
      this.targetZoomDist = null;
    });

    this.canvas.addEventListener("pointerdown", (e) => {
      if (e.button === 2) return;
      this.audio.unlock();
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      // 关键：手机双指同时按下时，立刻接管为丝滑零冲突的双指捏合缩放！
      if (this.activePointers.size >= 2) {
        this.wasMultiTouch = true;
        this.isSquishing = false;
        this.isDrizzling = false;
        this.holdPoint = null;
        this.holdNormal = null;
        this.controls.enabled = false;
        const pts = Array.from(this.activePointers.values());
        this.lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        return;
      }

      this.wasMultiTouch = false;
      this.isPointerDown = true;

      // 优先检测是否点中掉在托盘上的碎片进行二次碾碎
      if (this.state.mode !== "make" && this._tryCrushShardAt(e.clientX, e.clientY)) {
        this.controls.enabled = false;
        return;
      }

      const hit = this._getHit(e.clientX, e.clientY);
      if (!hit) return;

      if (this.state.mode === "make" && this.state.makeStep === "coating") {
        if (this.state.drizzleMode === "manual") {
          this.controls.enabled = false;
          this.isDrizzling = true;
          this.beginDrizzleStroke(hit.point, hit.face.normal);
        }
        return;
      }

      if (this.state.mode === "make" && this.state.makeStep === "toppings") {
        this.addToppingAt(hit.point, hit.face.normal);
        return;
      }

      this.controls.enabled = false;
      this.isSquishing = true;
      this.lastHitPoint = hit.point.clone();
      this.holdPoint = hit.point.clone();
      this.holdNormal = hit.face.normal.clone();
      this.applySquishForce(hit.point, hit.face.normal);
    }, { capture: true });

    window.addEventListener("pointermove", (e) => {
      if (this.activePointers.has(e.pointerId)) {
        this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      // 双指捏合缩放（无论第一指是否点在捏捏上都能随时丝滑缩放！）
      if (this.activePointers.size >= 2) {
        const pts = Array.from(this.activePointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (this.lastPinchDist && this.lastPinchDist > 10 && dist > 10) {
          const factor = this.lastPinchDist / dist;
          this.zoomBy(factor);
        }
        this.lastPinchDist = dist;
        return;
      }

      if (this.wasMultiTouch) return;
      if (!this.isPointerDown) return;

      // 开捏模式下划过托盘上的碎壳也能一路咔嚓碾碎
      if (this.state.mode !== "make" && !this.isSquishing) {
        this._tryCrushShardAt(e.clientX, e.clientY);
      }

      const hit = this._getHit(e.clientX, e.clientY);
      if (!hit) return;

      if (this.isDrizzling) {
        this.extendDrizzleStroke(hit.point, hit.face.normal);
      } else if (this.isSquishing) {
        const delta = this.lastHitPoint ? hit.point.clone().sub(this.lastHitPoint) : null;
        this.holdPoint = hit.point.clone();
        this.holdNormal = hit.face.normal.clone();
        this.applySquishForce(hit.point, hit.face.normal, delta);
        this.lastHitPoint = hit.point.clone();
      }
    });

    const endPointer = (e) => {
      if (e && e.pointerId !== undefined) {
        this.activePointers.delete(e.pointerId);
      } else {
        this.activePointers.clear();
      }
      if (this.activePointers.size < 2) {
        this.lastPinchDist = null;
      }
      if (this.activePointers.size === 0) {
        // 松手瞬间给一个弹性回弹上冲脉冲，放大 Q 弹缩放回弹体感！
        if (this.isSquishing && this.holdCompress > 0.04) {
          this.jiggleVelY += this.holdCompress * 4.6;
        }
        this.wasMultiTouch = false;
        this.isPointerDown = false;
        this.isSquishing = false;
        this.isPeeling = false;
        this.isDrizzling = false;
        this.lastHitPoint = null;
        this.holdPoint = null;
        this.holdNormal = null;
        this.activeStroke = null;
        this.controls.enabled = true;
      }
    };
    window.addEventListener("pointerup", endPointer);
    window.addEventListener("pointercancel", endPointer);
  }

  _stepPhysics(dt, elapsed) {
    if (!this.squishyMesh) return;

    const tempCfg = TEMP_CONFIG[this.state.temp] || TEMP_CONFIG.room;
    const trayPreset = TRAY_PRESETS[this.state.tray] || TRAY_PRESETS.ceramic;
    const feel = FEEL_PRESETS[this.state.feel] || FEEL_PRESETS.slow;

    // 1. 按住持续压扁外扩缩放体感 + 点击瞬间弹性微缩放 + 松手回弹（Squash & Stretch！）
    const targetHold = this.isSquishing && this.state.tool !== "peel"
      ? (this.state.tool === "palm" ? 0.24 : 0.15)
      : 0.0;
    this.holdCompress += (targetHold - this.holdCompress) * Math.min(1, dt * (this.isSquishing ? 11 : 8.5));
    this.pressPulse *= Math.exp(-8.5 * dt);
    const squishScaleAmt = Math.min(0.28, this.holdCompress + this.pressPulse * 0.12);

    // 按压/轻戳时的丝滑呼吸推镜体感（FOV 柔和微推近最高 3.5°，松手弹性回稳）
    const targetFov = this.baseFov - squishScaleAmt * 12.5;
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 10);
      this.camera.updateProjectionMatrix();
    }

    // 按钮与双指捏合平滑缩放视角过渡
    if (this.targetZoomDist !== null) {
      const offset = this.camera.position.clone().sub(this.controls.target);
      const curD = offset.length();
      const nextD = curD + (this.targetZoomDist - curD) * Math.min(1, dt * 11);
      offset.setLength(nextD);
      this.camera.position.copy(this.controls.target).add(offset);
      if (Math.abs(this.targetZoomDist - nextD) < 0.015) {
        this.targetZoomDist = null;
      }
    }

    // 整体果冻 Q 弹晃动 + 体积守恒压扁外扩缩放
    const jiggleAcc = -feel.jiggleK * tempCfg.stiffMult * this.jiggleY - feel.jiggleD * this.jiggleVelY;
    this.jiggleVelY += jiggleAcc * dt;
    this.jiggleY += this.jiggleVelY * dt;
    const sy = Math.max(0.64, Math.min(1.18, 1 - squishScaleAmt + Math.max(-0.16, Math.min(0.16, this.jiggleY))));
    const sxz = 1 / Math.sqrt(sy);
    this.rootGroup.scale.set(sxz, sy, sxz);

    // 软体顶点回弹（支持 Q弹硅胶 / 奶油慢回弹深坑留痕 / 水感果冻晃动）
    const stiffness = feel.stiffness * tempCfg.stiffMult;
    const damping = Math.min(0.95, Math.max(0.66, feel.damping + tempCfg.dampOffset));
    let moved = false;

    for (let i = 0; i < this.vertCount; i++) {
      const ix = i * 3;
      const dx = this.restPos[ix] - this.curPos[ix];
      const dy = this.restPos[ix + 1] - this.curPos[ix + 1];
      const dz = this.restPos[ix + 2] - this.curPos[ix + 2];

      this.vel[ix] = (this.vel[ix] + dx * stiffness * dt) * damping;
      this.vel[ix + 1] = (this.vel[ix + 1] + dy * stiffness * dt) * damping;
      this.vel[ix + 2] = (this.vel[ix + 2] + dz * stiffness * dt) * damping;

      const vx = this.vel[ix] * dt;
      const vy = this.vel[ix + 1] * dt;
      const vz = this.vel[ix + 2] * dt;

      if (Math.abs(vx) + Math.abs(vy) + Math.abs(vz) > 0.00004) moved = true;

      this.curPos[ix] += vx;
      this.curPos[ix + 1] = Math.max(0.015, this.curPos[ix + 1] + vy);
      this.curPos[ix + 2] += vz;
    }

    if (moved) {
      const posAttr = this.squishyMesh.geometry.attributes.position;
      posAttr.array.set(this.curPos);
      posAttr.needsUpdate = true;
      this.squishyMesh.geometry.computeVertexNormals();

      const offsetDist = 0.014;
      for (const chunk of this.shellChunks) {
        if (chunk.cracked) continue;
        const cPos = chunk.geo.attributes.position;
        const arr = cPos.array;
        const idxArr = chunk.srcVertIndices;
        const nArr = chunk.srcNormals;
        for (let k = 0; k < idxArr.length; k++) {
          const vi = idxArr[k] * 3;
          arr[k * 3] = this.curPos[vi] + nArr[k * 3] * offsetDist;
          arr[k * 3 + 1] = this.curPos[vi + 1] + nArr[k * 3 + 1] * offsetDist;
          arr[k * 3 + 2] = this.curPos[vi + 2] + nArr[k * 3 + 2] * offsetDist;
        }
        cPos.needsUpdate = true;
      }

      for (const s of this.drizzleStrokes) {
        if (s.anchors.length < 2) continue;
        let hasIntact = false;
        for (const a of s.anchors) {
          if (a.broken) continue;
          hasIntact = true;
          const vi = a.vertIdx * 3;
          a.pos.set(
            this.curPos[vi] + a.offset.x,
            this.curPos[vi + 1] + a.offset.y,
            this.curPos[vi + 2] + a.offset.z
          );
        }
        if (hasIntact) this._rebuildStrokeMesh(s);
      }

      for (const t of this.toppings) {
        if (t.detached) continue;
        const ix = t.vertIdx * 3;
        t.mesh.position.set(
          this.curPos[ix] + t.offset.x,
          this.curPos[ix + 1] + t.offset.y,
          this.curPos[ix + 2] + t.offset.z
        );
      }
    }

    for (const f of this.fillings) {
      const ix = f.vertIdx * 3;
      const offX = (this.curPos[ix] - this.restPos[ix]) * 0.62;
      const offY = (this.curPos[ix + 1] - this.restPos[ix + 1]) * 0.62;
      const offZ = (this.curPos[ix + 2] - this.restPos[ix + 2]) * 0.62;
      f.mesh.position.set(
        f.basePos.x + offX,
        f.basePos.y + offY + Math.sin(elapsed * 1.4 + f.phase) * 0.012,
        f.basePos.z + offZ
      );
    }

    // 碎片落盘弹跳（联动当前托盘材质的弹性与摩擦 + 碰撞声学）
    const stepFalling = (list, floorY, playSound) => {
      for (const s of list) {
        if (s.crushed || s.bounces >= 4) continue;
        s.vel.y -= 9.8 * dt;
        s.mesh.position.addScaledVector(s.vel, dt);
        s.mesh.rotation.x += s.rotVel.x * dt;
        s.mesh.rotation.y += s.rotVel.y * dt;
        s.mesh.rotation.z += s.rotVel.z * dt;

        // 限制在托盘半径内避免飞出视野
        const rad = Math.hypot(s.mesh.position.x, s.mesh.position.z);
        if (rad > 1.98) {
          const inv = 1.98 / rad;
          s.mesh.position.x *= inv;
          s.mesh.position.z *= inv;
          s.vel.x *= -0.4;
          s.vel.z *= -0.4;
        }

        if (s.mesh.position.y < floorY) {
          s.mesh.position.y = floorY;
          if (playSound && Math.abs(s.vel.y) > 0.65) {
            this.audio.playTrayBounce(
              Math.max(-0.8, Math.min(0.8, s.mesh.position.x * 0.45)),
              this.state.tray
            );
          }
          s.vel.y = -s.vel.y * trayPreset.restitution;
          s.vel.x *= trayPreset.friction;
          s.vel.z *= trayPreset.friction;
          s.rotVel.multiplyScalar(0.5);
          s.bounces++;
        }
      }
    };

    stepFalling(this.activeShards, 0.025, true);
    stepFalling(this.activeToppings, 0.055, true);
    stepFalling(this.activeCrumbs, 0.016, false);

    // 爆浆流心液滴滑落并在落盘时真正融汇进托盘高光流心酱池（告别一颗颗圆豆子！）
    const flowRate = this.state.temp === "warm" ? 1.55 : this.state.temp === "cold" ? 0.65 : 1.05;
    for (let i = this.activeBlobs.length - 1; i >= 0; i--) {
      const b = this.activeBlobs[i];
      b.vel.y -= 8.4 * dt;
      b.mesh.position.addScaledVector(b.vel, dt);
      b.vel.x *= 0.985;
      b.vel.z *= 0.985;

      // 下落时略微拉长像黏稠滴落的果酱
      const fallSpd = Math.min(0.45, Math.abs(b.vel.y) * 0.14);
      b.mesh.scale.set(b.baseScale * (1 - fallSpd * 0.35), b.baseScale * (1 + fallSpd), b.baseScale * (1 - fallSpd * 0.35));

      const rad = Math.hypot(b.mesh.position.x, b.mesh.position.z);
      if (rad > 1.94) {
        const inv = 1.94 / rad;
        b.mesh.position.x *= inv;
        b.mesh.position.z *= inv;
        b.vel.x *= -0.25;
        b.vel.z *= -0.25;
      }

      if (b.mesh.position.y <= 0.025) {
        // 液滴触盘瞬间融进动态高光流心酱池！
        this.oozePuddle?.addLandingDrop(b.mesh.position.x, b.mesh.position.z, b.colorHex, b.baseScale);
        this.oozeGroup.remove(b.mesh);
        this.activeBlobs.splice(i, 1);
      }
    }
    this.oozePuddle?.step(dt, flowRate);
  }

  _stepAutoDrizzle() {
    if (this.autoDrizzleQueue.length === 0) return;
    const job = this.autoDrizzleQueue[0];
    const prevFlavor = this.state.drizzleFlavor;
    this.state.drizzleFlavor = job.flavor;

    // 每帧平滑推进 2 个采样点
    for (let step = 0; step < 2 && job.cursor < job.points.length; step++) {
      const h = job.points[job.cursor];
      if (job.cursor === 0) {
        this.beginDrizzleStroke(h.point, h.normal);
        job.stroke = this.activeStroke;
      } else {
        this.activeStroke = job.stroke;
        this.extendDrizzleStroke(h.point, h.normal);
      }
      job.cursor++;
    }

    this.state.drizzleFlavor = prevFlavor;
    if (job.cursor >= job.points.length) {
      this.activeStroke = null;
      this.autoDrizzleQueue.shift();
    }
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    const dt = Math.min(this.clock.getDelta(), 0.033);
    const elapsed = this.clock.elapsedTime;

    if (this.state.mode === "make" && !this.isPointerDown && this.state.makeStep !== "coating") {
      this.rootGroup.rotation.y += dt * 0.12;
    }

    this._stepAutoDrizzle();
    this._stepPhysics(dt, elapsed);
    this.controls.update();

    if (this.cameraShake > 0.0005) {
      this._shakeVec.set(
        (Math.random() - 0.5) * this.cameraShake,
        (Math.random() - 0.5) * this.cameraShake,
        (Math.random() - 0.5) * this.cameraShake * 0.5
      );
      this.camera.position.add(this._shakeVec);
      this.renderer.render(this.scene, this.camera);
      this.camera.position.sub(this._shakeVec);
      this.cameraShake *= Math.exp(-18 * dt);
    } else {
      this.cameraShake = 0;
      this.renderer.render(this.scene, this.camera);
    }
  }
}
