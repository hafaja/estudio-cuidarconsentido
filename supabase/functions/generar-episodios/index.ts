// Edge Function: generar-episodios
// Crea los episodios de la próxima semana con la API de Claude (Anthropic).
// Secretos necesarios (Supabase > Edge Functions > Secrets):
//   ANTHROPIC_API_KEY  -> tu clave de la API de Anthropic
//   CRON_SECRET        -> (opcional) contraseña larga para la generación semanal automática
//   OWNER_ID           -> (opcional) tu id de usuario, para la generación automática
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const MODELO = "claude-sonnet-5-5";
const DIAS: Record<string, number> = { dom: 0, lun: 1, mar: 2, mie: 3, jue: 4, vie: 5, sab: 6 };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

// Fechas de la semana siguiente según los días elegidos
function fechasProximaSemana(dias: string[], n: number, desde = new Date()): string[] {
  const lunes = new Date(Date.UTC(desde.getUTCFullYear(), desde.getUTCMonth(), desde.getUTCDate()));
  const dow = lunes.getUTCDay();
  lunes.setUTCDate(lunes.getUTCDate() + ((8 - dow) % 7 || 7)); // próximo lunes
  const nums = dias.map((d) => DIAS[d]).filter((x) => x !== undefined).sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  const out: string[] = [];
  let semana = 0;
  while (out.length < n) {
    for (const d of nums.length ? nums : [1, 3, 5]) {
      if (out.length >= n) break;
      const f = new Date(lunes);
      f.setUTCDate(lunes.getUTCDate() + semana * 7 + ((d + 6) % 7));
      out.push(f.toISOString().slice(0, 10));
    }
    semana++;
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Solo POST" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) return json({ error: "Falta el secreto ANTHROPIC_API_KEY" }, 500);

  // Dos modos: desde la web (usuario conectado) o automático semanal (cron)
  // deno-lint-ignore no-explicit-any
  let db: any;
  let owner: string;
  const cronSecret = Deno.env.get("CRON_SECRET");
  if (cronSecret && req.headers.get("x-cron-secret") === cronSecret) {
    owner = Deno.env.get("OWNER_ID") ?? "";
    if (!owner) return json({ error: "Falta OWNER_ID" }, 500);
    db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  } else {
    const auth = req.headers.get("Authorization") ?? "";
    db = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const token = auth.replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "No autorizado" }, 401);
    const { data: u, error } = await db.auth.getUser(token);
    if (error || !u?.user) return json({ error: "No autorizado" }, 401);
    owner = u.user.id;
    const { data: autorizado } = await db.rpc("estudio_es_autorizado");
    if (!autorizado) return json({ error: "Este usuario no tiene acceso al Estudio" }, 403);
  }

  let peticion: { cantidad?: number; tema_ids?: string[] } = {};
  try { peticion = await req.json(); } catch { /* sin cuerpo */ }

  const [{ data: aj }, { data: pers }, { data: temas }] = await Promise.all([
    db.from("estudio_ajustes").select("*").eq("owner", owner).maybeSingle(),
    db.from("estudio_personajes").select("*").eq("owner", owner).eq("activo", true),
    db.from("estudio_temas").select("*").eq("owner", owner).eq("activo", true).order("veces_usado").order("created_at"),
  ]);
  const ajustes = aj ?? { episodios_por_semana: 3, dias_publicacion: ["lun", "mie", "vie"], hora_publicacion: "18:00", idioma: "es", tono: "", serie: "Dos abuelos, dos mundos" };
  const cantidad = Math.min(Math.max(peticion.cantidad ?? ajustes.episodios_por_semana, 1), 7);

  let elegidos = (temas ?? []).filter((t) => !peticion.tema_ids?.length || peticion.tema_ids.includes(t.id)).slice(0, cantidad);
  if (!elegidos.length) return json({ error: "No hay temas activos. Añade temas en Ajustes." }, 400);
  while (elegidos.length < cantidad) elegidos = elegidos.concat(elegidos).slice(0, cantidad);

  // Evitar repetir refranes ya usados
  const { data: previos } = await db.from("estudio_episodios").select("refran_africano, refran_espanol").eq("owner", owner).order("created_at", { ascending: false }).limit(40);
  const usados = (previos ?? []).flatMap((p) => [p.refran_africano, p.refran_espanol]).filter(Boolean);

  const idiomas: Record<string, string> = { es: "español", fr: "francés", ca: "catalán", mix: "español con alguna frase corta en kinyarwanda y francés (traducida en subtítulo)" };
  const prompt = `Eres guionista de la serie de YouTube Shorts y TikTok "${ajustes.serie}" del canal CuidarConSentido, creado por un psicólogo especializado en neuropsicología gerontológica.
Tono: ${ajustes.tono}
Idioma de los textos: ${idiomas[ajustes.idioma] ?? "español"}.

PERSONAJES (mantén siempre su aspecto y carácter):
${(pers ?? []).map((p) => `- ${p.nombre} (${p.origen ?? ""}): ${p.personalidad ?? ""}. Aspecto: ${p.prompt_visual ?? ""}`).join("\n")}

Escribe ${cantidad} episodios, uno por cada tema, en este orden:
${elegidos.map((t, i) => `${i + 1}. ${t.titulo}${t.descripcion ? " — " + t.descripcion : ""}`).join("\n")}

Formato de cada short (20-40 s, vertical 9:16): gancho gracioso de 3 s, diálogo breve entre los dos personajes, un dato real y comprobable de psicología positiva (sin inventar cifras ni estudios; si no estás seguro, explica la idea sin citar números), un refrán africano (indica el pueblo o país) y uno español, y un mini reto para el espectador.
Reglas: respeto a las dos culturas, sin estereotipos ni burlas de nadie; nada médico ni político; humor amable; frases cortas que se lean en pantalla.
Refranes ya usados (no los repitas): ${usados.slice(0, 40).join(" | ") || "ninguno"}.
Música: describe un estilo sin nombrar canciones con derechos (p. ej. "percusión africana suave con guitarra mediterránea, alegre, 100 BPM") para buscar en la Biblioteca de audio de YouTube, Pixabay o crear con Suno.
Prompts de imagen y animación: en inglés, uno por escena (3-5 escenas), repitiendo la descripción fija de los personajes, estilo coherente.

Responde SOLO con un array JSON válido, sin texto antes ni después, con objetos con estas claves exactas:
"titulo", "gancho", "guion", "dato_cientifico", "refran_africano", "refran_espanol", "reto", "prompts_imagen", "prompt_animacion", "musica", "titulo_youtube" (máx. 90 caracteres, incluye #Shorts), "descripcion_youtube", "texto_tiktok", "hashtags".
En "guion" usa líneas del tipo "NOMBRE: texto" y acotaciones entre corchetes.`;

  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODELO, max_tokens: 8000, messages: [{ role: "user", content: prompt }] }),
  });
  if (!r.ok) return json({ error: "Error de la API de Claude", detalle: await r.text() }, 502);
  const respuesta = await r.json();
  const texto: string = (respuesta.content ?? []).map((c: { text?: string }) => c.text ?? "").join("");

  let episodios: Record<string, string>[];
  try {
    const ini = texto.indexOf("["), fin = texto.lastIndexOf("]");
    episodios = JSON.parse(texto.slice(ini, fin + 1));
    if (!Array.isArray(episodios)) throw new Error();
  } catch {
    return json({ error: "La IA no devolvió un JSON válido. Vuelve a intentarlo.", bruto: texto.slice(0, 2000) }, 502);
  }

  const fechas = fechasProximaSemana(ajustes.dias_publicacion ?? [], episodios.length);
  const campos = ["titulo", "gancho", "guion", "dato_cientifico", "refran_africano", "refran_espanol", "reto", "prompts_imagen", "prompt_animacion", "musica", "titulo_youtube", "descripcion_youtube", "texto_tiktok", "hashtags"];
  const filas = episodios.slice(0, cantidad).map((e, i) => {
    const fila: Record<string, unknown> = {
      owner, tema_id: elegidos[i]?.id ?? null, estado: "guion", generado_ia: true,
      fecha_publicacion: fechas[i], hora_publicacion: ajustes.hora_publicacion, idioma: ajustes.idioma,
    };
    for (const c of campos) fila[c] = typeof e[c] === "string" ? e[c] : Array.isArray(e[c]) ? (e[c] as unknown as string[]).join("\n") : null;
    if (!fila.titulo) fila.titulo = elegidos[i]?.titulo ?? "Episodio";
    return fila;
  });

  const { data: creados, error: errIns } = await db.from("estudio_episodios").insert(filas).select("id, titulo, fecha_publicacion");
  if (errIns) return json({ error: errIns.message }, 500);

  for (const t of elegidos) {
    await db.from("estudio_temas").update({ veces_usado: (t.veces_usado ?? 0) + 1 }).eq("id", t.id).eq("owner", owner);
  }
  return json({ ok: true, creados });
});
