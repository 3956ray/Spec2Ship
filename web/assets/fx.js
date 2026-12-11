/*
 * Spec2Ship · Motion, Cursor Sheen & Offline SHA-256 Engine
 */
(function () {
  'use strict';

  // ==================== Pure-JS SHA-256 ====================
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbef9a3f7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  // Restore exact K[27] constant (0xbf597fc7)
  K[27] = 0xbf597fc7;

  function rotr(x, n) {
    return (x >>> n) | (x << (32 - n));
  }

  function sha256Bytes(bytes) {
    const bitLen = bytes.length * 8;
    const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
    const buf = new Uint8Array(paddedLen);
    buf.set(bytes);
    buf[bytes.length] = 0x80;
    const view = new DataView(buf.buffer);
    view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
    view.setUint32(paddedLen - 4, bitLen >>> 0, false);

    let h0 = 0x6a09e667;
    let h1 = 0xbb67ae85;
    let h2 = 0x3c6ef372;
    let h3 = 0xa54ff53a;
    let h4 = 0x510e527f;
    let h5 = 0x9b05688c;
    let h6 = 0x1f83d9ab;
    let h7 = 0x5be0cd19;

    const w = new Uint32Array(64);
    for (let offset = 0; offset < paddedLen; offset += 64) {
      for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }

      let a = h0;
      let b = h1;
      let c = h2;
      let d = h3;
      let e = h4;
      let f = h5;
      let g = h6;
      let h = h7;

      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;

        h = g;
        g = f;
        f = e;
        e = (d + t1) >>> 0;
        d = c;
        c = b;
        b = a;
        a = (t1 + t2) >>> 0;
      }

      h0 = (h0 + a) >>> 0;
      h1 = (h1 + b) >>> 0;
      h2 = (h2 + c) >>> 0;
      h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0;
      h5 = (h5 + f) >>> 0;
      h6 = (h6 + g) >>> 0;
      h7 = (h7 + h) >>> 0;
    }

    return [h0, h1, h2, h3, h4, h5, h6, h7].map((n) => n.toString(16).padStart(8, '0')).join('');
  }

  function sha256Text(text) {
    return '0x' + sha256Bytes(new TextEncoder().encode(text));
  }

  // ==================== Restrained Tactile Web Audio ====================
  let audioCtx = null;
  let soundEnabled = false;

  function ensureAudio() {
    if (!soundEnabled) return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  }

  function playTone(freq, duration, type, gainPeak, startDelay) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime + (startDelay || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak || 0.028, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.015);
  }

  function playCue(kind) {
    if (!soundEnabled) return;
    switch (kind) {
      case 'tick':
        playTone(580, 0.038, 'sine', 0.02, 0);
        break;
      case 'flip':
        playTone(340, 0.055, 'sine', 0.022, 0);
        playTone(480, 0.065, 'sine', 0.02, 0.04);
        break;
      case 'stamp':
        playTone(230, 0.06, 'triangle', 0.028, 0);
        playTone(640, 0.05, 'sine', 0.018, 0.03);
        break;
      case 'pass':
        playTone(523.25, 0.075, 'sine', 0.026, 0);
        playTone(659.25, 0.1, 'sine', 0.024, 0.065);
        break;
      case 'fail':
        playTone(240, 0.11, 'triangle', 0.026, 0);
        playTone(185, 0.15, 'triangle', 0.022, 0.08);
        break;
      default:
        break;
    }
  }

  // ==================== Cursor Sheen & Gentle 3D Tilt ====================
  function bindArtifactMotion(wrapEl, frontEl) {
    if (!wrapEl || !frontEl) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    wrapEl.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const rect = wrapEl.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 100;
      const y = ((e.clientY - rect.top) / rect.height) * 100;
      frontEl.style.setProperty('--mx', `${x.toFixed(1)}%`);
      frontEl.style.setProperty('--my', `${y.toFixed(1)}%`);
      const rx = -((y - 50) / 50) * 3.5;
      const ry = ((x - 50) / 50) * 4.5;
      wrapEl.style.transform = `perspective(1400px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
    });
    wrapEl.addEventListener('pointerleave', () => {
      wrapEl.style.transform = '';
      frontEl.style.setProperty('--mx', '50%');
      frontEl.style.setProperty('--my', '20%');
    });
  }

  // ==================== Smooth Number Morph ====================
  function animateCount(el, toValue, suffix) {
    if (!el) return;
    const end = Number(toValue) || 0;
    const suf = suffix || '';
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.textContent = `${end}${suf}`;
      return;
    }
    const prev = Number(el.dataset.numVal);
    const start = Number.isFinite(prev) ? prev : 0;
    el.dataset.numVal = String(end);
    if (start === end) {
      el.textContent = `${end}${suf}`;
      return;
    }
    const t0 = performance.now();
    const dur = 320;
    function frame(now) {
      const p = Math.min(1, (now - t0) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      const cur = Math.round(start + (end - start) * eased);
      el.textContent = `${cur}${suf}`;
      if (p < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  window.Spec2ShipFX = {
    sha256Text,
    sha256Bytes,
    playCue,
    bindArtifactMotion,
    animateCount,
    isSoundEnabled: () => soundEnabled,
    setSoundEnabled: (val) => {
      soundEnabled = Boolean(val);
      if (soundEnabled) playCue('tick');
    },
  };
})();
