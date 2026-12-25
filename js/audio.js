/**
 * 真实录制 ASMR MP3 采样 + WebAudio 双耳立体声引擎
 * 融合开源 MIT 项目 sounds/*.mp3（随机切片变调 + 温度音色联动 + 录屏音轨直出）
 */
const SAMPLE_FILES = {
  crack1: "./sounds/crack1.mp3",
  crack2: "./sounds/crack2.mp3",
  shatter: "./sounds/shatter.mp3",
  squish: "./sounds/squish.mp3",
  slime: "./sounds/slime.mp3",
  soap: "./sounds/soap.mp3",
  pop: "./sounds/pop.mp3",
  fizz: "./sounds/fizz.mp3"
};

export class SquishyAudio {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.recordDest = null;
    this.enabled = true;
    this.buffers = {};
    this.loadingPromise = null;
    this.noiseBuffer = null;
    this.lastSquishTime = 0;
    this.lastCrackTime = 0;
    this.lastShatterTime = 0;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? 1.0 : 0.0;
      this.masterGain.connect(this.ctx.destination);

      if (this.ctx.createMediaStreamDestination) {
        this.recordDest = this.ctx.createMediaStreamDestination();
        this.masterGain.connect(this.recordDest);
      }

      this._buildNoiseBuffer();
      this._preloadSamples();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.enabled ? 1.0 : 0.0, this.ctx.currentTime, 0.02);
    }
  }

  /** 提供给 recorder.js 的立体声 ASMR 音轨流 */
  getAudioStream() {
    this.unlock();
    return this.recordDest ? this.recordDest.stream : null;
  }

  _preloadSamples() {
    if (this.loadingPromise || !this.ctx) return;
    const entries = Object.entries(SAMPLE_FILES);
    this.loadingPromise = Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const res = await fetch(url);
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          this.buffers[key] = await this.ctx.decodeAudioData(arr);
        } catch {
          // 加载失败时自动降级到内置 WebAudio 合成音
        }
      })
    );
  }

  _buildNoiseBuffer() {
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 1.2;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.12) * 0.7;
    }
    this.noiseBuffer = buffer;
  }

  _connectPanned(node, pan = 0) {
    if (!this.masterGain) return;
    if (this.ctx.createStereoPanner) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.85, Math.min(0.85, pan));
      node.connect(panner);
      panner.connect(this.masterGain);
    } else {
      node.connect(this.masterGain);
    }
  }

  /** 随机切片播放真实 MP3 采样，带淡入淡出和双耳声像 */
  _playSampleSlice(key, {
    duration = 0.24,
    volume = 0.72,
    rate = 1.0,
    pan = 0,
    highpass = 0,
    lowpass = 0
  } = {}) {
    const buf = this.buffers[key];
    if (!buf || !this.ctx) return false;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = Math.max(0.55, Math.min(1.85, rate));

    const maxStart = Math.max(0.01, buf.duration - duration - 0.05);
    const offset = Math.random() * maxStart;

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

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.014);
    gain.gain.setValueAtTime(volume * 0.9, now + Math.max(0.03, duration * 0.65));
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    tail.connect(gain);
    this._connectPanned(gain, pan);

    src.start(now, offset, duration + 0.03);
    return true;
  }

  _tempRateShift(tempMode = "room") {
    if (tempMode === "cold") return 1.16;
    if (tempMode === "warm") return 0.88;
    return 1.0;
  }

  /** 软体戳/揉捏真实 ASMR 采样 */
  playSquish(intensity = 0.7, pan = 0, { tempMode = "room", material = "jelly" } = {}) {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    if (now - this.lastSquishTime < 0.075) return;
    this.lastSquishTime = now;

    const key = material === "jelly" || material === "crystal"
      ? (Math.random() < 0.55 ? "slime" : "squish")
      : "squish";

    const rate = (0.9 + Math.random() * 0.24) * this._tempRateShift(tempMode);
    const played = this._playSampleSlice(key, {
      duration: 0.22 + intensity * 0.14,
      volume: Math.min(0.85, 0.35 + intensity * 0.45),
      rate,
      pan,
      lowpass: tempMode === "warm" ? 2600 : 0
    });

    if (!played && this.noiseBuffer) {
      this._playSynthSquish(intensity, pan);
    }
  }

  /** 脆皮壳咔嚓碎裂声（真实 crack1/crack2 采样） */
  playCrack(intensity = 0.88, pan = 0, tempMode = "room") {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    if (now - this.lastCrackTime < 0.05) return;
    this.lastCrackTime = now;

    const key = Math.random() < 0.5 ? "crack1" : "crack2";
    const rate = (0.92 + Math.random() * 0.22) * this._tempRateShift(tempMode);
    const played = this._playSampleSlice(key, {
      duration: 0.26 + Math.random() * 0.12,
      volume: Math.min(0.95, 0.52 + intensity * 0.4),
      rate,
      pan,
      highpass: tempMode === "cold" ? 900 : 350
    });

    if (!played && this.noiseBuffer) {
      this._playSynthCrack(intensity, pan);
    }
  }

  /** 剥壳手势撕脆声 */
  playPeel(pan = 0, tempMode = "room") {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;

    const rate = (0.95 + Math.random() * 0.22) * this._tempRateShift(tempMode);
    const key = Math.random() < 0.6 ? "soap" : "crack2";
    const played = this._playSampleSlice(key, {
      duration: 0.22,
      volume: 0.72,
      rate,
      pan,
      highpass: 600
    });
    if (!played) this.playCrack(0.75, pan, tempMode);
  }

  /** 掉落碎片二次碾碎成蜡渣（真实 shatter 采样） */
  playShatter(pan = 0, tempMode = "room") {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    if (now - this.lastShatterTime < 0.045) return;
    this.lastShatterTime = now;

    const rate = (0.95 + Math.random() * 0.28) * this._tempRateShift(tempMode);
    const played = this._playSampleSlice("shatter", {
      duration: 0.24,
      volume: 0.82,
      rate,
      pan,
      highpass: tempMode === "cold" ? 1200 : 500
    });
    if (!played) this._playSynthCrack(0.85, pan);
  }

  /** 碎片落盘碰撞声（随陶瓷/胡桃木/硅胶垫变音色） */
  playTrayBounce(pan = 0, trayKind = "ceramic") {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    if (trayKind === "ceramic") {
      osc.type = "triangle";
      const f = 1400 + Math.random() * 600;
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.62, now + 0.045);
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    } else if (trayKind === "wood") {
      osc.type = "sine";
      const f = 420 + Math.random() * 160;
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.55, now + 0.055);
      gain.gain.setValueAtTime(0.065, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    } else {
      osc.type = "sine";
      const f = 180 + Math.random() * 70;
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.6, now + 0.04);
      gain.gain.setValueAtTime(0.03, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    }

    osc.connect(gain);
    this._connectPanned(gain, pan);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  /** 裱花淋酱声 */
  playDrizzle(pan = 0) {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    if (now - this.lastSquishTime < 0.085) return;
    this.lastSquishTime = now;

    const played = this._playSampleSlice("slime", {
      duration: 0.14,
      volume: 0.28,
      rate: 1.15 + Math.random() * 0.2,
      pan,
      lowpass: 1800
    });
    if (!played && this.noiseBuffer) {
      this._playSynthSquish(0.35, pan);
    }
  }

  /** 贴装饰 / 气泡波普声 */
  playPop(pan = 0) {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;

    const played = this._playSampleSlice("pop", {
      duration: 0.16,
      volume: 0.52,
      rate: 0.96 + Math.random() * 0.25,
      pan
    });
    if (played) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = "triangle";
    const startFreq = 420 + Math.random() * 140;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 1.75, now + 0.065);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(gain);
    this._connectPanned(gain, pan);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  /** 切换 / 裹壳轻脆提示音 */
  playChime() {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const t = now + idx * 0.045;
      const osc = this.ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.055, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
      osc.connect(gain);
      this._connectPanned(gain, 0);
      osc.start(t);
      osc.stop(t + 0.18);
    });
  }

  _playSynthSquish(intensity, pan) {
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(340 + intensity * 380, now);
    filter.Q.value = 2.2;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18 * intensity, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(filter);
    filter.connect(gain);
    this._connectPanned(gain, pan);
    src.start(now, Math.random() * 0.6, 0.17);
  }

  _playSynthCrack(intensity, pan) {
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 2400;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32 * intensity, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    src.connect(hp);
    hp.connect(gain);
    this._connectPanned(gain, pan);
    src.start(now, Math.random() * 0.6, 0.07);
  }
}
