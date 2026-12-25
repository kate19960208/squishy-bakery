/**
 * 手机 / iPad / 桌面全兼容真实 ASMR 音频引擎
 * - 8 组母带精修 MP3（去除静音空段 + 精确瞬态起音索引 + 手机/iPad 外放均衡）
 * - iOS / iPadOS Safari & 微信浏览器全链路解锁（audioSession + 静音激活 + 中断自动恢复）
 * - 延迟创建 MediaStreamDestination（彻底规避 iOS/iPadOS 外放静音/听筒路由 Bug）
 * - 母线动态压缩限幅器（多碎片齐响零破音，手机与 iPad 扬声器清脆饱满）
 */
const SOUND_VER = "20261225c";

const SAMPLE_FILES = {
  crack1: `./sounds/crack1.mp3?v=${SOUND_VER}`,
  crack2: `./sounds/crack2.mp3?v=${SOUND_VER}`,
  shatter: `./sounds/shatter.mp3?v=${SOUND_VER}`,
  squish: `./sounds/squish.mp3?v=${SOUND_VER}`,
  slime: `./sounds/slime.mp3?v=${SOUND_VER}`,
  soap: `./sounds/soap.mp3?v=${SOUND_VER}`,
  pop: `./sounds/pop.mp3?v=${SOUND_VER}`,
  fizz: `./sounds/fizz.mp3?v=${SOUND_VER}`
};

// 每个精修 MP3 的精确有效瞬态起音表 [startSec, durSec]，保证 100% 命中真实清脆声、绝不踩静音
const SAMPLE_CUES = {
  crack1:  [[0.025, 0.34], [0.41, 0.34], [0.795, 0.34], [1.18, 0.34]],
  crack2:  [[0.025, 0.34], [0.41, 0.34], [0.795, 0.34], [1.18, 0.34], [1.565, 0.34], [1.95, 0.34], [2.335, 0.34], [2.72, 0.34]],
  shatter: [[0.025, 0.34], [0.41, 0.34], [0.795, 0.34], [1.18, 0.34], [1.565, 0.34]],
  soap:    [[0.025, 0.34], [0.41, 0.34], [0.795, 0.34], [1.18, 0.34], [1.565, 0.34], [1.95, 0.34], [2.335, 0.34]],
  slime:   [[0.025, 0.34], [0.41, 0.34], [0.795, 0.34], [1.18, 0.34], [1.565, 0.34], [1.95, 0.34], [2.335, 0.34], [2.72, 0.34]],
  squish:  [[0.025, 0.34], [0.41, 0.34], [0.795, 0.34], [1.18, 0.34], [1.565, 0.34], [1.95, 0.34]],
  pop:     [[0.025, 0.30], [0.37, 0.30], [0.715, 0.30], [1.06, 0.30], [1.405, 0.30], [1.75, 0.30], [2.095, 0.30], [2.44, 0.30], [2.785, 0.30]],
  fizz:    [[0.025, 0.35], [0.42, 0.35], [0.815, 0.35], [1.21, 0.35], [1.605, 0.285]]
};

// 极短 1 帧静音 WAV（用于 iOS 15/16 / iPadOS / 微信浏览器首次手势唤醒硬件媒体播放通道）
const SILENT_WAV_URI =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

export class SquishyAudio {
  constructor() {
    this.ctx = null;
    this.mixBus = null;
    this.compressor = null;
    this.masterGain = null;
    this.recordDest = null;

    this.enabled = true;
    this.rawBuffers = {};
    this.buffers = {};
    this.decodingKeys = new Set();
    this.lastCueIndex = {};
    this.noiseBuffer = null;

    this._iosHtmlUnlocked = false;
    this._silentAudioEl = null;

    this.lastSquishTime = 0;
    this.lastOozeTime = 0;
    this.lastCrackTime = 0;
    this.lastShatterTime = 0;
    this.lastTrayTime = 0;
    this.lastDrizzleTime = 0;

    // 页面一加载立刻后台预拉取 8 个轻量化 MP3，无需等待用户首次点击！
    this._prefetchRawBuffers();
    this._bindMobileUnlockHooks();
  }

  _bindMobileUnlockHooks() {
    const gestureUnlock = () => {
      this.unlock();
    };
    const events = ["touchstart", "touchend", "pointerdown", "mousedown", "keydown", "click"];
    events.forEach((evt) => {
      window.addEventListener(evt, gestureUnlock, { capture: true, passive: true });
    });

    // iPhone / iPad 切后台或锁屏回来后，AudioContext 可能变成 interrupted/suspended，自动标记并恢复
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && this.ctx && this.ctx.state !== "running") {
        this.ctx.resume().catch(() => {});
      }
    });
    window.addEventListener("pageshow", () => {
      if (this.ctx && this.ctx.state !== "running") {
        this.ctx.resume().catch(() => {});
      }
    });
  }

  _prefetchRawBuffers() {
    Object.entries(SAMPLE_FILES).forEach(async ([key, url]) => {
      try {
        const res = await fetch(url, { cache: "force-cache" });
        if (!res.ok) return;
        const arr = await res.arrayBuffer();
        this.rawBuffers[key] = arr;
        if (this.ctx) {
          this._decodeKey(key);
        }
      } catch {
        // 离线或拉取失败时自动降级到自然合成音
      }
    });
  }

  _decodeAudioCompat(arrayBuffer) {
    return new Promise((resolve, reject) => {
      try {
        const copy = arrayBuffer.slice(0);
        const maybePromise = this.ctx.decodeAudioData(
          copy,
          (decoded) => resolve(decoded),
          (err) => reject(err)
        );
        if (maybePromise && typeof maybePromise.then === "function") {
          maybePromise.then(resolve, reject);
        }
      } catch (err) {
        reject(err);
      }
    });
  }

  async _decodeKey(key) {
    if (!this.ctx || this.buffers[key] || this.decodingKeys.has(key)) return;
    const raw = this.rawBuffers[key];
    if (!raw) return;
    this.decodingKeys.add(key);
    try {
      this.buffers[key] = await this._decodeAudioCompat(raw);
    } catch {
      // 忽略解码失败，降级合成音
    } finally {
      this.decodingKeys.delete(key);
    }
  }

  _decodeAllAvailable() {
    Object.keys(SAMPLE_FILES).forEach((key) => {
      if (this.rawBuffers[key]) {
        this._decodeKey(key);
      }
    });
  }

  _wakeIosAudioSession() {
    // iOS 17+ / iPadOS 17+ Safari：强制声明 playback 音频会话，即使侧边静音拨片打开也能清晰发声！
    try {
      if (navigator.audioSession && navigator.audioSession.type !== "playback") {
        navigator.audioSession.type = "playback";
      }
    } catch {
      // 非支持浏览器静默跳过
    }

    // 兼容 iOS 15/16 / iPadOS / 微信内置浏览器：首次手势触发极短静音 HTML5 <audio> 激活媒体通道
    if (!this._iosHtmlUnlocked) {
      this._iosHtmlUnlocked = true;
      try {
        if (!this._silentAudioEl) {
          const el = new Audio(SILENT_WAV_URI);
          el.setAttribute("playsinline", "");
          el.setAttribute("webkit-playsinline", "");
          el.preload = "auto";
          el.volume = 0.01;
          this._silentAudioEl = el;
        }
        const p = this._silentAudioEl.play();
        if (p && typeof p.catch === "function") {
          p.catch(() => {
            this._iosHtmlUnlocked = false;
          });
        }
      } catch {
        this._iosHtmlUnlocked = false;
      }
    }
  }

  unlock() {
    this._wakeIosAudioSession();

    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx({ latencyHint: "interactive" });
      } catch {
        this.ctx = new AudioCtx();
      }

      this.mixBus = this.ctx.createGain();
      this.mixBus.gain.value = 1.0;

      // 母线动态压缩限幅器：手机与 iPad 外放饱满清脆，多碎片同时爆裂绝不破音刺耳
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 4.5;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.14;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? 1.0 : 0.0;

      this.mixBus.connect(this.compressor);
      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this._buildNoiseBuffer();
    }

    if (this.ctx.state !== "running") {
      this.ctx.resume().catch(() => {});
    }

    // iOS / iPadOS WebKit 经典 1 帧静音脉冲唤醒（确保首次点按即可出声）
    try {
      const dummy = this.ctx.createBuffer(1, 1, 22050);
      const src = this.ctx.createBufferSource();
      src.buffer = dummy;
      src.connect(this.ctx.destination);
      src.start(0);
    } catch {
      // ignore
    }

    this._decodeAllAvailable();
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    if (this.enabled) {
      this.unlock();
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.enabled ? 1.0 : 0.0, this.ctx.currentTime, 0.02);
    }
  }

  /**
   * 仅在用户主动点「录屏」时才延迟挂载 MediaStreamDestination
   * （避免 iPhone/iPad Safari 平时错误切入录音/听筒路由导致外放变小或无声！）
   */
  getAudioStream() {
    this.unlock();
    if (!this.ctx || !this.masterGain || !this.ctx.createMediaStreamDestination) {
      return null;
    }
    if (!this.recordDest) {
      this.recordDest = this.ctx.createMediaStreamDestination();
      this.masterGain.connect(this.recordDest);
    }
    return this.recordDest.stream;
  }

  _buildNoiseBuffer() {
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * 1.0);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.14) * 0.72;
    }
    this.noiseBuffer = buffer;
  }

  _connectPanned(node, pan = 0) {
    if (!this.mixBus) return;
    // 温和立体声像（±0.55），兼顾耳机双耳沉浸感与手机/iPad 扬声器左右均衡
    const gentlePan = Math.max(-0.55, Math.min(0.55, pan * 0.65));
    if (this.ctx.createStereoPanner) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = gentlePan;
      node.connect(panner);
      panner.connect(this.mixBus);
    } else {
      node.connect(this.mixBus);
    }
  }

  _pickCue(key, bufDuration) {
    const cues = SAMPLE_CUES[key];
    if (!cues || cues.length === 0) {
      return [0.02, Math.min(0.32, Math.max(0.12, bufDuration - 0.04))];
    }
    let idx = Math.floor(Math.random() * cues.length);
    if (cues.length > 1 && idx === this.lastCueIndex[key]) {
      idx = (idx + 1 + Math.floor(Math.random() * (cues.length - 1))) % cues.length;
    }
    this.lastCueIndex[key] = idx;
    const [start, dur] = cues[idx];
    const safeStart = Math.min(start, Math.max(0, bufDuration - 0.1));
    const safeDur = Math.min(dur, Math.max(0.08, bufDuration - safeStart - 0.01));
    return [safeStart, safeDur];
  }

  /** 按精确有效瞬态索引播放精修 MP3（绝不命中静音，零卡顿点击声） */
  _playSampleCue(key, {
    maxDuration = 0.36,
    volume = 0.82,
    rate = 1.0,
    pan = 0,
    highpass = 0,
    lowpass = 0,
    peaking = null
  } = {}) {
    const buf = this.buffers[key];
    if (!buf || !this.ctx) return false;

    const now = this.ctx.currentTime;
    const [offset, cueDur] = this._pickCue(key, buf.duration);
    const playRate = Math.max(0.65, Math.min(1.65, rate));
    const srcDur = Math.min(cueDur, maxDuration * playRate);
    const realDur = Math.max(0.08, srcDur / playRate);

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = playRate;

    let tail = src;
    if (highpass > 0) {
      const hp = this.ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = highpass;
      tail.connect(hp);
      tail = hp;
    }
    if (lowpass > 0) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = lowpass;
      tail.connect(lp);
      tail = lp;
    }
    if (peaking) {
      const pk = this.ctx.createBiquadFilter();
      pk.type = "peaking";
      pk.frequency.value = peaking.freq;
      pk.Q.value = peaking.q || 1.2;
      pk.gain.value = peaking.gain;
      tail.connect(pk);
      tail = pk;
    }

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.008);
    gain.gain.setValueAtTime(volume * 0.94, now + Math.max(0.025, realDur * 0.72));
    gain.gain.exponentialRampToValueAtTime(0.001, now + realDur);

    tail.connect(gain);
    this._connectPanned(gain, pan);

    src.start(now, offset, srcDur + 0.015);
    return true;
  }

  _tempRateShift(tempMode = "room") {
    if (tempMode === "cold") return 1.14;
    if (tempMode === "warm") return 0.90;
    return 1.0;
  }

  _haptic(ms = 6) {
    try {
      if (navigator.vibrate) navigator.vibrate(ms);
    } catch {
      // iOS / 桌面忽略
    }
  }

  /** 软体戳/揉/掌压真实 ASMR 音效（联动 Q弹/奶油慢回弹/水感 + 温度） */
  playSquish(intensity = 0.75, pan = 0, { tempMode = "room", material = "jelly", feel = "slow", tool = "poke" } = {}) {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    if (now - this.lastSquishTime < 0.078) return;
    this.lastSquishTime = now;

    const feelRate = feel === "bouncy" ? 1.12 : feel === "water" ? 1.04 : 0.91;
    const isWet = feel === "water" || material === "jelly" || material === "crystal";
    const key = isWet ? (Math.random() < 0.62 ? "slime" : "squish") : "squish";

    const rate = (0.93 + Math.random() * 0.16) * feelRate * this._tempRateShift(tempMode);
    const vol = Math.min(0.95, 0.56 + intensity * 0.36);

    const played = this._playSampleCue(key, {
      maxDuration: tool === "palm" ? 0.34 : 0.27,
      volume: vol,
      rate,
      pan,
      lowpass: tempMode === "warm" ? 3200 : 0,
      peaking: feel === "slow" ? { freq: 520, q: 1.0, gain: 3.0 } : null
    });

    // 叠加一层细腻的空气肉感缓冲底音（让手机/iPad外放能听出厚实软糯触感）
    if (this.noiseBuffer) {
      this._playSoftThump(played ? intensity * 0.36 : intensity * 0.85, pan, feel);
    }
    if (tool === "palm") this._haptic(10);
  }

  /** 爆浆流心涌出专属湿润黏稠音效 */
  playOoze(pan = 0, tempMode = "room") {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    if (now - this.lastOozeTime < 0.11) return;
    this.lastOozeTime = now;

    const rate = (0.86 + Math.random() * 0.18) * this._tempRateShift(tempMode);
    this._playSampleCue("slime", {
      maxDuration: 0.30,
      volume: 0.72,
      rate,
      pan,
      lowpass: 2800,
      peaking: { freq: 950, q: 1.2, gain: 2.5 }
    });
    // 叠加一颗轻盈小气泡啵声，模拟浆液破口涌出
    this._playSampleCue("pop", {
      maxDuration: 0.16,
      volume: 0.32,
      rate: 0.85 + Math.random() * 0.2,
      pan,
      lowpass: 2400
    });
  }

  /** 脆皮壳咔嚓碎裂声（真实精修 crack1/crack2 + 微脆起音增强，梦龙脆皮质感拉满） */
  playCrack(intensity = 0.9, pan = 0, tempMode = "room") {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    if (now - this.lastCrackTime < 0.055) return;
    this.lastCrackTime = now;

    const key = Math.random() < 0.45 ? "crack1" : "crack2";
    const rate = (0.94 + Math.random() * 0.18) * this._tempRateShift(tempMode);
    const played = this._playSampleCue(key, {
      maxDuration: 0.34,
      volume: Math.min(0.98, 0.68 + intensity * 0.28),
      rate,
      pan,
      highpass: tempMode === "cold" ? 420 : 140,
      peaking: { freq: tempMode === "cold" ? 3600 : 2800, q: 1.3, gain: 2.5 }
    });

    if (!played && this.noiseBuffer) {
      this._playSynthCrack(intensity, pan);
    }
    this._haptic(8);
  }

  /** 剥壳手势清脆撕剥声（真实 soap / crack2 采样） */
  playPeel(pan = 0, tempMode = "room") {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    if (now - this.lastCrackTime < 0.06) return;
    this.lastCrackTime = now;

    const rate = (0.95 + Math.random() * 0.18) * this._tempRateShift(tempMode);
    const key = Math.random() < 0.65 ? "soap" : "crack2";
    const played = this._playSampleCue(key, {
      maxDuration: 0.30,
      volume: 0.82,
      rate,
      pan,
      highpass: 260
    });
    if (!played) this._playSynthCrack(0.75, pan);
  }

  /** 掉落碎片二次碾碎成细蜡渣（shatter + 微量细碎 fizz 质感） */
  playShatter(pan = 0, tempMode = "room") {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    if (now - this.lastShatterTime < 0.05) return;
    this.lastShatterTime = now;

    const rate = (0.94 + Math.random() * 0.22) * this._tempRateShift(tempMode);
    const played = this._playSampleCue("shatter", {
      maxDuration: 0.32,
      volume: 0.88,
      rate,
      pan,
      highpass: tempMode === "cold" ? 650 : 220
    });
    // 叠加一点点细砂糖碎渣余韵
    this._playSampleCue("fizz", {
      maxDuration: 0.16,
      volume: 0.24,
      rate: 1.1 + Math.random() * 0.2,
      pan,
      highpass: 1400
    });

    if (!played && this.noiseBuffer) {
      this._playSynthCrack(0.85, pan);
    }
    this._haptic(7);
  }

  /**
   * 碎片落盘自然声学碰撞（彻底告别生硬电子滴滴声！陶瓷清脆轻磕 / 胡桃木温润闷敲 / 硅胶柔和轻落）
   */
  playTrayBounce(pan = 0, trayKind = "ceramic") {
    if (!this.enabled || !this.ctx || !this.noiseBuffer) return;

    const now = this.ctx.currentTime;
    if (now - this.lastTrayTime < 0.048) return;
    this.lastTrayTime = now;

    // 用短促带通滤波噪声模拟真实固体轻碰瞬态
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";

    const gain = this.ctx.createGain();
    let dur = 0.045;

    if (trayKind === "ceramic") {
      bp.frequency.value = 2200 + Math.random() * 900;
      bp.Q.value = 6.5;
      dur = 0.042;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.22, now + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    } else if (trayKind === "wood") {
      bp.frequency.value = 540 + Math.random() * 200;
      bp.Q.value = 4.2;
      dur = 0.055;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.26, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    } else {
      bp.frequency.value = 240 + Math.random() * 90;
      bp.Q.value = 2.0;
      dur = 0.04;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    }

    src.connect(bp);
    bp.connect(gain);
    this._connectPanned(gain, pan);
    src.start(now, Math.random() * 0.5, dur + 0.01);
  }

  /** 裱花淋酱声 */
  playDrizzle(pan = 0) {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    if (now - this.lastDrizzleTime < 0.09) return;
    this.lastDrizzleTime = now;

    const played = this._playSampleCue("slime", {
      maxDuration: 0.16,
      volume: 0.38,
      rate: 1.15 + Math.random() * 0.18,
      pan,
      lowpass: 2100
    });
    if (!played && this.noiseBuffer) {
      this._playSoftThump(0.35, pan, "slow");
    }
  }

  /** 贴装饰 / 掉落饼干弹跳气泡波普声 */
  playPop(pan = 0) {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;

    const played = this._playSampleCue("pop", {
      maxDuration: 0.22,
      volume: 0.68,
      rate: 0.94 + Math.random() * 0.22,
      pan
    });
    if (played) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = "sine";
    const startFreq = 360 + Math.random() * 110;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 1.65, now + 0.055);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(gain);
    this._connectPanned(gain, pan);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  /** 轻盈细腻的 UI 按钮触感声（不刺耳、不抢 ASMR 主角） */
  playUiTap() {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;

    const played = this._playSampleCue("pop", {
      maxDuration: 0.11,
      volume: 0.24,
      rate: 1.26 + Math.random() * 0.12,
      pan: 0,
      lowpass: 2800
    });
    if (played) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.03);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.036);
    osc.connect(gain);
    this._connectPanned(gain, 0);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  /** 温润柔和的切换 / 复原轻韵提示音（低音量暖木琴感，手机外放不刺耳） */
  playChime() {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const t = now + idx * 0.042;
      const osc = this.ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.038, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain);
      this._connectPanned(gain, 0);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  _playSoftThump(intensity, pan, feel = "slow") {
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    const baseFreq = feel === "bouncy" ? 480 : feel === "water" ? 620 : 340;
    filter.frequency.setValueAtTime(baseFreq + intensity * 260, now);
    filter.frequency.exponentialRampToValueAtTime(baseFreq * 0.65, now + 0.14);
    filter.Q.value = 1.8;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18 * intensity, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    src.connect(filter);
    filter.connect(gain);
    this._connectPanned(gain, pan);
    src.start(now, Math.random() * 0.5, 0.16);
  }

  _playSynthCrack(intensity, pan) {
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 1900;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32 * intensity, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    src.connect(hp);
    hp.connect(gain);
    this._connectPanned(gain, pan);
    src.start(now, Math.random() * 0.5, 0.075);
  }
}
