// Edge Function: fal
// Acciones (todas con el usuario conectado):
//   { accion: "escenas", episodio_id }   -> crea 3-5 imágenes 9:16 de las escenas (Nano Banana, con las fotos de los personajes de referencia)
//   { accion: "mover_escenas", episodio_id } -> da movimiento real (5 s) a cada imagen de escena (Kling 2.5 Turbo Pro)
//   { accion: "animar",  episodio_id }   -> envía los momentos clave a animar (Kling AI Avatar: la boca se mueve con la voz)
//   { accion: "estado",  episodio_id }   -> recoge los clips terminados y los guarda en el Storage
// Secreto necesario: FAL_KEY
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
// Dos niveles de calidad. «pro» = acabado de estudio profesional (más caro).
const MODELOS = {
  estandar: { imagen: "fal-ai/nano-banana/edit", avatar: "fal-ai/kling-video/ai-avatar/v2/standard", maxSeg: 18 },
  pro: { imagen: "fal-ai/nano-banana-pro/edit", avatar: "fal-ai/kling-video/ai-avatar/v2/pro", maxSeg: 30 },
};
const MODELO_MOVIMIENTO = "fal-ai/kling-video/v2.5-turbo/pro/image-to-video"; // da vida a las escenas (5 s)

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}
const normal = (s: string) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Solo POST" }, 405);

  const falKey = Deno.env.get("FAL_KEY");
  if (!falKey) return json({ error: "Falta el secreto FAL_KEY en Supabase (Edge Functions > Secrets)" }, 500);

  const auth = req.headers.get("Authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "No autorizado" }, 401);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
  });
  const { data: u, error: eU } = await db.auth.getUser(token);
  if (eU || !u?.user) return json({ error: "No autorizado" }, 401);
  const { data: ok } = await db.rpc("estudio_es_autorizado");
  if (!ok) return json({ error: "Este usuario no tiene acceso al Estudio" }, 403);
  const owner = u.user.id;

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* */ }
  // ---------------- IMAGEN LIBRE (Sala de producción) ----------------
  if (body.accion === "imagen") {
    const prompt = String(body.prompt ?? "").trim().slice(0, 1500);
    const proyectoId = String(body.proyecto_id ?? "");
    if (!prompt) return json({ error: "Describe la imagen" }, 400);
    const { data: proy } = await db.from("estudio_proyectos").select("id").eq("id", proyectoId).maybeSingle();
    if (!proy) return json({ error: "Proyecto no encontrado" }, 404);
    const formato = String(body.formato ?? "9:16");
    // Con fotos de referencia: Nano Banana Pro (mismas caras y ropa). Solo URLs https.
    const pedidas = (Array.isArray(body.referencias) ? body.referencias : []).map(String).filter((u) => /^https:\/\//.test(u)).slice(0, 3);
    // Se descargan aquí y se envían dentro de la petición: así funciona aunque la foto sea privada,
    // y si alguna no existe (p. ej. aún no subida a GitHub) se avisa con claridad.
    const refs: string[] = []; const fallidas: string[] = [];
    for (const u of pedidas) {
      try {
        const rr = await fetch(u);
        if (!rr.ok) throw new Error(String(rr.status));
        const tipo = rr.headers.get("content-type") ?? "image/jpeg";
        if (!tipo.startsWith("image/")) throw new Error("no es imagen");
        const b = new Uint8Array(await rr.arrayBuffer());
        let bin = ""; for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000));
        refs.push(`data:${tipo};base64,${btoa(bin)}`);
      } catch { fallidas.push(decodeURIComponent(u.split("?")[0].split("/").pop() ?? u)); }
    }
    if (pedidas.length && !refs.length) return json({ error: `No se pudieron leer las fotos de referencia (${fallidas.join(", ")}). Si son del Banco, primero súbelas a la carpeta imagenes/ de GitHub; o elige fotos del material del proyecto.` }, 400);
    const r = refs.length
      ? await fetch("https://fal.run/fal-ai/nano-banana-pro/edit", {
          method: "POST", headers: { Authorization: `Key ${falKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: prompt + " The people must look exactly like the people in the reference photos (same face, skin tone, hair and clothing). Photorealistic, professional cinematography. No text, no letters, no logos, no watermarks.",
            image_urls: refs, num_images: 1, aspect_ratio: formato, output_format: "jpeg", resolution: "2K" }),
        })
      : await fetch("https://fal.run/fal-ai/nano-banana", {
          method: "POST", headers: { Authorization: `Key ${falKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: prompt + " No text, no letters, no logos, no watermarks.", num_images: 1, aspect_ratio: formato, output_format: "jpeg" }),
        });
    if (!r.ok) { const t = await r.text(); console.error("fal imagen", r.status, t); return json({ error: `fal.ai (${r.status}): ${t.slice(0, 200)}` }, 502); }
    const d = await r.json();
    const url = d.images?.[0]?.url;
    if (!url) return json({ error: "fal.ai no devolvió imagen" }, 502);
    const img = await fetch(url);
    const bytes = new Uint8Array(await img.arrayBuffer());
    const ruta = `${owner}/proyectos/${proy.id}/${Date.now()}-ia.jpg`;
    const { error: eS } = await db.storage.from("estudio").upload(ruta, bytes, { contentType: "image/jpeg" });
    if (eS) return json({ error: "Storage: " + eS.message }, 500);
    const { data: m, error: eI } = await db.from("estudio_material")
      .insert({ proyecto_id: proy.id, tipo: "imagen", titulo: ("IA · " + prompt).slice(0, 100), archivo_path: ruta, notas: "Imagen creada con IA: " + prompt })
      .select().single();
    if (eI) return json({ error: eI.message }, 500);
    return json({ ok: true, material: m, avisos: fallidas });
  }

  // ---------------- MEJORAR NITIDEZ / QUITAR FONDO de un vídeo del material ----------------
  if (body.accion === "mejorar_video" || body.accion === "quitar_fondo") {
    const { data: m } = await db.from("estudio_material").select("*").eq("id", String(body.material_id ?? "")).maybeSingle();
    if (!m || m.tipo !== "video" || !m.archivo_path) return json({ error: "Elige un vídeo del material" }, 400);
    const { data: firm } = await db.storage.from("estudio").createSignedUrl(m.archivo_path, 6 * 3600);
    if (!firm?.signedUrl) return json({ error: "No se pudo leer el vídeo" }, 500);
    const nitidez = body.accion === "mejorar_video";
    const modelo = nitidez ? "fal-ai/video-upscaler" : "fal-ai/ben/v2/video";
    const entrada = nitidez ? { video_url: firm.signedUrl, scale: 2 } : { video_url: firm.signedUrl, background_color: [0, 255, 0], output_format: "mp4" };
    const r = await fetch(`https://queue.fal.run/${modelo}`, { method: "POST", headers: { Authorization: `Key ${falKey}`, "Content-Type": "application/json" }, body: JSON.stringify(entrada) });
    if (!r.ok) { const t = await r.text(); console.error("fal", modelo, r.status, t); return json({ error: (r.status === 401 || r.status === 403) ? "La clave FAL_KEY no es válida o no tiene saldo" : `fal.ai (${r.status}): ${t.slice(0, 200)}` }, 502); }
    const d = await r.json();
    const { data: nuevo, error: eI } = await db.from("estudio_material").insert({
      proyecto_id: m.proyecto_id, tipo: "video", titulo: ((nitidez ? "✨ Nítido · " : "✂️ Sin fondo · ") + (m.titulo ?? "")).slice(0, 100),
      archivo_path: null, duracion_s: m.duracion_s, estado: "pendiente", origen_id: m.id,
      notas: nitidez ? "Vídeo mejorado con Real-ESRGAN (x2)" : "Persona recortada sobre fondo verde (para croma)",
      peticion: { modelo, status_url: d.status_url, response_url: d.response_url, enviado: new Date().toISOString() },
    }).select().single();
    if (eI) return json({ error: eI.message }, 500);
    return json({ ok: true, material: nuevo });
  }
  // ---------------- DAR MOVIMIENTO A UNA FOTO del material (vídeo de 5 s) ----------------
  if (body.accion === "mover_imagen") {
    const { data: m } = await db.from("estudio_material").select("*").eq("id", String(body.material_id ?? "")).maybeSingle();
    if (!m || m.tipo !== "imagen" || !m.archivo_path) return json({ error: "Elige una foto del material" }, 400);
    const { data: firm } = await db.storage.from("estudio").createSignedUrl(m.archivo_path, 6 * 3600);
    if (!firm?.signedUrl) return json({ error: "No se pudo leer la foto" }, 500);
    const extra = String(body.indicacion ?? "").trim().slice(0, 400);
    const modelo = MODELO_MOVIMIENTO;
    const entrada = {
      image_url: firm.signedUrl, duration: "5",
      prompt: (extra ? extra + ". " : "") + "Natural, lively cinematic motion: people move, sing, smile, clap and sway naturally, feet firmly on the ground; hair and clothes move; smooth slow camera movement. Keep every person's face, body and clothes exactly as in the image. Elegant and tasteful.",
      negative_prompt: "new people, face change, distortion, extra limbs, floating, text, watermark, blur, fast motion",
    };
    const r = await fetch(`https://queue.fal.run/${modelo}`, { method: "POST", headers: { Authorization: `Key ${falKey}`, "Content-Type": "application/json" }, body: JSON.stringify(entrada) });
    if (!r.ok) { const t = await r.text(); console.error("fal", modelo, r.status, t); return json({ error: (r.status === 401 || r.status === 403) ? "La clave FAL_KEY no es válida o no tiene saldo" : `fal.ai (${r.status}): ${t.slice(0, 200)}` }, 502); }
    const d = await r.json();
    const { data: nuevo, error: eI } = await db.from("estudio_material").insert({
      proyecto_id: m.proyecto_id, tipo: "video", titulo: ("🎥 En movimiento · " + (m.titulo ?? "")).slice(0, 100),
      archivo_path: null, duracion_s: 5, estado: "pendiente", origen_id: m.id,
      notas: "Foto convertida en vídeo de 5 s (Kling 2.5)" + (extra ? ": " + extra : ""),
      peticion: { modelo, status_url: d.status_url, response_url: d.response_url, enviado: new Date().toISOString() },
    }).select().single();
    if (eI) return json({ error: eI.message }, 500);
    return json({ ok: true, material: nuevo });
  }
  if (body.accion === "revisar_material") {
    const { data: pend } = await db.from("estudio_material").select("*").eq("proyecto_id", String(body.proyecto_id ?? "")).eq("estado", "pendiente");
    const hechos: unknown[] = [];
    for (const m of pend ?? []) {
      const p = m.peticion ?? {};
      try {
        const s = await fetch(p.status_url, { headers: { Authorization: `Key ${falKey}` } });
        const sj = s.ok ? await s.json() : { status: "?" };
        if (sj.status === "COMPLETED") {
          const rr = await fetch(p.response_url, { headers: { Authorization: `Key ${falKey}` } });
          const dd = await rr.json();
          const url = dd.video?.url; if (!url) throw new Error("fal.ai no devolvió vídeo: " + JSON.stringify(dd).slice(0, 150));
          const v = await fetch(url); const bytes = new Uint8Array(await v.arrayBuffer());
          if (bytes.length > 50 * 1024 * 1024) throw new Error("El resultado pasa de 50 MB");
          const ruta = `${owner}/proyectos/${m.proyecto_id}/${Date.now()}-${p.modelo?.includes("upscaler") ? "nitido" : p.modelo?.includes("image-to-video") ? "movimiento" : "sinfondo"}.mp4`;
          const { error: eS } = await db.storage.from("estudio").upload(ruta, bytes, { contentType: "video/mp4" });
          if (eS) throw new Error("Storage: " + eS.message);
          const { data: up } = await db.from("estudio_material").update({ archivo_path: ruta, estado: null }).eq("id", m.id).select().single();
          hechos.push(up);
        } else if (sj.status !== "IN_QUEUE" && sj.status !== "IN_PROGRESS") {
          const viejo = Date.now() - new Date(p.enviado ?? 0).getTime() > 60 * 60 * 1000;
          if (viejo || (sj.status && sj.status !== "?")) throw new Error("Estado: " + JSON.stringify(sj).slice(0, 150));
        }
      } catch (e) {
        console.error("revisar", m.id, e);
        await db.from("estudio_material").update({ estado: "error", notas: String((e as Error).message ?? e).slice(0, 300) }).eq("id", m.id);
      }
    }
    const { data: quedan } = await db.from("estudio_material").select("id").eq("proyecto_id", String(body.proyecto_id ?? "")).eq("estado", "pendiente");
    return json({ ok: true, listos: hechos.length, pendientes: (quedan ?? []).length });
  }

  const episodioId = String(body.episodio_id ?? "");
  const { data: ep } = await db.from("estudio_episodios").select("id, titulo, formato, prompts_imagen, escenario").eq("id", episodioId).maybeSingle();
  if (!ep) return json({ error: "Episodio no encontrado" }, 404);

  const { data: pers } = await db.from("estudio_personajes").select("nombre, imagen_ref_url, prompt_visual").eq("owner", owner).eq("activo", true);
  const personajes = (pers ?? []).filter((p) => p.imagen_ref_url);
  const fotoDe = (nombre: string) => {
    const n = normal(nombre);
    const p = personajes.find((x) => normal(x.nombre) === n) ??
      personajes.find((x) => normal(x.nombre).split(" ").pop() === n.split(" ").pop());
    return p?.imagen_ref_url ?? null;
  };

  // Indicación de interpretación según el personaje (antes todos eran «persona mayor», también Keza y Núria)
  const comoHabla = (nombre: string) => {
    const p = (pers ?? []).find((x) => normal(x.nombre) === normal(nombre));
    const desc = String(p?.prompt_visual ?? "").slice(0, 300);
    const joven = /\b(1\d|2\d)\b|young|joven|chica|girl/i.test(desc + " " + nombre) || /keza|nuria/.test(normal(nombre));
    return (joven
      ? "A natural, warm young woman talking expressively, subtle smiles, small natural head and hand movements, eye contact with the camera."
      : "A warm, expressive elderly person talking with gentle smiles and natural hand gestures, friendly and funny.") +
      " Realistic lip sync, natural blinking, steady camera, cinematic soft light. Keep the face and clothes exactly as in the image.";
  };

  const falHeaders = { Authorization: `Key ${falKey}`, "Content-Type": "application/json" };
  async function falError(r: Response) {
    const t = await r.text();
    console.error("fal", r.status, t);
    let msg = t;
    try { const j = JSON.parse(t); msg = j.detail?.[0]?.msg ?? j.detail ?? j.message ?? t; } catch { /* */ }
    if (r.status === 401 || r.status === 403) msg = "La clave FAL_KEY no es válida o no tiene saldo";
    return `fal.ai (${r.status}): ${typeof msg === "string" ? msg : JSON.stringify(msg)}`.slice(0, 300);
  }
  async function guardar(url: string, ruta: string, tipo: string) {
    const r = await fetch(url);
    if (!r.ok) throw new Error("No se pudo descargar el resultado de fal.ai");
    const bytes = new Uint8Array(await r.arrayBuffer());
    const { error } = await db.storage.from("estudio").upload(ruta, bytes, { contentType: tipo, upsert: true });
    if (error) throw new Error("Storage: " + error.message);
    return ruta;
  }

  // ---------------- ESCENAS ----------------
  if (body.accion === "escenas") {
    const prompts = String(ep.prompts_imagen ?? "")
      .split(/\r?\n+/)
      .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)]|escena\s*\d+\s*[:.-]|scene\s*\d+\s*[:.-])\s*/i, "").trim())
      .filter((l) => l.length > 25)
      .slice(0, 5);
    if (!prompts.length) return json({ error: "El episodio no tiene prompts de imagen" }, 400);

    const archivo = ep.formato === "archivo";
    const estilo = archivo
      ? "Black and white 1950s film still, film grain, vintage newsreel look."
      : "Warm cinematic photo, soft golden light, gentle colours, heartwarming mood.";
    const ts = Date.now();
    const M = MODELOS[body.calidad === "estandar" ? "estandar" : "pro"];
    const resultados = await Promise.allSettled(prompts.map(async (p, i) => {
      // Fotos de referencia: los personajes que aparecen en la escena (si no se nombra ninguno, todos menos el Narrador)
      let refs = personajes.filter((x) => {
        const n = normal(x.nombre), ult = n.split(" ").pop()!;
        return normal(p).includes(n) || normal(p).includes(ult);
      }).map((x) => x.imagen_ref_url);
      if (!refs.length) refs = personajes.filter((x) => normal(x.nombre) !== "narrador").map((x) => x.imagen_ref_url);
      // Para las escenas va mejor la hoja con 3 poses (mismo nombre sin «-retrato»)
      refs = refs.map((u) => String(u).replace(/-retrato(\.\w+)$/, "$1"));
      const prompt = `${p}\n\n${estilo} Vertical 9:16 composition. The people must look exactly like the people in the reference photos (same face, skin tone, hair, glasses and clothing style). No text, no letters, no logos, no watermarks.`;
      const r = await fetch(`https://fal.run/${M.imagen}`, {
        method: "POST", headers: falHeaders,
        body: JSON.stringify({ prompt: prompt + (M === MODELOS.pro ? " Professional cinematography, shallow depth of field, natural skin texture, consistent characters, film-quality colour grading." : ""),
          image_urls: refs.slice(0, 3), num_images: 1, aspect_ratio: "9:16", output_format: "jpeg", ...(M === MODELOS.pro ? { resolution: "2K" } : {}) }),
      });
      if (!r.ok) throw new Error(await falError(r));
      const d = await r.json();
      const url = d.images?.[0]?.url;
      if (!url) throw new Error("fal.ai no devolvió imagen");
      return await guardar(url, `${owner}/episodios/${ep.id}/img/ia-${ts}-${String(i + 1).padStart(2, "0")}.jpg`, "image/jpeg");
    }));
    const creadas = resultados.filter((x) => x.status === "fulfilled").map((x) => (x as PromiseFulfilledResult<string>).value);
    const fallos = resultados.filter((x) => x.status === "rejected").map((x) => String((x as PromiseRejectedResult).reason?.message ?? x));
    if (!creadas.length) return json({ error: fallos[0] ?? "No se pudo crear ninguna escena" }, 502);
    return json({ ok: true, creadas: creadas.length, fallos });
  }

  // ---------------- ANIMAR ----------------
  if (body.accion === "animar") {
    const { data: audios } = await db.from("estudio_audios").select("*").eq("episodio_id", ep.id).order("orden");
    if (!audios?.length) return json({ error: "Primero genera las voces" }, 400);
    const M = MODELOS[body.calidad === "estandar" ? "estandar" : "pro"];
    const aptos = audios.filter((a) => fotoDe(a.personaje) && normal(a.personaje) !== "narrador" && a.clip_estado !== "listo");
    if (!aptos.length) return json({ error: "No hay frases para animar (o ya están animadas)" }, 400);

    // Momentos clave: el gancho (1.ª frase), la lección/reto (frases con «aprendemos», «reto», «hoy») y la última; luego el resto en orden
    const dur = (t: string) => Math.max(2, String(t).length / 14); // estimación: ~14 caracteres por segundo
    const clave = (a: { texto: string }) => /aprendemos|on apprend|reto|défi|hoy|aujourd/i.test(a.texto);
    const orden = [aptos[0], ...aptos.filter((a) => a !== aptos[0] && clave(a)), aptos[aptos.length - 1], ...aptos];
    const elegidos: typeof aptos = [];
    let total = 0;
    for (const a of orden) {
      if (!a || elegidos.includes(a)) continue;
      const d = dur(a.texto);
      if (total + d > M.maxSeg) continue;
      elegidos.push(a); total += d;
    }

    let enviados = 0;
    const errores: string[] = [];
    for (const a of elegidos) {
      const { data: firm } = await db.storage.from("estudio").createSignedUrl(a.archivo_path, 3600);
      if (!firm?.signedUrl) { errores.push("audio sin URL"); continue; }
      const r = await fetch(`https://queue.fal.run/${M.avatar}`, {
        method: "POST", headers: falHeaders,
        body: JSON.stringify({
          image_url: fotoDe(a.personaje), audio_url: firm.signedUrl,
          prompt: comoHabla(a.personaje),
        }),
      });
      if (!r.ok) { errores.push(await falError(r)); if (r.status === 401 || r.status === 403) break; continue; }
      const d = await r.json();
      await db.from("estudio_audios").update({
        clip_estado: "pendiente", clip_path: null,
        clip_peticion: { request_id: d.request_id, status_url: d.status_url, response_url: d.response_url, enviado: new Date().toISOString() },
      }).eq("id", a.id);
      enviados++;
    }
    if (!enviados) return json({ error: errores[0] ?? "No se pudo enviar ninguna frase" }, 502);
    return json({ ok: true, enviados, segundos_aprox: Math.round(total), errores });
  }

  // ---------------- MOVER ESCENAS (las imágenes cobran vida, 5 s cada una) ----------------
  if (body.accion === "mover_escenas") {
    const carpeta = `${owner}/episodios/${ep.id}/img`;
    const { data: archivos } = await db.storage.from("estudio").list(carpeta, { sortBy: { column: "name", order: "asc" } });
    const imgs = (archivos ?? []).filter((f) => /\.(png|jpe?g|webp)$/i.test(f.name)).slice(0, 6);
    if (!imgs.length) return json({ error: "Primero crea o sube las imágenes de las escenas" }, 400);
    const { data: fila } = await db.from("estudio_episodios").select("movimientos").eq("id", ep.id).maybeSingle();
    const mov: Record<string, any> = fila?.movimientos ?? {};
    let enviados = 0; const errores: string[] = [];
    for (const f of imgs) {
      if (mov[f.name]?.estado === "listo" || mov[f.name]?.estado === "pendiente") continue;
      const { data: firm } = await db.storage.from("estudio").createSignedUrl(`${carpeta}/${f.name}`, 3600);
      if (!firm?.signedUrl) continue;
      const r = await fetch(`https://queue.fal.run/${MODELO_MOVIMIENTO}`, {
        method: "POST", headers: falHeaders,
        body: JSON.stringify({
          image_url: firm.signedUrl, duration: "5",
          prompt: "Subtle, natural cinematic motion: people breathe, blink, smile and move slightly, hair and clothes move gently, light flickers softly; slow smooth camera push-in. Keep every person's face, body and clothes exactly as in the image. Elegant and tasteful.",
          negative_prompt: "new people, face change, distortion, extra limbs, text, watermark, blur, fast motion",
        }),
      });
      if (!r.ok) { errores.push(await falError(r)); if (r.status === 401 || r.status === 403) break; continue; }
      const d = await r.json();
      mov[f.name] = { estado: "pendiente", status_url: d.status_url, response_url: d.response_url, enviado: new Date().toISOString() };
      enviados++;
    }
    await db.from("estudio_episodios").update({ movimientos: mov }).eq("id", ep.id);
    if (!enviados && errores.length) return json({ error: errores[0] }, 502);
    return json({ ok: true, enviados, errores });
  }

  // ---------------- ESTADO ----------------
  if (body.accion === "estado") {
    const { data: audios } = await db.from("estudio_audios").select("id, orden, clip_estado, clip_peticion").eq("episodio_id", ep.id).not("clip_estado", "is", null);
    let listos = 0, pendientes = 0, errores = 0;
    for (const a of audios ?? []) {
      if (a.clip_estado === "listo") { listos++; continue; }
      if (a.clip_estado === "error") { errores++; continue; }
      const pet = a.clip_peticion ?? {};
      try {
        const s = await fetch(pet.status_url, { headers: falHeaders });
        if (!s.ok) {
          const viejo = Date.now() - new Date(pet.enviado ?? 0).getTime() > 40 * 60 * 1000;
          if (!viejo) { pendientes++; continue; }
          throw new Error("fal.ai no responde");
        }
        const sj = await s.json();
        if (sj.status === "COMPLETED") {
          const r = await fetch(pet.response_url, { headers: falHeaders });
          if (!r.ok) throw new Error(await falError(r));
          const d = await r.json();
          const url = d.video?.url;
          if (!url) throw new Error("sin vídeo");
          const ruta = await guardar(url, `${owner}/episodios/${ep.id}/clips/linea-${String(a.orden).padStart(2, "0")}.mp4`, "video/mp4");
          await db.from("estudio_audios").update({ clip_estado: "listo", clip_path: ruta }).eq("id", a.id);
          listos++;
        } else if (sj.status === "IN_QUEUE" || sj.status === "IN_PROGRESS") {
          pendientes++;
        } else {
          throw new Error(JSON.stringify(sj).slice(0, 200));
        }
      } catch (e) {
        console.error("clip", a.id, e);
        await db.from("estudio_audios").update({ clip_estado: "error" }).eq("id", a.id);
        errores++;
      }
    }
    // escenas en movimiento
    const { data: fila } = await db.from("estudio_episodios").select("movimientos").eq("id", ep.id).maybeSingle();
    const mov: Record<string, any> = fila?.movimientos ?? {};
    let mListos = 0, mPend = 0, mErr = 0, cambio = false;
    for (const [nombre, m] of Object.entries(mov)) {
      if (m.estado === "listo") { mListos++; continue; }
      if (m.estado !== "pendiente") { mErr++; continue; }
      try {
        const s = await fetch(m.status_url, { headers: falHeaders });
        if (!s.ok) { if (Date.now() - new Date(m.enviado ?? 0).getTime() < 40 * 60 * 1000) { mPend++; continue; } throw new Error("fal.ai no responde"); }
        const sj = await s.json();
        if (sj.status === "COMPLETED") {
          const r = await fetch(m.response_url, { headers: falHeaders });
          if (!r.ok) throw new Error(await falError(r));
          const url = (await r.json()).video?.url;
          if (!url) throw new Error("sin vídeo");
          const ruta = await guardar(url, `${owner}/episodios/${ep.id}/mov/${nombre.replace(/\.\w+$/, "")}.mp4`, "video/mp4");
          mov[nombre] = { estado: "listo", clip_path: ruta }; mListos++; cambio = true;
        } else if (sj.status === "IN_QUEUE" || sj.status === "IN_PROGRESS") mPend++;
        else throw new Error(JSON.stringify(sj).slice(0, 200));
      } catch (e) { console.error("mov", nombre, e); mov[nombre] = { estado: "error" }; mErr++; cambio = true; }
    }
    if (cambio) await db.from("estudio_episodios").update({ movimientos: mov }).eq("id", ep.id);
    return json({ ok: true, listos, pendientes: pendientes + mPend, errores, escenas: { listos: mListos, pendientes: mPend, errores: mErr } });
  }

  return json({ error: "Acción no válida" }, 400);
});
