// Montaje automático de un short vertical (1080x1920) en el navegador.
// Junta imágenes (con movimiento suave de cámara), voces en orden, música de fondo,
// subtítulos grandes y un rótulo final. Graba con MediaRecorder (MP4 si el navegador
// lo permite; si no, WebM). No necesita ningún servicio externo.

const W = 1080, H = 1920, FPS = 30;
const VERDE = "#20564A", DORADO = "#DD9C44", CREMA = "#FAF7F1";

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
    v.oncanplaythrough = () => ok(v);
    v.onerror = () => ko(new Error("No se pudo cargar un clip animado"));
    v.src = url; v.load();
    setTimeout(() => (v.readyState >= 2 ? ok(v) : ko(new Error("Clip lento"))), 20000);
  });
}

async function cargarAudio(ctx, url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error("No se pudo descargar un audio");
  return await ctx.decodeAudioData(await r.arrayBuffer());
}

function partirLineas(ctx, texto, ancho) {
  const palabras = String(texto).split(/\s+/);
  const lineas = [];
  let actual = "";
  for (const p of palabras) {
    const prueba = actual ? actual + " " + p : p;
    if (ctx.measureText(prueba).width > ancho && actual) { lineas.push(actual); actual = p; }
    else actual = prueba;
  }
  if (actual) lineas.push(actual);
  return lineas;
}

function rectRedondo(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Dibuja la imagen cubriendo todo el lienzo, con zoom/desplazamiento (efecto documental)
function dibujarCubriendo(ctx, im, progreso, par) {
  const iw = im.videoWidth || im.width, ih = im.videoHeight || im.height;
  const escalaBase = Math.max(W / iw, H / ih);
  const zoom = im.videoWidth ? 1.03 : (par ? 1 + 0.12 * progreso : 1.12 - 0.12 * progreso);   // el vídeo ya trae su propio movimiento
  const s = escalaBase * zoom;
  const w = iw * s, h = ih * s;
  const despX = (par ? -1 : 1) * 40 * (progreso - 0.5);
  ctx.drawImage(im, (W - w) / 2 + despX, (H - h) / 2, w, h);
}

// Videollamada: un móvil en el centro con quien habla dentro (para los personajes que están lejos)
const TEL = { x: W * 0.17, y: H * 0.14, w: W * 0.66, h: H * 0.70, r: 70 };
const PANT = { x: TEL.x + 26, y: TEL.y + 26, w: TEL.w - 52, h: TEL.h - 52, r: 52 };
function caminoRedondo(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function dibujarEnPantalla(ctx, fuente, fw, fh) {
  ctx.save(); caminoRedondo(ctx, PANT.x, PANT.y, PANT.w, PANT.h, PANT.r); ctx.clip();
  const s = Math.max(PANT.w / fw, PANT.h / fh), w = fw * s, h = fh * s;
  ctx.drawImage(fuente, PANT.x + (PANT.w - w) / 2, PANT.y + (PANT.h - h) * 0.3, w, h);
  ctx.restore();
}
function marcoTelefono(ctx, nombre, seg) {
  ctx.save();
  // cuerpo del móvil
  ctx.shadowColor = "rgba(0,0,0,0.45)"; ctx.shadowBlur = 60; ctx.shadowOffsetY = 20;
  caminoRedondo(ctx, TEL.x, TEL.y, TEL.w, TEL.h, TEL.r); ctx.fillStyle = "#111"; ctx.fill();
  ctx.restore();
}
function rotuloLlamada(ctx, nombre, seg) {
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,0.45)"; caminoRedondo(ctx, PANT.x + 30, PANT.y + 40, PANT.w - 60, 96, 48); ctx.fill();
  ctx.fillStyle = "#3ddc84"; ctx.beginPath(); ctx.arc(PANT.x + 86, PANT.y + 88, 14, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.font = "800 40px Nunito, Arial, sans-serif"; ctx.textBaseline = "middle"; ctx.textAlign = "left";
  const mm = Math.floor(seg / 60), ss = String(Math.floor(seg % 60)).padStart(2, "0");
  ctx.fillText(`${nombre} · ${mm}:${ss}`, PANT.x + 120, PANT.y + 90);
  // botón de colgar
  ctx.fillStyle = "#e5484d"; ctx.beginPath(); ctx.arc(TEL.x + TEL.w / 2, PANT.y + PANT.h - 80, 44, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function elegirMime() {
  const opciones = [
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4;codecs=avc1,mp4a",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  return opciones.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || "";
}

/**
 * @param {object} o
 *  o.imagenes: [url]              imágenes de las escenas, en orden
 *  o.movimientos: [url|null]      (opcional) plano de vídeo con movimiento de cada escena, mismo orden
 *  o.lineas:   [{personaje, texto, url, clip?}]  audios de voz en orden (clip = vídeo del personaje hablando)
 *  o.musica:   url | null
 *  o.titulo, o.leccion, o.reto, o.serie
 *  o.archivo:  boolean (blanco y negro con grano)
 *  o.alProgreso(fraccion, texto)
 * @returns {Promise<{blob, ext, mime}>}
 */
export async function montarVideo(o) {
  const aviso = o.alProgreso || (() => {});
  const mime = elegirMime();
  if (!mime) throw new Error("Este navegador no puede grabar vídeo. Usa Google Chrome actualizado.");

  aviso(0, "Cargando voces y música…");
  const actx = new (window.AudioContext || window.webkitAudioContext)();
  await actx.resume();
  const buffers = [];
  for (const l of o.lineas) buffers.push(await cargarAudio(actx, l.url));
  const musica = o.musica ? await cargarAudio(actx, o.musica).catch(() => null) : null;

  aviso(0, "Cargando clips animados…");
  const clips = await Promise.all(o.lineas.map((l) => (l.clip ? cargarVideo(l.clip).catch(() => null) : null)));

  aviso(0, "Cargando imágenes…");
  const imagenes = [];
  const planos = [];   // vídeo con movimiento de cada escena (o null)
  for (let k = 0; k < o.imagenes.length; k++) {
    try {
      const im = await cargarImagen(o.imagenes[k]);
      let v = null;
      if (o.movimientos?.[k]) { try { v = await cargarVideo(o.movimientos[k]); v.loop = true; } catch { v = null; } }
      imagenes.push(im); planos.push(v);
    } catch { /* se salta */ }
  }
  if (planos.some(Boolean)) aviso(0, "Planos con movimiento cargados");
  // Devuelve lo que hay que pintar para la escena k: su vídeo (si está listo) o la imagen
  let planoActivo = -1;
  function fuenteEscena(k) {
    const v = planos[k];
    if (!v) return imagenes[k];
    if (planoActivo !== k) {
      planos.forEach((x, j) => { if (x && j !== k && !x.paused) x.pause(); });
      try { v.currentTime = 0; } catch { /* */ }
      v.play().catch(() => {});
      planoActivo = k;
    }
    return v.readyState >= 2 ? v : imagenes[k];
  }

  // ---- Línea de tiempo ----
  const INICIO = 0.8, PAUSA = 0.35, CIERRE = 4.5;
  let t = INICIO;
  const tramos = buffers.map((b, i) => { const ini = t; t += b.duration + PAUSA; return { ini, fin: ini + b.duration, ...o.lineas[i] }; });
  const finVoces = t;
  const total = finVoces + CIERRE;
  const durEscena = finVoces / Math.max(imagenes.length, 1);
  // Si no hay escenas propias, se muestra SIEMPRE el retrato de quien habla (antes rotaban y salía el personaje equivocado)
  const retratos = {};
  for (const [nombre, u] of Object.entries(o.retratos ?? {})) { try { retratos[nombre] = await cargarImagen(u); } catch { /* */ } }
  const norm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  function retratoDe(personaje) {
    const n = norm(personaje); if (retratos[n]) return retratos[n];
    const ult = n.split(" ").pop(); const k = Object.keys(retratos).find((x) => x.split(" ").pop() === ult);
    return k ? retratos[k] : null;
  }

  // ---- Lienzo y grabación ----
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  const destino = actx.createMediaStreamDestination();
  const flujo = canvas.captureStream(FPS);
  destino.stream.getAudioTracks().forEach((tr) => flujo.addTrack(tr));
  // Dos grabaciones a la vez: alta calidad y versión ligera (para enviar o subir rápido)
  const grabadora = new MediaRecorder(flujo, { mimeType: mime, videoBitsPerSecond: 6_000_000, audioBitsPerSecond: 160_000 });
  const trozos = [];
  grabadora.ondataavailable = (e) => e.data.size && trozos.push(e.data);
  const terminado = new Promise((ok) => (grabadora.onstop = ok));
  let ligera = null, trozosL = [], terminadoL = Promise.resolve();
  try {
    ligera = new MediaRecorder(flujo, { mimeType: mime, videoBitsPerSecond: 2_200_000, audioBitsPerSecond: 128_000 });
    ligera.ondataavailable = (e) => e.data.size && trozosL.push(e.data);
    terminadoL = new Promise((ok) => (ligera.onstop = ok));
  } catch { ligera = null; }

  // ---- Programar audio ----
  const base = actx.currentTime + 0.3;
  tramos.forEach((tr, i) => {
    const src = actx.createBufferSource();
    src.buffer = buffers[i];
    src.connect(destino);
    src.start(base + tr.ini);
  });
  if (musica) {
    const src = actx.createBufferSource();
    src.buffer = musica;
    src.loop = musica.duration < total;
    const g = actx.createGain();
    g.gain.setValueAtTime(0, base);
    g.gain.linearRampToValueAtTime(0.16, base + 1);
    g.gain.setValueAtTime(0.16, base + finVoces - 0.3);
    g.gain.linearRampToValueAtTime(0.4, base + finVoces + 0.5);
    g.gain.setValueAtTime(0.4, base + total - 1.4);
    g.gain.linearRampToValueAtTime(0, base + total);
    src.connect(g).connect(destino);
    src.start(base);
    src.stop(base + total + 0.1);
  }

  // ---- Dibujo ----
  const grano = document.createElement("canvas");
  grano.width = 270; grano.height = 480;
  const gctx = grano.getContext("2d");
  function pintarGrano() {
    const d = gctx.createImageData(grano.width, grano.height);
    for (let i = 0; i < d.data.length; i += 4) {
      const v = Math.random() * 255;
      d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 22;
    }
    gctx.putImageData(d, 0, 0);
  }

  const enLlamada = (p) => (o.llamada ?? []).some((n) => norm(p).includes(n) || n.includes(norm(p)));
  const fondoLlamada = () => retratoDe(o.receptor ?? "") ?? imagenes[0] ?? null;
  function dibujarEscenas(seg) {
    const trL = tramos.find((x) => seg >= x.ini - 0.1 && seg <= x.fin + 0.3);
    if (trL && enLlamada(trL.personaje)) {
      const bg = fondoLlamada();
      ctx.save();
      if (bg) { ctx.filter = "blur(14px) brightness(0.8)"; dibujarCubriendo(ctx, bg, 0.5, true); ctx.filter = "none"; }
      else { ctx.fillStyle = "#1f4d42"; ctx.fillRect(0, 0, W, H); }
      ctx.restore();
      marcoTelefono(ctx);
      const img = retratoDe(trL.personaje);
      if (img) dibujarEnPantalla(ctx, img, img.width, img.height);
      rotuloLlamada(ctx, trL.personaje.replace(/^mama\s+/i, "Mama "), seg - trL.ini + 7);
      return;
    }
    if (o.porPersonaje && Object.keys(retratos).length) {
      // tramo que suena (o el último que sonó) -> retrato de ese personaje
      let tr = tramos.find((x) => seg >= x.ini - 0.1 && seg <= x.fin + 0.3);
      if (!tr) tr = [...tramos].reverse().find((x) => x.ini <= seg) ?? tramos[0];
      const idx = tr ? tramos.indexOf(tr) : 0;
      // mezcla: frases pares -> retrato de quien habla; impares -> una escena distinta (si las hay)
      const img = tr && (imagenes.length && idx % 2 === 1 ? fuenteEscena(((idx - 1) / 2) % imagenes.length) : retratoDe(tr.personaje));
      if (img) {
        ctx.save();
        if (o.archivo) ctx.filter = "grayscale(1) contrast(1.15)";
        const p = Math.min(Math.max((seg - tr.ini) / Math.max(tr.fin - tr.ini, 1), 0), 1);
        dibujarCubriendo(ctx, img, p, tramos.indexOf(tr) % 2 === 0);
        ctx.restore();
        return;
      }
    }
    if (!imagenes.length) {
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, VERDE); grad.addColorStop(1, "#0f2f28");
      ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
      return;
    }
    const i = Math.min(Math.floor(seg / durEscena), imagenes.length - 1);
    const p = Math.min(Math.max((seg - i * durEscena) / durEscena, 0), 1);
    ctx.save();
    if (o.archivo) ctx.filter = "grayscale(1) contrast(1.15) brightness(" + (0.97 + Math.random() * 0.06) + ")";
    const FUNDIDO = 0.6;
    const dentro = seg - i * durEscena;
    if (i > 0 && dentro < FUNDIDO) {
      dibujarCubriendo(ctx, imagenes[i - 1], 1, (i - 1) % 2 === 0);
      ctx.globalAlpha = dentro / FUNDIDO;
    }
    dibujarCubriendo(ctx, fuenteEscena(i), p, i % 2 === 0);
    ctx.restore();
    if (o.archivo) {
      pintarGrano();
      ctx.drawImage(grano, 0, 0, W, H);
      const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75);
      v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,0.55)");
      ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    }
  }

  // Clip del personaje hablando (si esa frase está animada). Devuelve true si se ha dibujado.
  function dibujarClip(seg) {
    const i = tramos.findIndex((x) => seg >= x.ini - 0.1 && seg <= x.fin + 0.2);
    clips.forEach((v, k) => { if (v && k !== i && !v.paused) v.pause(); });
    const v = i >= 0 ? clips[i] : null;
    if (!v) return false;
    const dentro = seg - tramos[i].ini;
    if (v.paused && dentro < (v.duration || 99) - 0.1) {
      try { v.currentTime = Math.max(0, dentro); } catch { /* */ }
      v.play().catch(() => {});
    } else if (!v.paused && Math.abs(v.currentTime - dentro) > 0.12 && dentro < (v.duration || 99) - 0.2) {
      try { v.currentTime = Math.max(0, dentro); } catch { /* */ }   // la boca siempre a la par de la voz
    }
    if (v.readyState < 2) return false;
    if (enLlamada(tramos[i].personaje)) {   // habla por videollamada: el clip va dentro del móvil
      dibujarEnPantalla(ctx, v, v.videoWidth, v.videoHeight);
      rotuloLlamada(ctx, tramos[i].personaje.replace(/^mama\s+/i, "Mama "), dentro + 7);
      return true;
    }
    ctx.save();
    if (o.archivo) ctx.filter = "grayscale(1) contrast(1.15)";
    const s = Math.max(W / v.videoWidth, H / v.videoHeight);
    const w = v.videoWidth * s, h = v.videoHeight * s;
    ctx.globalAlpha = Math.min(1, (dentro + 0.1) / 0.25);
    ctx.drawImage(v, (W - w) / 2, (H - h) / 2, w, h);
    ctx.restore();
    return true;
  }

  function dibujarTitulo(seg) {
    if (seg > 3.2 || !o.titulo) return;
    const alfa = seg < 0.4 ? seg / 0.4 : seg > 2.7 ? Math.max(0, (3.2 - seg) / 0.5) : 1;
    ctx.save();
    ctx.globalAlpha = alfa;
    ctx.font = "800 72px Nunito, Arial, sans-serif";
    const lineas = partirLineas(ctx, o.titulo, W - 160);
    const alto = lineas.length * 86 + 60;
    ctx.fillStyle = "rgba(15,47,40,0.78)";
    rectRedondo(ctx, 60, 170, W - 120, alto, 36); ctx.fill();
    ctx.fillStyle = CREMA; ctx.textAlign = "center"; ctx.textBaseline = "top";
    lineas.forEach((l, k) => ctx.fillText(l, W / 2, 200 + k * 86));
    ctx.restore();
  }

  function dibujarSubtitulo(seg) {
    const tr = tramos.find((x) => seg >= x.ini - 0.05 && seg <= x.fin + 0.25);
    if (!tr) return;
    ctx.save();
    ctx.font = "800 64px Nunito, Arial, sans-serif";
    const lineas = partirLineas(ctx, tr.texto, W - 180);
    const altoLinea = 78;
    const alto = 70 + lineas.length * altoLinea + 40;
    const y = H - 330 - alto;
    ctx.fillStyle = "rgba(0,0,0,0.62)";
    rectRedondo(ctx, 50, y, W - 100, alto, 34); ctx.fill();
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.font = "800 40px Nunito, Arial, sans-serif";
    ctx.fillStyle = DORADO;
    ctx.fillText(String(tr.personaje || "").toUpperCase(), W / 2, y + 26);
    ctx.font = "800 64px Nunito, Arial, sans-serif";
    ctx.fillStyle = "#fff";
    lineas.forEach((l, k) => ctx.fillText(l, W / 2, y + 80 + k * altoLinea));
    ctx.restore();
  }

  function dibujarCierre(seg) {
    const d = seg - finVoces;
    if (d < 0) return;
    const alfa = Math.min(d / 0.6, 1);
    ctx.save();
    ctx.globalAlpha = alfa;
    ctx.fillStyle = VERDE; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.fillStyle = DORADO; ctx.font = "800 44px Nunito, Arial, sans-serif";
    ctx.fillText((o.serie || "Dos abuelos, dos mundos").toUpperCase(), W / 2, 300);
    ctx.fillStyle = CREMA; ctx.font = "800 70px Nunito, Arial, sans-serif";
    let y = 520;
    const bloques = String(o.leccion || "").split(/\s*\/\s*|\n/).filter(Boolean);
    for (const b of bloques) {
      for (const l of partirLineas(ctx, b, W - 180)) { ctx.fillText(l, W / 2, y); y += 86; }
      y += 40;
    }
    if (o.reto) {
      y += 30;
      ctx.fillStyle = DORADO; ctx.font = "800 46px Nunito, Arial, sans-serif";
      ctx.fillText(o.retoTitulo || "✨ RETO", W / 2, y); y += 70;
      ctx.fillStyle = CREMA; ctx.font = "700 52px Nunito, Arial, sans-serif";
      for (const l of partirLineas(ctx, o.reto, W - 200)) { ctx.fillText(l, W / 2, y); y += 66; }
    }
    if (o.continuara) {   // serie con trama: gancho al siguiente capítulo
      y += 60;
      ctx.fillStyle = "#ffffff"; ctx.font = "italic 800 50px Nunito, Arial, sans-serif";
      for (const l of partirLineas(ctx, o.continuara, W - 180)) { ctx.fillText(l, W / 2, Math.min(y, H - 420)); y += 64; }
    }
    ctx.fillStyle = DORADO; ctx.font = "800 54px Nunito, Arial, sans-serif";
    ctx.fillText("CuidarConSentido", W / 2, H - 260);
    ctx.restore();
  }

  try { await document.fonts.load("800 64px Nunito"); } catch { /* */ }

  grabadora.start(250);
  if (ligera) ligera.start(250);
  aviso(0, "Montando… mantén esta pestaña visible");
  await new Promise((ok) => {
    function cuadro() {
      const seg = actx.currentTime - base;
      ctx.clearRect(0, 0, W, H);
      if (seg < finVoces + 0.6) {
        dibujarEscenas(Math.max(seg, 0));
        dibujarClip(seg);
        dibujarTitulo(Math.max(seg, 0));
        dibujarSubtitulo(seg);
      }
      dibujarCierre(seg);
      aviso(Math.min(Math.max(seg / total, 0), 1), "Montando… mantén esta pestaña visible");
      if (seg >= total) return ok();
      requestAnimationFrame(cuadro);
    }
    requestAnimationFrame(cuadro);
  });
  grabadora.stop();
  if (ligera) ligera.stop();
  clips.forEach((v) => v && v.pause());
  planos.forEach((v) => v && v.pause());
  await Promise.all([terminado, terminadoL]);
  await actx.close();
  const tipo = mime.split(";")[0];

  // Solo audio (MP3): se mezcla de nuevo sin tiempo real y se codifica en el navegador
  aviso(1, "Preparando el MP3…");
  let mp3 = null;
  try { mp3 = await mezclarMp3(buffers, tramos, musica, finVoces, total); } catch (e) { console.warn("MP3", e); }

  return {
    blob: new Blob(trozos, { type: tipo }), ext: tipo.includes("mp4") ? "mp4" : "webm", mime: tipo,
    ligero: trozosL.length ? new Blob(trozosL, { type: tipo }) : null,
    mp3,
  };
}

export const LAME_URL = "https://cdn.jsdelivr.net/npm/@breezystack/lamejs@1.2.7/+esm";

async function mezclarMp3(buffers, tramos, musica, finVoces, total) {
  const SR = 44100;
  const off = new OfflineAudioContext(2, Math.ceil(SR * total), SR);
  tramos.forEach((tr, i) => {
    const src = off.createBufferSource();
    src.buffer = buffers[i];
    src.connect(off.destination);
    src.start(tr.ini);
  });
  if (musica) {
    const src = off.createBufferSource();
    src.buffer = musica;
    src.loop = musica.duration < total;
    const g = off.createGain();
    g.gain.setValueAtTime(0, 0);
    g.gain.linearRampToValueAtTime(0.16, 1);
    g.gain.setValueAtTime(0.16, finVoces - 0.3);
    g.gain.linearRampToValueAtTime(0.4, finVoces + 0.5);
    g.gain.setValueAtTime(0.4, total - 1.4);
    g.gain.linearRampToValueAtTime(0, total);
    src.connect(g).connect(off.destination);
    src.start(0);
  }
  const mezcla = await off.startRendering();
  const lame = await import(LAME_URL);
  const enc = new lame.Mp3Encoder(2, SR, 128);
  const aInt16 = (f) => { const o = new Int16Array(f.length); for (let i = 0; i < f.length; i++) { const v = Math.max(-1, Math.min(1, f[i])); o[i] = v < 0 ? v * 0x8000 : v * 0x7fff; } return o; };
  const L = aInt16(mezcla.getChannelData(0)), R = aInt16(mezcla.getChannelData(1));
  const partes = [];
  for (let i = 0; i < L.length; i += 1152) {
    const b = enc.encodeBuffer(L.subarray(i, i + 1152), R.subarray(i, i + 1152));
    if (b.length) partes.push(new Uint8Array(b));
  }
  const fin = enc.flush();
  if (fin.length) partes.push(new Uint8Array(fin));
  return new Blob(partes, { type: "audio/mpeg" });
}
