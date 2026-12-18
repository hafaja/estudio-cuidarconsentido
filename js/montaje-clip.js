// Montaje de videoclips y reels con material real (vídeos y fotos) en el navegador.
// Detecta el ritmo de la canción y corta los planos en los golpes de la música.
// Graba con MediaRecorder (MP4 si el navegador lo permite) en alta calidad y versión ligera.

const FPS = 30;
const DORADO = "#DD9C44";

function cargarImagen(url) {
  return new Promise((ok, ko) => {
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => ok(im);
    im.onerror = () => ko(new Error("No se pudo cargar una imagen"));
    im.src = url;
  });
}
function cargarVideo(url) {
  return new Promise((ok, ko) => {
    const v = document.createElement("video");
    v.crossOrigin = "anonymous"; v.muted = true; v.playsInline = true; v.preload = "auto";
    let listo = false;
    v.oncanplay = () => { if (!listo) { listo = true; ok(v); } };
    v.onerror = () => ko(new Error("No se pudo cargar un vídeo"));
    v.src = url; v.load();
    setTimeout(() => { if (!listo) (v.readyState >= 2 ? ok(v) : ko(new Error("Vídeo lento"))); }, 30000);
  });
}
function elegirMime() {
  const opciones = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1,mp4a", "video/mp4",
    "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  return opciones.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || "";
}
function partirLineas(ctx, texto, ancho) {
  const palabras = String(texto).split(/\s+/); const lineas = []; let actual = "";
  for (const p of palabras) {
    const prueba = actual ? actual + " " + p : p;
    if (ctx.measureText(prueba).width > ancho && actual) { lineas.push(actual); actual = p; } else actual = prueba;
  }
  if (actual) lineas.push(actual);
  return lineas;
}

// ---------- Ritmo ----------
// Envolvente de golpes (graves) + autocorrelación para el tempo + fase de los golpes.
export function detectarGolpes(buffer, desde = 0, hasta = buffer.duration) {
  const sr = buffer.sampleRate, HOP = 512;
  const n = buffer.length;
  const a = buffer.getChannelData(0), b = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : a;
  const alfa = 1 - Math.exp(-2 * Math.PI * 160 / sr); // paso bajo ~160 Hz: bombo y bajo
  let lp = 0;
  const nh = Math.floor(n / HOP);
  const energia = new Float32Array(nh);
  for (let h = 0; h < nh; h++) {
    let e = 0;
    for (let i = h * HOP, f = i + HOP; i < f; i++) { lp += alfa * ((a[i] + b[i]) * 0.5 - lp); e += lp * lp; }
    energia[h] = Math.sqrt(e / HOP);
  }
  const onset = new Float32Array(nh);
  for (let h = 1; h < nh; h++) onset[h] = Math.max(0, energia[h] - energia[h - 1]);
  const hps = sr / HOP; // golpes de análisis por segundo
  const h0 = Math.floor(desde * hps), h1 = Math.min(nh, Math.floor(hasta * hps));
  let mejor = { lag: Math.round(hps * 0.5), v: -1, bpm: 120 };
  for (let bpm = 70; bpm <= 180; bpm += 0.5) {
    const lag = hps * 60 / bpm;
    let v = 0;
    for (let h = h0; h + Math.ceil(lag) < h1; h++) v += onset[h] * onset[Math.round(h + lag)];
    v *= 1 + 0.15 * Math.exp(-((bpm - 110) ** 2) / (2 * 25 ** 2)); // ligera preferencia por tempos habituales
    if (v > mejor.v) mejor = { lag, v, bpm };
  }
  let fase = 0, mv = -1;
  for (let f = 0; f < mejor.lag; f++) {
    let v = 0;
    for (let h = h0 + f; h < h1; h += mejor.lag) v += onset[Math.round(h)] || 0;
    if (v > mv) { mv = v; fase = f; }
  }
  const periodo = mejor.lag / hps;
  const golpes = [];
  for (let t = (h0 + fase) / hps; t < hasta; t += periodo) if (t >= desde) golpes.push(t);
  return { bpm: Math.round(mejor.bpm), periodo, golpes };
}

/**
 * @param {object} o
 *  o.cancion: url (MP3/WAV/M4A o MP4: se usa su audio)
 *  o.material: [{url, tipo:'video'|'imagen'}] en orden
 *  o.letra: texto con líneas «m:ss texto | traducción»
 *  o.titulo, o.artista, o.cierre
 *  o.orientacion: 'vertical'|'horizontal'
 *  o.ritmo: 'energico'|'suave'
 *  o.inicio, o.duracion (segundos; duracion vacío = hasta el final)
 *  o.alProgreso(fraccion, texto)
 */
export async function montarVideoclip(o) {
  const aviso = o.alProgreso || (() => {});
  const mime = elegirMime();
  if (!mime) throw new Error("Este navegador no puede grabar vídeo. Usa Google Chrome actualizado.");
  const vertical = o.orientacion !== "horizontal";
  const W = vertical ? 1080 : 1920, H = vertical ? 1920 : 1080;

  aviso(0, "Cargando la canción…");
  const actx = new (window.AudioContext || window.webkitAudioContext)();
  await actx.resume();
  const r = await fetch(o.cancion);
  if (!r.ok) throw new Error("No se pudo descargar la canción");
  let cancion;
  try { cancion = await actx.decodeAudioData(await r.arrayBuffer()); }
  catch { throw new Error("No se pudo leer el audio de la canción (prueba con MP3 o MP4)"); }
  const inicio = Math.max(0, Math.min(Number(o.inicio) || 0, cancion.duration - 5));
  const total = Math.min(Number(o.duracion) > 0 ? Number(o.duracion) : cancion.duration - inicio, cancion.duration - inicio);

  aviso(0, "Buscando el ritmo…");
  const { bpm, periodo, golpes } = detectarGolpes(cancion, inicio, inicio + total);
  const objetivo = o.ritmo === "suave" ? 4 : 1.8; // segundos por plano aprox.
  const cada = Math.max(1, Math.round(objetivo / periodo));
  const cortes = [0];
  for (let i = cada; i < golpes.length; i += cada) {
    const t = golpes[i] - inicio;
    if (t - cortes[cortes.length - 1] > 0.8 && total - t > 0.8) cortes.push(t);
  }

  aviso(0, "Cargando tu material…");
  const fuentes = [];
  for (const m of o.material) {
    try {
      if (m.tipo === "video") { const v = await cargarVideo(m.url); fuentes.push({ tipo: "video", el: v, dur: v.duration || 5 }); }
      else fuentes.push({ tipo: "imagen", el: await cargarImagen(m.url) });
    } catch { /* se salta */ }
  }
  if (!fuentes.length) throw new Error("No se pudo cargar ningún vídeo ni foto");

  // Planos: se reparten los clips en orden, sin repetir el mismo dos veces seguidas
  const planos = cortes.map((ini, k) => {
    const fin = k + 1 < cortes.length ? cortes[k + 1] : total;
    let idx = k % fuentes.length;
    if (fuentes.length > 1 && k > 0 && idx === (k - 1) % fuentes.length) idx = (idx + 1) % fuentes.length;
    const f = fuentes[idx];
    const largo = fin - ini;
    const off = f.tipo === "video" && f.dur > largo + 0.5 ? Math.random() * (f.dur - largo - 0.3) : 0;
    return { ini, fin, f, off, preparado: false };
  });

  // Letra: «m:ss texto | traducción»
  const letra = String(o.letra || "").split(/\r?\n/).map((l) => {
    const m = l.match(/^\s*\[?(\d+):(\d{1,2}(?:\.\d+)?)\]?\s*(.*)$/);
    if (!m) return null;
    const [txt, trad] = m[3].split("|").map((s) => s.trim());
    return { t: Number(m[1]) * 60 + Number(m[2]) - inicio, txt, trad };
  }).filter((x) => x && x.txt).sort((a, b) => a.t - b.t);

  // ---- Lienzo y grabación ----
  const canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  const destino = actx.createMediaStreamDestination();
  const flujo = canvas.captureStream(FPS);
  destino.stream.getAudioTracks().forEach((tr) => flujo.addTrack(tr));
  const grabadora = new MediaRecorder(flujo, { mimeType: mime, videoBitsPerSecond: vertical ? 8_000_000 : 9_000_000, audioBitsPerSecond: 192_000 });
  const trozos = []; grabadora.ondataavailable = (e) => e.data.size && trozos.push(e.data);
  const terminado = new Promise((ok) => (grabadora.onstop = ok));
  let ligera = null; const trozosL = []; let terminadoL = Promise.resolve();
  try {
    ligera = new MediaRecorder(flujo, { mimeType: mime, videoBitsPerSecond: 2_500_000, audioBitsPerSecond: 128_000 });
    ligera.ondataavailable = (e) => e.data.size && trozosL.push(e.data);
    terminadoL = new Promise((ok) => (ligera.onstop = ok));
  } catch { ligera = null; }

  const base = actx.currentTime + 0.4;
  const src = actx.createBufferSource(); src.buffer = cancion;
  const g = actx.createGain();
  g.gain.setValueAtTime(0, base); g.gain.linearRampToValueAtTime(1, base + 0.4);
  g.gain.setValueAtTime(1, base + total - 1.8); g.gain.linearRampToValueAtTime(0, base + total);
  src.connect(g).connect(destino);
  src.start(base, inicio, total + 0.05);

  function cubrir(el, ew, eh, escala = 1, dx = 0) {
    const s = Math.max(W / ew, H / eh) * escala;
    const w = ew * s, h = eh * s;
    ctx.drawImage(el, (W - w) / 2 + dx, (H - h) / 2, w, h);
  }
  function dibujarPlano(seg) {
    const k = planos.findIndex((p) => seg >= p.ini && seg < p.fin);
    const p = planos[k >= 0 ? k : planos.length - 1];
    const dentro = seg - p.ini, prog = Math.min(dentro / (p.fin - p.ini), 1);
    // Preparar el siguiente plano un poco antes del corte
    const sig = planos[k + 1];
    if (sig && sig.f.tipo === "video" && !sig.preparado && sig.f !== p.f && sig.ini - seg < 0.6) {
      try { sig.f.el.pause(); sig.f.el.currentTime = sig.off; } catch { /* */ } sig.preparado = true;
    }
    for (const q of planos) if (q !== p && q.f.tipo === "video" && q.f !== p.f && q.f !== sig?.f && !q.f.el.paused) q.f.el.pause();
    const punch = o.ritmo === "suave" ? 1 : 1 + 0.07 * Math.max(0, 1 - dentro / 0.3);
    ctx.save();
    ctx.filter = "contrast(1.08) saturate(1.15)";
    if (p.f.tipo === "video") {
      const v = p.f.el;
      if (v.paused) { if (!p.preparado) { try { v.currentTime = p.off; } catch { /* */ } p.preparado = true; } v.play().catch(() => {}); }
      if (v.readyState >= 2) cubrir(v, v.videoWidth, v.videoHeight, punch);
    } else {
      const im = p.f.el;
      cubrir(im, im.width, im.height, (1.04 + 0.1 * prog) * punch, (k % 2 ? -1 : 1) * 30 * (prog - 0.5));
    }
    ctx.restore();
    if (o.ritmo !== "suave" && dentro < 0.12 && k > 0) { ctx.fillStyle = `rgba(255,255,255,${0.28 * (1 - dentro / 0.12)})`; ctx.fillRect(0, 0, W, H); }
  }
  function sombraTexto() { ctx.shadowColor = "rgba(0,0,0,0.7)"; ctx.shadowBlur = 18; ctx.shadowOffsetY = 3; }
  function dibujarTitulo(seg) {
    if (seg > 3.6 || !(o.artista || o.titulo)) return;
    const alfa = seg < 0.5 ? seg / 0.5 : seg > 3 ? Math.max(0, (3.6 - seg) / 0.6) : 1;
    ctx.save(); ctx.globalAlpha = alfa; sombraTexto(); ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const y = vertical ? H * 0.42 : H * 0.45;
    ctx.fillStyle = "#fff"; ctx.font = `900 ${vertical ? 120 : 130}px Nunito, Arial, sans-serif`;
    ctx.fillText(String(o.artista || "").toUpperCase(), W / 2, y);
    if (o.titulo) { ctx.fillStyle = DORADO; ctx.font = `800 ${vertical ? 66 : 70}px Nunito, Arial, sans-serif`; ctx.fillText(o.titulo, W / 2, y + (vertical ? 120 : 125)); }
    ctx.restore();
  }
  function dibujarLetra(seg) {
    if (!letra.length || seg > total - 3.2) return;
    let i = -1;
    for (let k = 0; k < letra.length; k++) if (letra[k].t <= seg) i = k;
    if (i < 0) return;
    const l = letra[i], hastaT = letra[i + 1]?.t ?? l.t + 6;
    if (seg > Math.min(hastaT, l.t + 7)) return;
    const alfa = Math.min(1, (seg - l.t) / 0.2);
    ctx.save(); ctx.globalAlpha = alfa; sombraTexto(); ctx.textAlign = "center"; ctx.textBaseline = "top";
    const ancho = W - (vertical ? 140 : 400);
    let y = vertical ? H - 520 : H - 260;
    ctx.fillStyle = "#fff"; ctx.font = `800 ${vertical ? 66 : 58}px Nunito, Arial, sans-serif`;
    for (const t of partirLineas(ctx, l.txt, ancho)) { ctx.fillText(t, W / 2, y); y += vertical ? 80 : 70; }
    if (l.trad) {
      ctx.fillStyle = DORADO; ctx.font = `700 ${vertical ? 48 : 42}px Nunito, Arial, sans-serif`;
      for (const t of partirLineas(ctx, l.trad, ancho)) { ctx.fillText(t, W / 2, y + 6); y += vertical ? 58 : 52; }
    }
    ctx.restore();
  }
  function dibujarCierre(seg) {
    const d = seg - (total - 3.2);
    if (d < 0 || !(o.cierre || o.artista)) return;
    ctx.save(); ctx.globalAlpha = Math.min(1, d / 0.6) * 0.75; ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = Math.min(1, d / 0.6); sombraTexto(); ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = "#fff"; ctx.font = `900 ${vertical ? 110 : 120}px Nunito, Arial, sans-serif`;
    ctx.fillText(String(o.artista || "").toUpperCase(), W / 2, H / 2 - 60);
    if (o.cierre) {
      ctx.fillStyle = DORADO; ctx.font = `800 ${vertical ? 56 : 60}px Nunito, Arial, sans-serif`;
      partirLineas(ctx, o.cierre, W - 160).forEach((t, n) => ctx.fillText(t, W / 2, H / 2 + 60 + n * 70));
    }
    ctx.restore();
  }

  try { await document.fonts.load("900 100px Nunito"); } catch { /* */ }
  grabadora.start(250); if (ligera) ligera.start(250);
  const msg = `Montando (${bpm} BPM, ${planos.length} planos)… mantén esta pestaña visible`;
  await new Promise((ok) => {
    function cuadro() {
      const seg = actx.currentTime - base;
      ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
      dibujarPlano(Math.max(seg, 0));
      dibujarTitulo(Math.max(seg, 0));
      dibujarLetra(seg);
      dibujarCierre(seg);
      aviso(Math.min(Math.max(seg / total, 0), 1), msg);
      if (seg >= total) return ok();
      requestAnimationFrame(cuadro);
    }
    requestAnimationFrame(cuadro);
  });
  grabadora.stop(); if (ligera) ligera.stop();
  fuentes.forEach((f) => f.tipo === "video" && f.el.pause());
  await Promise.all([terminado, terminadoL]);
  await actx.close();
  const tipo = mime.split(";")[0];
  return {
    blob: new Blob(trozos, { type: tipo }), ext: tipo.includes("mp4") ? "mp4" : "webm", mime: tipo,
    ligero: trozosL.length ? new Blob(trozosL, { type: tipo }) : null, bpm, planos: planos.length,
  };
}
