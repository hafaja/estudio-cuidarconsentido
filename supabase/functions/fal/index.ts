// Edge Function: fal
// Acciones (todas con el usuario conectado):
//   { accion: "escenas", episodio_id }   -> crea 3-5 imágenes 9:16 de las escenas (Nano Banana, con las fotos de los personajes de referencia)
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
const MODELO_IMAGEN = "fal-ai/nano-banana/edit";
const MODELO_AVATAR = "fal-ai/kling-video/ai-avatar/v2/standard";
const MAX_SEGUNDOS_ANIMADOS = 18; // límite por episodio para no pasarse del presupuesto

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
    const resultados = await Promise.allSettled(prompts.map(async (p, i) => {
      // Fotos de referencia: los personajes que aparecen en la escena (si no se nombra ninguno, todos menos el Narrador)
      let refs = personajes.filter((x) => {
        const n = normal(x.nombre), ult = n.split(" ").pop()!;
        return normal(p).includes(n) || normal(p).includes(ult);
      }).map((x) => x.imagen_ref_url);
      if (!refs.length) refs = personajes.filter((x) => normal(x.nombre) !== "narrador").map((x) => x.imagen_ref_url);
      const prompt = `${p}\n\n${estilo} Vertical 9:16 composition. The people must look exactly like the people in the reference photos (same face, skin tone, hair, glasses and clothing style). No text, no letters, no logos, no watermarks.`;
      const r = await fetch(`https://fal.run/${MODELO_IMAGEN}`, {
        method: "POST", headers: falHeaders,
        body: JSON.stringify({ prompt, image_urls: refs.slice(0, 3), num_images: 1, aspect_ratio: "9:16", output_format: "jpeg" }),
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
      if (total + d > MAX_SEGUNDOS_ANIMADOS) continue;
      elegidos.push(a); total += d;
    }

    let enviados = 0;
    const errores: string[] = [];
    for (const a of elegidos) {
      const { data: firm } = await db.storage.from("estudio").createSignedUrl(a.archivo_path, 3600);
      if (!firm?.signedUrl) { errores.push("audio sin URL"); continue; }
      const r = await fetch(`https://queue.fal.run/${MODELO_AVATAR}`, {
        method: "POST", headers: falHeaders,
        body: JSON.stringify({
          image_url: fotoDe(a.personaje), audio_url: firm.signedUrl,
          prompt: "A warm, expressive elderly person talking with gentle smiles and natural hand gestures, friendly and funny, steady camera.",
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
    return json({ ok: true, listos, pendientes, errores });
  }

  return json({ error: "Acción no válida" }, 400);
});
