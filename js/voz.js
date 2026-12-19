// Efectos de voz y mezcla de pistas en el navegador (sin coste): doblaje/coros,
// eco, reverberación, voz de radio y mezcla de varias pistas. Exporta a MP3.
import { LAME_URL } from "./montaje.js";

const SR = 44100;

export async function decodificar(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error("No se pudo descargar el audio");
  const ctx = new OfflineAudioContext(2, SR, SR);
  try { return await ctx.decodeAudioData(await r.arrayBuffer()); }
  catch { throw new Error("No se pudo leer el audio (prueba con MP3, WAV o MP4)"); }
}

function impulso(ctx, segundos = 2.2, caida = 3) {
  const n = Math.floor(SR * segundos), b = ctx.createBuffer(2, n, SR);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, caida);
  }
  return b;
}

// Copia de la voz con un retardo que «respira» (como otra persona cantando a la vez)
function copiaDoblada(ctx, src, retardo, prof, frec, pan, vol, salida) {
  const d = ctx.createDelay(0.1); d.delayTime.value = retardo;
  const lfo = ctx.createOscillator(); lfo.frequency.value = frec;
  const lg = ctx.createGain(); lg.gain.value = prof;
  lfo.connect(lg).connect(d.delayTime); lfo.start(0);
  const p = ctx.createStereoPanner(); p.pan.value = pan;
  const g = ctx.createGain(); g.gain.value = vol;
  src.connect(d).connect(p).connect(g).connect(salida);
}

/** efecto: 'doblar' | 'coro' | 'eco' | 'reverb' | 'radio' */
export async function aplicarEfecto(buffer, efecto) {
  const cola = efecto === "eco" || efecto === "reverb" ? 2.5 : 0.2;
  const ctx = new OfflineAudioContext(2, Math.ceil((buffer.duration + cola) * SR), SR);
  const src = ctx.createBufferSource(); src.buffer = buffer;
  const salida = ctx.createDynamicsCompressor();
  salida.threshold.value = -6; salida.ratio.value = 4; salida.connect(ctx.destination);
  const seco = ctx.createGain(); src.connect(seco).connect(salida);
  if (efecto === "doblar") {
    seco.gain.value = 0.8;
    copiaDoblada(ctx, src, 0.022, 0.003, 0.31, -0.65, 0.55, salida);
    copiaDoblada(ctx, src, 0.031, 0.004, 0.23, 0.65, 0.55, salida);
  } else if (efecto === "coro") {
    seco.gain.value = 0.7;
    [[0.018, -0.8, 0.37], [0.027, -0.35, 0.29], [0.035, 0.35, 0.41], [0.044, 0.8, 0.33]]
      .forEach(([r, p, f]) => copiaDoblada(ctx, src, r, 0.005, f, p, 0.4, salida));
    const v = ctx.createConvolver(); v.buffer = impulso(ctx, 1.6, 3.5);
    const vg = ctx.createGain(); vg.gain.value = 0.18; src.connect(v).connect(vg).connect(salida);
  } else if (efecto === "eco") {
    seco.gain.value = 0.9;
    const d = ctx.createDelay(1); d.delayTime.value = 0.33;
    const fb = ctx.createGain(); fb.gain.value = 0.35;
    const wet = ctx.createGain(); wet.gain.value = 0.35;
    src.connect(d); d.connect(fb).connect(d); d.connect(wet).connect(salida);
  } else if (efecto === "reverb") {
    seco.gain.value = 0.85;
    const v = ctx.createConvolver(); v.buffer = impulso(ctx, 2.4, 2.8);
    const vg = ctx.createGain(); vg.gain.value = 0.32; src.connect(v).connect(vg).connect(salida);
  } else if (efecto === "radio") {
    src.disconnect();
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 450;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 3200;
    const sat = ctx.createWaveShaper();
    const curva = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curva[i] = Math.tanh(2.2 * x); }
    sat.curve = curva;
    const g = ctx.createGain(); g.gain.value = 0.8;
    src.connect(hp).connect(lp).connect(sat).connect(g).connect(salida);
  }
  src.start(0);
  return await ctx.startRendering();
}

/** pistas: [{buffer, volumen (0-1.5), desde (s)}] */
export async function mezclar(pistas) {
  const fin = Math.max(...pistas.map((p) => (p.desde || 0) + p.buffer.duration));
  const ctx = new OfflineAudioContext(2, Math.ceil(fin * SR), SR);
  const lim = ctx.createDynamicsCompressor();
  lim.threshold.value = -3; lim.ratio.value = 12; lim.attack.value = 0.003; lim.release.value = 0.15;
  lim.connect(ctx.destination);
  for (const p of pistas) {
    const s = ctx.createBufferSource(); s.buffer = p.buffer;
    const g = ctx.createGain(); g.gain.value = p.volumen ?? 1;
    s.connect(g).connect(lim); s.start(Math.max(0, p.desde || 0));
  }
  return await ctx.startRendering();
}

export async function aMp3(buffer, kbps = 192) {
  const lame = await import(LAME_URL);
  const enc = new lame.Mp3Encoder(2, buffer.sampleRate, kbps);
  const conv = (f) => { const o = new Int16Array(f.length); for (let i = 0; i < f.length; i++) { const v = Math.max(-1, Math.min(1, f[i])); o[i] = v < 0 ? v * 0x8000 : v * 0x7fff; } return o; };
  const L = conv(buffer.getChannelData(0)), R = conv(buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : buffer.getChannelData(0));
  const partes = [];
  for (let i = 0; i < L.length; i += 1152) { const b = enc.encodeBuffer(L.subarray(i, i + 1152), R.subarray(i, i + 1152)); if (b.length) partes.push(new Uint8Array(b)); }
  const f = enc.flush(); if (f.length) partes.push(new Uint8Array(f));
  return new Blob(partes, { type: "audio/mpeg" });
}
