import { iniciarProduccion } from "./produccion.js";
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";
import { BAUL_INICIAL, CATEGORIAS_BAUL } from "./baul.js";
import { montarVideo } from "./montaje.js";

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const ESTADOS = [
  ["idea", "Idea"], ["guion", "Guion listo"], ["aprobado", "Aprobado"], ["produccion", "En producción"],
  ["listo", "Vídeo listo"], ["programado", "Programado"], ["publicado", "Publicado"], ["descartado", "Descartado"],
];
const NOMBRE_ESTADO = Object.fromEntries(ESTADOS);
const DIAS = [["lun", "Lun"], ["mar", "Mar"], ["mie", "Mié"], ["jue", "Jue"], ["vie", "Vie"], ["sab", "Sáb"], ["dom", "Dom"]];
const CAMPOS = [
  ["gancho", "Gancho (primeros 3 s)", 2],
  ["reto", "Reto para el espectador", 2],
  ["guion", "Guion (diálogo)", 9, true],
  ["dato_cientifico", "Dato de psicología positiva", 3],
  ["musica", "Música (estilo)", 3],
  ["recuerdos", "Recuerdos del baúl (objetos, vestuario, música)", 3],
  ["refran_africano", "Refrán africano", 2],
  ["refran_espanol", "Refrán español", 2],
  ["prompts_imagen", "Prompts de imagen (por escena)", 7, true],
  ["prompt_animacion", "Prompt de animación", 4, true],
  ["titulo_youtube", "Título YouTube", 2],
  ["hashtags", "Hashtags", 2],
  ["descripcion_youtube", "Descripción YouTube", 5],
  ["texto_tiktok", "Texto TikTok", 5],
  ["url_youtube", "Enlace YouTube", 1],
  ["url_tiktok", "Enlace TikTok", 1],
  ["notas", "Notas", 3, true],
];

const PERSONAJES_INICIALES = [
  { nombre: "Mama Uwase", origen: "Kigali, Ruanda", personalidad: "Abuela ruandesa sabia, serena y con mucho humor; siempre tiene un refrán; enseña con calma y cariño", prompt_visual: "elderly Rwandan grandmother, warm smile, short grey hair, colorful mushanana wrap in green and gold, small round glasses, expressive hands", voz: "" },
  { nombre: "Avi Joan", origen: "Tarragona, Cataluña", personalidad: "Abuelo mediterráneo curioso y algo despistado, bromista, le encanta aprender cosas nuevas aunque al principio dude", prompt_visual: "elderly Mediterranean grandfather, white beard, flat cap, beige cardigan over a light blue shirt, cheerful wrinkled eyes", voz: "" },
];
const TEMAS_INICIALES = [
  ["El poder de dar las gracias", "Gratitud"], ["Tres cosas buenas del día", "Gratitud"],
  ["Reírse de uno mismo", "Humor"], ["El optimismo se entrena", "Optimismo"],
  ["Tus fortalezas personales", "Fortalezas"], ["Saborear los pequeños momentos", "Emociones positivas"],
  ["La amabilidad que vuelve", "Amabilidad"], ["Tener un para qué cada mañana", "Sentido"],
  ["Amigos que alargan la vida", "Relaciones"], ["Caerse y levantarse: resiliencia", "Resiliencia"],
  ["Perdonar para quedar ligero", "Perdón"], ["Aprender algo nuevo a cualquier edad", "Crecimiento"],
  ["El flow: perder la noción del tiempo", "Compromiso"], ["Esperanza: mirar el mañana", "Optimismo"],
  ["Ubuntu: yo soy porque nosotros somos", "Relaciones"], ["La paciencia del baobab", "Resiliencia"],
];

const PERMA = ["Emociones positivas", "Compromiso", "Relaciones", "Sentido", "Logro"];
const VIA = ["Creatividad", "Curiosidad", "Juicio", "Amor por el aprendizaje", "Perspectiva", "Valentía", "Perseverancia",
  "Honestidad", "Vitalidad", "Amor", "Amabilidad", "Inteligencia social", "Trabajo en equipo", "Justicia", "Liderazgo",
  "Perdón", "Humildad", "Prudencia", "Autorregulación", "Apreciación de la belleza", "Gratitud", "Esperanza", "Humor", "Espiritualidad"];

const ESCENARIOS_INICIALES = [
  { nombre: "Cocina de la abuela", prompt_visual: "warm cozy kitchen, wooden table, clay pots and a coffee pot, morning sunlight through the window" },
  { nombre: "Mercado de Kigali", prompt_visual: "colorful open-air market in Kigali, fruit stalls, baskets, green hills in the background" },
  { nombre: "Paseo marítimo de Salou", prompt_visual: "Mediterranean seaside promenade with palm trees, a bench facing the sea, golden afternoon light" },
  { nombre: "Banco del parque", prompt_visual: "park bench under a large tree, pigeons, soft light, friendly atmosphere" },
  { nombre: "Sala de baile", prompt_visual: "community dance hall with string lights, older couples dancing, festive and warm" },
  { nombre: "Colinas de Ruanda", prompt_visual: "terraced green hills of Rwanda at sunrise, banana trees, mist in the valleys" },
  { nombre: "Noticiero de los años 60", prompt_visual: "1960s black and white newsreel style, film grain, vintage title cards, static camera" },
  { nombre: "Cine mudo", prompt_visual: "silent film style, black and white, iris transitions, intertitle cards, slightly sped-up comedic motion" },
];

let usuario = null, ajustes = null, personajes = [], temas = [], episodios = [], canciones = [], escenarios = [], baul = [];
let filtroBaul = "Todos", piezaAbierta = null;
const ICONOS_BAUL = { "Vehículos": "🚗", "Vestuario": "👗", "Objetos del hogar": "📻", "Música y baile": "🎶", "Álbum de fotos": "📷", "Juegos y oficios": "🪀", "Cocina de antes": "🍲", "Celebraciones": "💒" };
let lunesActual = lunesDe(new Date());
let episodioAbierto = null, personajeAbierto = null;

// ---------- utilidades ----------
function lunesDe(d) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
function iso(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
function sumar(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function toast(msg, error = false) {
  const t = $("#toast"); t.textContent = msg; t.classList.toggle("error", error); t.classList.add("ver");
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("ver"), 3500);
}
// Llama a una Edge Function y devuelve el error legible
async function invocar(fn, body) {
  const { data, error } = await sb.functions.invoke(fn, { body });
  if (error) {
    let detalle = error.message;
    try { const j = await error.context.json(); detalle = j.error + (j.detalle ? " — " + j.detalle : ""); } catch { /* */ }
    throw new Error(detalle);
  }
  return data;
}
const urlFirmada = async (ruta, descarga) =>
  (await sb.storage.from("estudio").createSignedUrl(ruta, 3600, descarga ? { download: descarga } : undefined)).data?.signedUrl ?? "";

async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); toast("Copiado"); } catch { toast("No se pudo copiar", true); }
}

// ---------- sesión ----------
async function iniciar() {
  if (SUPABASE_URL.includes("TU_PROYECTO")) {
    $("#vista-login").hidden = false;
    $("#login-msg").textContent = "Falta configurar js/config.js con los datos de tu Supabase.";
    return;
  }
  const { data } = await sb.auth.getSession();
  sb.auth.onAuthStateChange(async (evento, s) => {
    if (evento === "PASSWORD_RECOVERY") {
      const nueva = prompt("Escribe tu nueva contraseña (mínimo 8 caracteres):");
      if (nueva && nueva.length >= 8) {
        const { error } = await sb.auth.updateUser({ password: nueva });
        toast(error ? "No se pudo cambiar: " + error.message : "Contraseña cambiada. ¡Ya puedes usar el Estudio!", !!error);
      } else if (nueva !== null) toast("La contraseña debe tener al menos 8 caracteres", true);
      return;
    }
    if (!s) mostrarLogin();
  });
  data.session ? await entrar(data.session.user) : mostrarLogin();
}
function mostrarLogin() { $("#vista-app").hidden = true; $("#vista-login").hidden = false; }

$("#form-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("#login-msg").textContent = "";
  if (!$("#login-pass").value) { $("#login-msg").textContent = "Escribe tu contraseña o usa el enlace al correo."; return; }
  const { data, error } = await sb.auth.signInWithPassword({ email: $("#login-email").value.trim(), password: $("#login-pass").value });
  if (error) { $("#login-msg").textContent = "Correo o contraseña incorrectos."; return; }
  await entrar(data.user);
});
$("#btn-salir").addEventListener("click", () => sb.auth.signOut());
$("#btn-enlace").addEventListener("click", async () => {
  const email = $("#login-email").value.trim();
  if (!email) { $("#login-msg").textContent = "Escribe primero tu correo."; return; }
  const b = $("#btn-enlace"); b.disabled = true;
  // shouldCreateUser: false → nunca crea cuentas nuevas; solo entra quien ya está autorizado
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname } });
  b.disabled = false;
  $("#login-msg").style.color = error ? "" : "var(--verde)";
  $("#login-msg").textContent = error
    ? "No se pudo enviar. Comprueba el correo (debe ser el de tu cuenta) o espera un minuto y vuelve a intentarlo."
    : "📬 ¡Listo! Abre tu correo y pulsa el enlace. Hazlo en este mismo navegador.";
});
$("#btn-olvido").addEventListener("click", async () => {
  const email = $("#login-email").value.trim();
  if (!email) { $("#login-msg").textContent = "Escribe primero tu correo."; return; }
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  $("#login-msg").textContent = error ? "No se pudo enviar: " + error.message : "Te he enviado un correo para crear una contraseña nueva. Ábrelo en este mismo navegador.";
});

async function entrar(user) {
  const { data: autorizado } = await sb.rpc("estudio_es_autorizado");
  if (!autorizado) {
    await sb.auth.signOut();
    $("#vista-login").hidden = false; $("#vista-app").hidden = true;
    $("#login-msg").textContent = "Esta cuenta no tiene acceso al Estudio.";
    return;
  }
  usuario = user;
  $("#vista-login").hidden = true; $("#vista-app").hidden = false;
  await cargarTodo();
}

let seriesLista = [];
async function cargarTodo() {
  const [a, p, t, c, e, b, ins] = await Promise.all([
    sb.from("estudio_ajustes").select("*").maybeSingle(),
    sb.from("estudio_personajes").select("*").order("created_at"),
    sb.from("estudio_temas").select("*").order("created_at"),
    sb.from("estudio_canciones").select("*").order("created_at", { ascending: false }),
    sb.from("estudio_escenarios").select("*").order("created_at"),
    sb.from("estudio_baul").select("*").order("created_at"),
    sb.from("estudio_inspiracion").select("*").order("created_at", { ascending: false }).limit(200),
  ]);
  canciones = c.data ?? []; escenarios = e.data ?? []; baul = b.data ?? []; inspira = ins.data ?? [];
  // series con trama (selector junto a «Generar semana»)
  sb.from("estudio_series").select("id, nombre").eq("activo", true).order("created_at").then((r) => {
    seriesLista = r.data ?? [];
    const sel = $("#gen-serie"); if (!sel) return;
    (r.data ?? []).forEach((s) => { if (![...sel.options].some((o) => o.value === s.id)) sel.add(new Option("Serie: " + s.nombre, s.id)); });
    sel.onchange = () => { $("#gen-formato").hidden = !!sel.value; };
  });
  if (!b.error && !baul.length) {
    baul = (await sb.from("estudio_baul").insert(BAUL_INICIAL).select()).data ?? [];
  }
  if (!e.error && !escenarios.length) {
    escenarios = (await sb.from("estudio_escenarios").insert(ESCENARIOS_INICIALES).select()).data ?? [];
  }
  if (a.error) { toast("Error al leer la base de datos. ¿Ejecutaste schema.sql?", true); return; }
  ajustes = a.data;
  personajes = p.data ?? []; temas = t.data ?? [];
  if (!ajustes) await sembrar();
  $("#nombre-serie").textContent = ajustes.serie;
  await cargarEpisodios();
  pintarAjustes(); pintarCanciones(); pintarEscenarios(); pintarBaul(); pintarInspira();
  if (!sala) sala = iniciarProduccion({ sb, $, esc, toast, urlFirmada, invocar, usuario: () => usuario, canciones: () => canciones, escenarios: () => escenarios, personajes: () => personajes });
  sala.cargar().catch((e) => console.warn("Producción", e));
  // Enlace compartido al abrir el Estudio: …/?url=https://…&nota=…
  const q = new URLSearchParams(location.search);
  if (q.get("url") || q.get("text")) {
    const txt = q.get("url") || q.get("text");
    $("#ins-url").value = (txt.match(/https?:\/\/\S+/) ?? [txt])[0];
    $("#ins-nota").value = q.get("nota") ?? "";
    document.querySelector('.pestana[data-vista="banco"]')?.click();
    history.replaceState(null, "", location.pathname);
    $("#ins-nota").focus();
  }
}

// ---------- buzón de inspiración ----------
let inspira = [];
let sala = null;
const ESTADOS_INS = { nuevo: "🆕 Nuevo", revisado: "👀 Revisado", baul: "🧳 En el Baúl", tema: "💡 Hecho tema", descartado: "🗑 Descartado" };
function plataformaDe(u) {
  const h = (u || "").toLowerCase();
  return h.includes("tiktok") ? "TikTok" : h.includes("youtu") ? "YouTube" : h.includes("facebook") || h.includes("fb.") ? "Facebook" : h.includes("instagram") ? "Instagram" : "Web";
}
function pintarInspira() {
  $("#lista-inspira").innerHTML = inspira.map((x) => `
    <div class="item">
      <div style="min-width:0;flex:1">
        <b>${esc(x.plataforma ?? "")}</b> · <a href="${esc(x.url ?? "#")}" target="_blank" rel="noopener">${esc((x.url ?? "").replace(/^https?:\/\//, "").slice(0, 60))}</a>
        ${x.nota ? `<div class="ayuda" style="margin:.2rem 0 0">${esc(x.nota)}</div>` : ""}
        <small class="ayuda">${new Date(x.created_at).toLocaleDateString("es-ES")}</small>
      </div>
      <select data-estado-ins="${x.id}">${Object.entries(ESTADOS_INS).map(([k, v]) => `<option value="${k}" ${k === x.estado ? "selected" : ""}>${v}</option>`).join("")}</select>
      <button class="btn texto" data-borrar-ins="${x.id}" title="Borrar">✕</button>
    </div>`).join("") || `<p class="ayuda">Todavía no hay nada en el buzón.</p>`;
}
$("#form-inspira").addEventListener("submit", async (e) => {
  e.preventDefault();
  const url = $("#ins-url").value.trim(), nota = $("#ins-nota").value.trim();
  if (!url && !nota) return;
  const { data, error } = await sb.from("estudio_inspiracion").insert({ url: url || null, nota: nota || null, plataforma: plataformaDe(url) }).select().single();
  if (error) return toast("No se pudo guardar: " + error.message, true);
  inspira.unshift(data); pintarInspira(); e.target.reset(); toast("Guardado en el buzón 📥");
});
$("#lista-inspira").addEventListener("change", async (e) => {
  const s = e.target.closest("[data-estado-ins]"); if (!s) return;
  await sb.from("estudio_inspiracion").update({ estado: s.value }).eq("id", s.dataset.estadoIns);
  const x = inspira.find((i) => i.id === s.dataset.estadoIns); if (x) x.estado = s.value;
});
$("#lista-inspira").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-borrar-ins]"); if (!b || !confirm("¿Borrar este enlace del buzón?")) return;
  await sb.from("estudio_inspiracion").delete().eq("id", b.dataset.borrarIns);
  inspira = inspira.filter((i) => i.id !== b.dataset.borrarIns); pintarInspira();
});

// Primera vez: crea ajustes, personajes y temas de ejemplo
async function sembrar() {
  const { data } = await sb.from("estudio_ajustes").insert({}).select().single();
  ajustes = data;
  if (!personajes.length) personajes = (await sb.from("estudio_personajes").insert(PERSONAJES_INICIALES).select()).data ?? [];
  if (!temas.length) temas = (await sb.from("estudio_temas").insert(TEMAS_INICIALES.map(([titulo, categoria]) => ({ titulo, categoria }))).select()).data ?? [];
  toast("¡Bienvenido! He creado personajes y temas de ejemplo.");
}

async function cargarEpisodios() {
  const { data, error } = await sb.from("estudio_episodios").select("*").order("fecha_publicacion", { nullsFirst: false }).order("hora_publicacion");
  if (error) { toast(error.message, true); return; }
  episodios = data ?? [];
  pintarSemana(); pintarTablero();
}

// ---------- navegación ----------
$$(".pestana").forEach((b) => b.addEventListener("click", () => {
  $$(".pestana").forEach((x) => x.classList.toggle("activa", x === b));
  ["calendario", "tablero", "banco", "produccion", "ajustes"].forEach((v) => ($(`#panel-${v}`).hidden = v !== b.dataset.vista));
}));
$("#sem-ant").onclick = () => { lunesActual = sumar(lunesActual, -7); pintarSemana(); };
$("#sem-sig").onclick = () => { lunesActual = sumar(lunesActual, 7); pintarSemana(); };
$("#sem-hoy").onclick = () => { lunesActual = lunesDe(new Date()); pintarSemana(); };

// ---------- calendario ----------
function ficha(ep) {
  const tema = temas.find((t) => t.id === ep.tema_id);
  return `<div class="ficha e-${ep.estado}" data-id="${ep.id}">
    <b>${esc(ep.titulo)}</b>
    <div class="meta"><span class="chip e-${ep.estado}">${NOMBRE_ESTADO[ep.estado]}</span><span>${esc(ep.hora_publicacion?.slice(0, 5) ?? "")}</span></div>
    ${tema ? `<div class="meta"><span>${esc(tema.titulo)}</span></div>` : ""}
  </div>`;
}
function pintarSemana() {
  const fin = sumar(lunesActual, 6);
  const fmt = (d) => d.toLocaleDateString("es-ES", { day: "numeric", month: "short" });
  $("#titulo-semana").textContent = `${fmt(lunesActual)} – ${fmt(fin)} ${fin.getFullYear()}`;
  const hoy = iso(new Date());
  $("#semana").innerHTML = DIAS.map(([, nom], i) => {
    const d = sumar(lunesActual, i), f = iso(d);
    const eps = episodios.filter((e) => e.fecha_publicacion === f && e.estado !== "descartado");
    return `<div class="dia ${f === hoy ? "hoy" : ""}">
      <div class="dia-cab">${nom} <small>${d.getDate()}</small></div>
      ${eps.map(ficha).join("")}
      <button class="anadir" data-fecha="${f}">+ añadir</button>
    </div>`;
  }).join("");
}
$("#semana").addEventListener("click", (e) => {
  const f = e.target.closest(".ficha"); if (f) return abrirEpisodio(f.dataset.id);
  const a = e.target.closest(".anadir"); if (a) abrirEpisodio(null, a.dataset.fecha);
});

// ---------- tablero ----------
function pintarTablero() {
  const q = $("#buscar").value.trim().toLowerCase();
  const pasa = (e) => !q || e.titulo.toLowerCase().includes(q) || (temas.find((t) => t.id === e.tema_id)?.titulo ?? "").toLowerCase().includes(q);
  $("#tablero").innerHTML = ESTADOS.map(([k, n]) => {
    const eps = episodios.filter((e) => e.estado === k && pasa(e));
    return `<div class="columna"><h4><span class="chip e-${k}">${n}</span><small>${eps.length}</small></h4>
      ${eps.map((e) => ficha(e).replace("</b>", `</b><div class="meta"><span>${esc(e.fecha_publicacion ?? "Sin fecha")}</span></div>`)).join("")}</div>`;
  }).join("");
}
$("#buscar").addEventListener("input", pintarTablero);
$("#tablero").addEventListener("click", (e) => { const f = e.target.closest(".ficha"); if (f) abrirEpisodio(f.dataset.id); });

// ---------- editor de episodio ----------
$("#ep-perma").innerHTML = `<option value="">—</option>` + PERMA.map((x) => `<option>${x}</option>`).join("");
$("#ep-fortaleza").innerHTML = `<option value="">—</option>` + VIA.map((x) => `<option>${x}</option>`).join("");
$("#ep-estado").innerHTML = ESTADOS.map(([k, n]) => `<option value="${k}">${n}</option>`).join("");
$("#ep-campos").innerHTML = CAMPOS.map(([k, n, filas, ancho]) => `
  <div class="campo ${ancho ? "ancho" : ""}">
    <label><span class="campo-cab">${n}<button type="button" class="copiar" data-copiar="${k}">Copiar</button></span>
    ${filas > 1 ? `<textarea id="ep-${k}" rows="${filas}"></textarea>` : `<input id="ep-${k}">`}</label>
  </div>`).join("");
$("#ep-campos").addEventListener("click", (e) => { const b = e.target.closest("[data-copiar]"); if (b) copiar($(`#ep-${b.dataset.copiar}`).value); });

function abrirEpisodio(id, fecha) {
  episodioAbierto = id ? episodios.find((e) => e.id === id) : null;
  const ep = episodioAbierto ?? { estado: "idea", fecha_publicacion: fecha ?? null, hora_publicacion: ajustes?.hora_publicacion };
  $("#ep-tema").innerHTML = `<option value="">—</option>` + temas.map((t) => `<option value="${t.id}">${esc(t.titulo)}</option>`).join("");
  $("#ep-titulo").value = ep.titulo ?? "";
  $("#ep-estado").value = ep.estado;
  $("#ep-fecha").value = ep.fecha_publicacion ?? "";
  $("#ep-hora").value = ep.hora_publicacion?.slice(0, 5) ?? "";
  $("#ep-tema").value = ep.tema_id ?? "";
  CAMPOS.forEach(([k]) => ($(`#ep-${k}`).value = ep[k] ?? ""));
  $("#ep-formato").value = ep.formato ?? "dialogo";
  for (const k of ["perma", "fortaleza"]) {
    const sel = $(`#ep-${k}`);
    if (ep[k] && ![...sel.options].some((o) => o.value === ep[k])) sel.add(new Option(ep[k], ep[k]));
    sel.value = ep[k] ?? "";
  }
  $("#ep-paso_forte").value = ep.paso_forte ?? "";
  $("#ep-escenario").value = ep.escenario ?? "";
  $("#dl-escenarios").innerHTML = escenarios.map((x) => `<option value="${esc(x.nombre)}">`).join("");
  $("#ep-cancion").innerHTML = `<option value="">—</option>` + canciones.map((x) => `<option value="${x.id}">${esc(x.titulo)}</option>`).join("");
  $("#ep-cancion").value = ep.cancion_id ?? "";
  $("#ep-borrar").hidden = !episodioAbierto;
  $("#ep-produccion").hidden = !episodioAbierto;
  $("#ep-audios").innerHTML = "";
  $("#ep-montaje").hidden = !episodioAbierto;
  $("#ep-video").hidden = true; $("#ep-video").innerHTML = ""; $("#ep-mont-estado").hidden = true;
  if (episodioAbierto) { pintarAudios(episodioAbierto.id); pintarImagenes(episodioAbierto.id); revisarClips(episodioAbierto.id); }
  $("#dlg-episodio").showModal();
}

async function pintarAudios(epId) {
  const caja = $("#ep-audios");
  const { data } = await sb.from("estudio_audios").select("*").eq("episodio_id", epId).order("orden");
  const filas = await Promise.all((data ?? []).map(async (a) => {
    const nombre = a.archivo_path.split("/").pop();
    const [ver, bajar] = await Promise.all([urlFirmada(a.archivo_path), urlFirmada(a.archivo_path, nombre)]);
    return `<div class="audio-fila"><span class="quien">${a.orden}. ${esc(a.personaje)}</span>
      <audio controls preload="none" src="${ver}"></audio><a class="btn texto" href="${bajar}">Descargar</a>
      <small>${esc(a.texto)}</small></div>`;
  }));
  const cancion = canciones.find((c) => c.id === $("#ep-cancion").value);
  if (cancion?.archivo_path) {
    const [ver, bajar] = await Promise.all([urlFirmada(cancion.archivo_path), urlFirmada(cancion.archivo_path, cancion.archivo_path.split("/").pop())]);
    filas.push(`<div class="audio-fila"><span class="quien">🎵 Música</span><audio controls preload="none" src="${ver}"></audio><a class="btn texto" href="${bajar}">Descargar</a><small>${esc(cancion.titulo)}</small></div>`);
  }
  caja.innerHTML = filas.join("") || `<p class="ayuda" style="margin:0">Aún no hay audios. Guarda el guion y pulsa «Generar voces».</p>`;
}
$("#ep-cancion").addEventListener("change", () => episodioAbierto && pintarAudios(episodioAbierto.id));

$("#ep-voces").addEventListener("click", async () => {
  if (!episodioAbierto) return;
  if ($("#ep-guion").value.trim() !== (episodioAbierto.guion ?? "").trim()) return toast("Guarda primero los cambios del guion", true);
  if (!confirm("Se crearán las voces de todo el diálogo con tu ElevenLabs (gasta créditos). Si ya había voces, se sustituyen. ¿Seguimos?")) return;
  const b = $("#ep-voces"); b.disabled = true; b.textContent = "Creando voces…";
  try {
    const r = await invocar("elevenlabs", { accion: "voces", episodio_id: episodioAbierto.id });
    toast(`${r.audios.length} audios creados` + (r.omitidos?.length ? ` (sin voz: ${r.omitidos.join(", ")})` : ""));
    pintarAudios(episodioAbierto.id);
  } catch (err) { toast("Voces: " + err.message, true); }
  finally { b.disabled = false; b.textContent = "Generar voces"; }
});

$("#ep-crear-musica").addEventListener("click", async () => {
  if (!episodioAbierto) return;
  if (!confirm("Se creará una música original de 30 s para este episodio con Eleven Music (gasta créditos). ¿Seguimos?")) return;
  const b = $("#ep-crear-musica"); b.disabled = true; b.textContent = "Componiendo… (hasta 1 min)";
  try {
    const r = await invocar("elevenlabs", {
      accion: "musica", episodio_id: episodioAbierto.id, titulo: "Música · " + $("#ep-titulo").value,
      estilo: "según la descripción", animo: "cálido y con humor", duracion_s: 30, prompt: $("#ep-musica").value.trim(),
    });
    canciones.unshift(r.cancion); episodioAbierto.cancion_id = r.cancion.id;
    $("#ep-cancion").add(new Option(r.cancion.titulo, r.cancion.id)); $("#ep-cancion").value = r.cancion.id;
    pintarCanciones(); pintarAudios(episodioAbierto.id); toast("Música creada");
  } catch (err) { toast("Música: " + err.message, true); }
  finally { b.disabled = false; b.textContent = "Crear música para este episodio"; }
});
$("#form-episodio").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fila = {
    titulo: $("#ep-titulo").value.trim() || "Episodio sin título",
    estado: $("#ep-estado").value,
    fecha_publicacion: $("#ep-fecha").value || null,
    hora_publicacion: $("#ep-hora").value || null,
    tema_id: $("#ep-tema").value || null,
    formato: $("#ep-formato").value,
    perma: $("#ep-perma").value || null,
    fortaleza: $("#ep-fortaleza").value || null,
    paso_forte: $("#ep-paso_forte").value.trim() || null,
    escenario: $("#ep-escenario").value.trim() || null,
    cancion_id: $("#ep-cancion").value || null,
  };
  CAMPOS.forEach(([k]) => (fila[k] = $(`#ep-${k}`).value.trim() || null));
  const q = episodioAbierto ? sb.from("estudio_episodios").update(fila).eq("id", episodioAbierto.id) : sb.from("estudio_episodios").insert(fila);
  const { error } = await q;
  if (error) return toast(error.message, true);
  $("#dlg-episodio").close(); toast("Guardado"); cargarEpisodios();
});
$("#ep-borrar").addEventListener("click", async () => {
  if (!episodioAbierto || !confirm("¿Borrar este episodio? No se puede deshacer.")) return;
  const { error } = await sb.from("estudio_episodios").delete().eq("id", episodioAbierto.id);
  if (error) return toast(error.message, true);
  $("#dlg-episodio").close(); toast("Borrado"); cargarEpisodios();
});
$("#ep-copiar-todo").addEventListener("click", () => {
  const partes = [`# ${$("#ep-titulo").value}`].concat(
    CAMPOS.map(([k, n]) => ($(`#ep-${k}`).value ? `## ${n}\n${$(`#ep-${k}`).value}` : "")).filter(Boolean));
  copiar(partes.join("\n\n"));
});
$$("[data-cerrar]").forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));

$("#btn-nuevo").addEventListener("click", () => abrirEpisodio(null, iso(lunesActual)));

// ---------- generar con IA ----------
$("#btn-generar").addEventListener("click", async () => {
  const n = ajustes?.episodios_por_semana ?? 3;
  const nomSerie = $("#gen-serie").selectedOptions[0]?.textContent.replace(/^Serie:\s*/, "") ?? "";
  if (!confirm(`La IA preparará ${n} ${$("#gen-serie").value ? "capítulos nuevos de «" + nomSerie + "» (sigue la historia)" : "episodios"} para la semana que viene (se usa tu clave de la API de Claude). ¿Seguimos?`)) return;
  const b = $("#btn-generar"); b.disabled = true; b.textContent = "Generando… (hasta 1-2 min)";
  try {
    const serieId = $("#gen-serie").value || undefined;
    const { data, error } = await sb.functions.invoke("generar-episodios", { body: { cantidad: n, formato: $("#gen-formato").value, serie_id: serieId } });
    if (error) {
      let detalle = error.message;
      try { detalle = (await error.context.json()).error ?? detalle; } catch { /* */ }
      throw new Error(detalle);
    }
    toast(`Listo: ${data.creados?.length ?? 0} episodios nuevos`);
    temas = (await sb.from("estudio_temas").select("*").order("created_at")).data ?? temas;
    lunesActual = sumar(lunesDe(new Date()), 7);
    await cargarEpisodios(); pintarTemas();
  } catch (err) {
    toast("No se pudo generar: " + err.message, true);
  } finally { b.disabled = false; b.textContent = "✨ Generar semana con IA"; }
});

// ---------- ajustes ----------
function pintarAjustes() {
  if (!ajustes) return;
  $("#aj-serie").value = ajustes.serie;
  $("#aj-n").value = ajustes.episodios_por_semana;
  $("#aj-hora").value = ajustes.hora_publicacion?.slice(0, 5);
  $("#aj-idioma").value = ajustes.idioma;
  $("#aj-tono").value = ajustes.tono;
  $("#aj-dias").innerHTML = DIAS.map(([k, n]) => `<label><input type="checkbox" value="${k}" ${ajustes.dias_publicacion.includes(k) ? "checked" : ""}>${n}</label>`).join("");
  pintarPersonajes(); pintarTemas();
}
$("#form-ajustes").addEventListener("submit", async (e) => {
  e.preventDefault();
  const cambios = {
    serie: $("#aj-serie").value.trim() || "Dos abuelos, dos mundos",
    episodios_por_semana: Number($("#aj-n").value) || 3,
    hora_publicacion: $("#aj-hora").value || "18:00",
    idioma: $("#aj-idioma").value,
    tono: $("#aj-tono").value.trim(),
    dias_publicacion: $$("#aj-dias input:checked").map((i) => i.value),
  };
  const { data, error } = await sb.from("estudio_ajustes").update(cambios).eq("owner", usuario.id).select().single();
  if (error) return toast(error.message, true);
  ajustes = data; $("#nombre-serie").textContent = ajustes.serie; toast("Ajustes guardados");
});

function pintarPersonajes() {
  $("#lista-personajes").innerHTML = personajes.map((p) => `
    <div class="item ${p.activo ? "" : "inactivo"}"><div class="txt"><b>${esc(p.nombre)}</b><small>${esc(p.origen ?? "")} · ${p.voz ? "🎙 voz asignada" : "⚠ sin Voice ID"}</small></div>
    <button class="btn texto" data-editar="${p.id}">Editar</button></div>`).join("") || `<p class="ayuda">Aún no hay personajes.</p>`;
}
$("#lista-personajes").addEventListener("click", (e) => { const b = e.target.closest("[data-editar]"); if (b) abrirPersonaje(b.dataset.editar); });
$("#btn-personaje").addEventListener("click", () => abrirPersonaje(null));
function abrirPersonaje(id) {
  personajeAbierto = id ? personajes.find((p) => p.id === id) : null;
  const p = personajeAbierto ?? { activo: true };
  $("#pe-nombre").value = p.nombre ?? ""; $("#pe-origen").value = p.origen ?? "";
  $("#pe-personalidad").value = p.personalidad ?? ""; $("#pe-visual").value = p.prompt_visual ?? "";
  $("#pe-voz").value = p.voz ?? ""; $("#pe-imagen").value = p.imagen_ref_url ?? ""; $("#pe-activo").checked = p.activo;
  $("#pe-borrar").hidden = !personajeAbierto;
  $("#dlg-personaje").showModal();
}
$("#form-personaje").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fila = { nombre: $("#pe-nombre").value.trim(), origen: $("#pe-origen").value.trim(), personalidad: $("#pe-personalidad").value.trim(),
    prompt_visual: $("#pe-visual").value.trim(), voz: $("#pe-voz").value.trim(), imagen_ref_url: $("#pe-imagen").value.trim() || null, activo: $("#pe-activo").checked };
  const q = personajeAbierto ? sb.from("estudio_personajes").update(fila).eq("id", personajeAbierto.id) : sb.from("estudio_personajes").insert(fila);
  const { error } = await q; if (error) return toast(error.message, true);
  personajes = (await sb.from("estudio_personajes").select("*").order("created_at")).data ?? [];
  $("#dlg-personaje").close(); pintarPersonajes(); toast("Personaje guardado");
});
$("#pe-borrar").addEventListener("click", async () => {
  if (!personajeAbierto || !confirm("¿Borrar este personaje?")) return;
  await sb.from("estudio_personajes").delete().eq("id", personajeAbierto.id);
  personajes = personajes.filter((p) => p.id !== personajeAbierto.id);
  $("#dlg-personaje").close(); pintarPersonajes();
});

function pintarTemas() {
  $("#categorias").innerHTML = [...new Set(temas.map((t) => t.categoria).filter(Boolean))].map((c) => `<option value="${esc(c)}">`).join("");
  $("#lista-temas").innerHTML = temas.map((t) => `
    <div class="item ${t.activo ? "" : "inactivo"}"><div class="txt"><b>${esc(t.titulo)}</b><small>${esc(t.categoria ?? "")} · usado ${t.veces_usado} ${t.veces_usado === 1 ? "vez" : "veces"}</small></div>
    <button class="btn texto" data-activar="${t.id}">${t.activo ? "Pausar" : "Activar"}</button>
    <button class="btn texto peligro" data-borrar="${t.id}">✕</button></div>`).join("") || `<p class="ayuda">Añade tu primer tema.</p>`;
}
$("#form-tema").addEventListener("submit", async (e) => {
  e.preventDefault();
  const { data, error } = await sb.from("estudio_temas").insert({ titulo: $("#tema-titulo").value.trim(), categoria: $("#tema-cat").value.trim() || null }).select().single();
  if (error) return toast(error.message, true);
  temas.push(data); e.target.reset(); pintarTemas();
});
$("#lista-temas").addEventListener("click", async (e) => {
  const a = e.target.closest("[data-activar]"), b = e.target.closest("[data-borrar]");
  if (a) {
    const t = temas.find((x) => x.id === a.dataset.activar);
    await sb.from("estudio_temas").update({ activo: !t.activo }).eq("id", t.id); t.activo = !t.activo; pintarTemas();
  } else if (b && confirm("¿Borrar este tema?")) {
    await sb.from("estudio_temas").delete().eq("id", b.dataset.borrar);
    temas = temas.filter((x) => x.id !== b.dataset.borrar); pintarTemas();
  }
});

// ---------- montaje del vídeo ----------
const carpetaImg = (epId) => `${usuario.id}/episodios/${epId}/img`;
let imagenesEp = [];
async function pintarImagenes(epId) {
  const { data } = await sb.storage.from("estudio").list(carpetaImg(epId), { sortBy: { column: "name", order: "asc" } });
  const archivos = (data ?? []).filter((f) => /\.(png|jpe?g|webp)$/i.test(f.name));
  imagenesEp = await Promise.all(archivos.map(async (f) => ({ ruta: `${carpetaImg(epId)}/${f.name}`, url: await urlFirmada(`${carpetaImg(epId)}/${f.name}`) })));
  $("#ep-imgs").innerHTML = imagenesEp.map((x, i) => `<div class="miniatura"><img src="${x.url}" alt=""><span class="num">${i + 1}</span><button type="button" data-quitar-img="${esc(x.ruta)}" title="Quitar">✕</button></div>`).join("");
}
$("#ep-subir-img").addEventListener("change", async (e) => {
  if (!episodioAbierto) return;
  const files = [...e.target.files];
  e.target.value = "";
  let n = imagenesEp.length;
  for (const f of files) {
    n++;
    const ext = (f.name.split(".").pop() || "png").toLowerCase();
    const ruta = `${carpetaImg(episodioAbierto.id)}/${String(n).padStart(2, "0")}-${Date.now()}.${ext}`;
    const { error } = await sb.storage.from("estudio").upload(ruta, f, { contentType: f.type });
    if (error) { toast("Imagen: " + error.message, true); break; }
  }
  pintarImagenes(episodioAbierto.id);
});
$("#ep-imgs").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-quitar-img]"); if (!b || !episodioAbierto) return;
  await sb.storage.from("estudio").remove([b.dataset.quitarImg]);
  pintarImagenes(episodioAbierto.id);
});

// ---------- escenas e interpretación con IA (fal.ai) ----------
const calidadIA = () => $("#ep-calidad")?.value || "pro";
try { const c = localStorage.getItem("estudio_calidad"); if (c && $("#ep-calidad")) $("#ep-calidad").value = c; } catch { /* */ }
$("#ep-calidad")?.addEventListener("change", () => { try { localStorage.setItem("estudio_calidad", calidadIA()); } catch { /* */ } });
const PRECIOS = { pro: { escena: "0,15 $", hablar: "unos 30 s, aprox. 3,5 $" }, estandar: { escena: "0,04 $", hablar: "unos 18 s, aprox. 1 $" } };
$("#ep-escenas-ia").addEventListener("click", async () => {
  if (!episodioAbierto) return;
  if (!($("#ep-prompts_imagen")?.value || episodioAbierto.prompts_imagen)) return toast("Este episodio no tiene prompts de imagen", true);
  if (!confirm(`Se crearán 3-5 imágenes de escenas con fal.ai (${PRECIOS[calidadIA()].escena} cada una). ¿Seguimos?`)) return;
  const b = $("#ep-escenas-ia"); b.disabled = true; b.textContent = "Creando escenas… (hasta 1 min)";
  try {
    const r = await invocar("fal", { accion: "escenas", episodio_id: episodioAbierto.id, calidad: calidadIA() });
    toast(`${r.creadas} escenas creadas` + (r.fallos?.length ? ` (${r.fallos.length} fallaron)` : ""));
    pintarImagenes(episodioAbierto.id);
  } catch (err) { toast("Escenas: " + err.message, true); }
  finally { b.disabled = false; b.textContent = "✨ Crear escenas con IA"; }
});

let vigilaClips = null;
async function revisarClips(epId) {
  clearTimeout(vigilaClips);
  const caja = $("#ep-clips-estado");
  const { data } = await sb.from("estudio_audios").select("clip_estado").eq("episodio_id", epId).not("clip_estado", "is", null);
  const { data: filaMov } = await sb.from("estudio_episodios").select("movimientos").eq("id", epId).maybeSingle();
  const movs = Object.values(filaMov?.movimientos ?? {});
  if (!data?.length && !movs.length) { caja.hidden = true; return; }
  let r = { listos: 0, pendientes: 0, errores: 0 };
  if ((data ?? []).some((x) => x.clip_estado === "pendiente") || movs.some((m) => m.estado === "pendiente")) {
    try { r = await invocar("fal", { accion: "estado", episodio_id: epId }); } catch (err) { caja.textContent = "🗣 " + err.message; caja.hidden = false; return; }
  } else {
    r.listos = (data ?? []).filter((x) => x.clip_estado === "listo").length;
    r.errores = (data ?? []).filter((x) => x.clip_estado === "error").length;
    r.escenas = { listos: movs.filter((m) => m.estado === "listo").length, errores: movs.filter((m) => m.estado === "error").length };
  }
  caja.hidden = false;
  const esc_ = r.escenas && (r.escenas.listos || r.escenas.pendientes || r.escenas.errores)
    ? ` · 🎥 Escenas con movimiento: ${r.escenas.listos} listas` + (r.escenas.pendientes ? `, ${r.escenas.pendientes} en proceso` : "") + (r.escenas.errores ? `, ${r.escenas.errores} con error (vuelve a pulsar para reintentar)` : "")
    : "";
  caja.textContent = (r.pendientes
    ? `⏳ Trabajando: ${r.pendientes} en proceso… (se actualiza solo; puedes cerrar y volver)`
    : `🗣 Momentos animados: ${r.listos} listos` + (r.errores ? `, ${r.errores} con error` : "") + ". Se usarán al montar el vídeo.") + esc_;
  if (r.pendientes && episodioAbierto?.id === epId && $("#dlg-episodio").open) vigilaClips = setTimeout(() => revisarClips(epId), 20000);
}
$("#ep-animar").addEventListener("click", async () => {
  if (!episodioAbierto) return;
  if (!confirm(`Los personajes hablarán en los momentos clave (${PRECIOS[calidadIA()].hablar} por episodio con fal.ai). Tarda unos minutos. ¿Seguimos?`)) return;
  const b = $("#ep-animar"); b.disabled = true; b.textContent = "Enviando…";
  try {
    const r = await invocar("fal", { accion: "animar", episodio_id: episodioAbierto.id, calidad: calidadIA() });
    toast(`${r.enviados} frases enviadas a animar (~${r.segundos_aprox} s)`);
    revisarClips(episodioAbierto.id);
  } catch (err) { toast("Animar: " + err.message, true); }
  finally { b.disabled = false; b.textContent = "🗣 Animar momentos clave"; }
});

$("#ep-mover").addEventListener("click", async () => {
  if (!episodioAbierto) return;
  if (!imagenesEp.length) return toast("Primero crea o sube las imágenes de las escenas", true);
  const n = Math.min(imagenesEp.length, 6);
  if (!confirm(`Cada escena se convertirá en un plano de cine de 5 s (${n} escenas × 0,35 $ ≈ ${(n * 0.35).toFixed(2).replace(".", ",")} $). Tarda unos minutos; puedes cerrar y volver. ¿Seguimos?`)) return;
  const b = $("#ep-mover"); b.disabled = true; b.textContent = "Enviando…";
  try {
    const r = await invocar("fal", { accion: "mover_escenas", episodio_id: episodioAbierto.id });
    toast(r.enviados ? `${r.enviados} escenas enviadas a dar movimiento` : "Esas escenas ya tienen movimiento (o están en proceso)");
    revisarClips(episodioAbierto.id, true);
  } catch (err) { toast("Movimiento: " + err.message, true); }
  finally { b.disabled = false; b.textContent = "🎥 Dar movimiento a las escenas"; }
});

function sacarLeccion(ep) {
  const limpia = (l) => l.replace(/^[^:«]{1,30}:\s*/, "").replace(/\[[^\]]*\]/g, "").replace(/[\[\]]/g, "").replace(/^[«"\s]+|[»"\s]+$/g, "").trim();
  const lineas = String(ep.guion ?? "").split(/\r?\n/).map(limpia);
  const es = lineas.find((l) => /hoy aprendemos/i.test(l));
  const fr = lineas.find((l) => /aujourd.hui,? on apprend/i.test(l));
  if (es && fr && es === fr) return es;                 // la misma línea trae las dos: no repetir
  if (es || fr) return [es, fr].filter(Boolean).join(" / ");
  return ep.gancho || ep.titulo;
}

$("#ep-montar").addEventListener("click", async () => {
  if (!episodioAbierto) return;
  const ep = episodioAbierto;
  const { data: audios } = await sb.from("estudio_audios").select("*").eq("episodio_id", ep.id).order("orden");
  if (!audios?.length) return toast("Primero pulsa «Generar voces»", true);
  const lineas = await Promise.all(audios.map(async (a) => ({
    personaje: a.personaje, texto: a.texto, url: await urlFirmada(a.archivo_path),
    clip: a.clip_estado === "listo" && a.clip_path ? await urlFirmada(a.clip_path) : null,
  })));
  const cancion = canciones.find((c) => c.id === ($("#ep-cancion").value || ep.cancion_id));
  const musica = cancion?.archivo_path ? await urlFirmada(cancion.archivo_path) : null;
  let imgs = imagenesEp.map((x) => x.url);
  // planos con movimiento (mismo orden que las imágenes)
  const { data: filaMov } = await sb.from("estudio_episodios").select("movimientos").eq("id", ep.id).maybeSingle();
  const movMap = filaMov?.movimientos ?? {};
  const movimientos = await Promise.all(imagenesEp.map(async (x) => {
    const m = movMap[x.ruta.split("/").pop()];
    return m?.estado === "listo" && m.clip_path ? await urlFirmada(m.clip_path) : null;
  }));
  const porPersonaje = true;   // siempre: retrato de quien habla, alternando con las escenas del episodio
  const norm_ = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const retratos = Object.fromEntries(personajes.filter((p) => p.activo && p.imagen_ref_url).map((p) => [norm_(p.nombre), p.imagen_ref_url]));
  // (sin escenas propias se usan solo los retratos)

  const b = $("#ep-montar"); b.disabled = true;
  const caja = $("#ep-mont-estado"); caja.hidden = false; $("#ep-video").hidden = true;
  try {
    const res = await montarVideo({
      imagenes: imgs, movimientos, lineas, musica, retratos, porPersonaje,
      titulo: ep.titulo, leccion: sacarLeccion(ep), reto: ep.reto,
      serie: seriesLista.find((s) => s.id === ep.serie_id)?.nombre ?? ajustes?.serie,
      retoTitulo: ep.serie_id ? "💬 TE PREGUNTAMOS" : "✨ RETO",
      // en la serie de las amigas, Mama Uwase habla por videollamada desde Kigali (hasta que viaja, cap. 18) y Keza sostiene el móvil
      llamada: ep.serie_id && (ep.capitulo ?? 0) < 18 ? ["mama uwase", "uwase"] : [],
      receptor: "Keza",
      continuara: ep.serie_id ? (() => {
        const sig = temas.find((t) => t.serie_id === ep.serie_id && t.orden === (ep.capitulo ?? 0) + 1);
        return sig ? "Continuará… Próximo capítulo: «" + String(sig.titulo).replace(/^Cap\.\s*\d+\s*·\s*/, "") + "»" : "Continuará…";
      })() : null,
      archivo: (ep.formato ?? $("#ep-formato").value) === "archivo",
      alProgreso: (f, txt) => { caja.querySelector("span").style.width = Math.round(f * 100) + "%"; caja.querySelector("small").textContent = `${txt} ${Math.round(f * 100)}%`; },
    });
    const url = URL.createObjectURL(res.blob);
    const base = (ep.titulo || "episodio").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/(^-|-$)/g, "").toLowerCase();
    const mb = (b) => (b.size / 1048576).toFixed(1) + " MB";
    const ligero = res.ligero ? `<a class="btn" href="${URL.createObjectURL(res.ligero)}" download="${base}-ligero.${res.ext}">⬇ Versión ligera (${mb(res.ligero)})</a>` : "";
    const mp3 = res.mp3 ? `<a class="btn" href="${URL.createObjectURL(res.mp3)}" download="${base}.mp3">🎧 Solo audio MP3 (${mb(res.mp3)})</a>` : "";
    $("#ep-video").innerHTML = `<video src="${url}" controls playsinline></video>
      <div class="acc-video"><b>✅ Vídeo montado</b><small>Alta calidad · ${mb(res.blob)} · ${res.ext.toUpperCase()}</small>
      <a class="btn primario" href="${url}" download="${base}.${res.ext}">⬇ Descargar vídeo (alta calidad)</a>
      ${ligero}${mp3}
      <small class="ayuda">Alta calidad para YouTube/TikTok; la ligera para WhatsApp o enviar; el MP3 para escuchar o radio. Revísalo y, si te gusta, pásalo a «Vídeo listo».</small></div>`;
    $("#ep-video").hidden = false; caja.hidden = true;
    toast("¡Vídeo montado!");
  } catch (err) { toast("Montaje: " + err.message, true); caja.hidden = true; }
  finally { b.disabled = false; }
});

// ---------- banco de canciones ----------
async function pintarCanciones() {
  const caja = $("#lista-canciones");
  if (!canciones.length) { caja.innerHTML = `<p class="ayuda">Aún no hay canciones. Crea la primera.</p>`; return; }
  canciones.sort((a, b) => Number(b.favorita) - Number(a.favorita));
  const filas = await Promise.all(canciones.map(async (c) => {
    const nombre = c.archivo_path?.split("/").pop() ?? "cancion.mp3";
    const [ver, bajar] = c.archivo_path ? await Promise.all([urlFirmada(c.archivo_path), urlFirmada(c.archivo_path, nombre)]) : ["", ""];
    return `<div class="item col"><div class="fila" style="margin:0;align-items:center">
        <div class="txt"><b>${c.favorita ? '<span class="estrella">★</span> ' : ""}${esc(c.titulo)}</b><small>${c.origen ? "🎤 " + esc(c.origen) + " · " : "🤖 Eleven Music · "}${esc(c.estilo ?? "")}${c.animo ? " · " + esc(c.animo) : ""}${c.duracion_s ? " · " + c.duracion_s + " s" : ""}${c.licencia ? "<br>📄 " + esc(c.licencia) : ""}</small></div>
        <div class="acc"><button class="btn texto" data-fav="${c.id}">${c.favorita ? "Quitar ★" : "★"}</button>
        <a class="btn texto" href="${bajar}">Descargar</a><button class="btn texto peligro" data-borrar-cancion="${c.id}">✕</button></div></div>
        <audio controls preload="none" src="${ver}"></audio></div>`;
  }));
  caja.innerHTML = filas.join("");
}
$("#form-cancion-propia").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = $("#cp-archivo").files[0]; if (!f) return;
  if (f.size > 50 * 1048576) return toast("El archivo pasa de 50 MB. Usa MP3.", true);
  const b = $("#btn-cancion-propia"); b.disabled = true; b.textContent = "Subiendo…";
  try {
    const dur = await new Promise((ok) => { const a = new Audio(); a.preload = "metadata"; a.onloadedmetadata = () => ok(Math.round(a.duration) || null); a.onerror = () => ok(null); a.src = URL.createObjectURL(f); });
    const limpio = f.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9.]+/g, "-");
    const ruta = `${usuario.id}/canciones/propias/${Date.now()}-${limpio}`;
    const { error: eS } = await sb.storage.from("estudio").upload(ruta, f, { contentType: f.type || "audio/mpeg" });
    if (eS) throw eS;
    const { data, error } = await sb.from("estudio_canciones").insert({
      titulo: $("#cp-titulo").value.trim(), estilo: $("#cp-estilo").value.trim() || null,
      origen: $("#cp-origen").value.trim(), licencia: $("#cp-licencia").value.trim() || null,
      duracion_s: dur, archivo_path: ruta,
    }).select().single();
    if (error) throw error;
    canciones.unshift(data); pintarCanciones(); e.target.reset(); toast("Canción subida al banco 🎵");
  } catch (err) { toast("No se pudo subir: " + (err.message ?? err), true); }
  finally { b.disabled = false; b.textContent = "Subir al banco"; }
});
$("#form-cancion").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!confirm("Se creará una canción original con Eleven Music (gasta créditos de ElevenLabs). ¿Seguimos?")) return;
  const b = $("#btn-cancion"); b.disabled = true; b.textContent = "Componiendo… (hasta 1 min)";
  try {
    const estilo = $("#can-estilo").value, animo = $("#can-animo").value;
    const r = await invocar("elevenlabs", { accion: "musica", estilo, animo, duracion_s: Number($("#can-dur").value),
      titulo: $("#can-titulo").value.trim() || `${estilo} · ${animo}`, prompt: $("#can-extra").value.trim() });
    canciones.unshift(r.cancion); $("#can-titulo").value = ""; $("#can-extra").value = "";
    pintarCanciones(); toast("Canción creada");
  } catch (err) { toast("Música: " + err.message, true); }
  finally { b.disabled = false; b.textContent = "Crear canción"; }
});
$("#lista-canciones").addEventListener("click", async (e) => {
  const f = e.target.closest("[data-fav]"), d = e.target.closest("[data-borrar-cancion]");
  if (f) {
    const c = canciones.find((x) => x.id === f.dataset.fav);
    await sb.from("estudio_canciones").update({ favorita: !c.favorita }).eq("id", c.id); c.favorita = !c.favorita; pintarCanciones();
  } else if (d && confirm("¿Borrar esta canción? No se puede deshacer.")) {
    const c = canciones.find((x) => x.id === d.dataset.borrarCancion);
    if (c.archivo_path) await sb.storage.from("estudio").remove([c.archivo_path]);
    await sb.from("estudio_canciones").delete().eq("id", c.id);
    canciones = canciones.filter((x) => x.id !== c.id); pintarCanciones();
  }
});

// ---------- banco de escenarios ----------
function pintarEscenarios() {
  $("#lista-escenarios").innerHTML = escenarios.map((x) => `
    <div class="item"><div class="txt"><b>${esc(x.nombre)}</b><small>${esc(x.prompt_visual ?? "")}</small>
      <small>${x.imagen_url ? `<a href="${esc(x.imagen_url)}" target="_blank" rel="noopener">Imagen</a> ` : ""}${x.clip_url ? `<a href="${esc(x.clip_url)}" target="_blank" rel="noopener">Clip</a>` : ""}</small></div>
      <button class="btn texto" data-copiar-esc="${x.id}">Copiar prompt</button>
      <button class="btn texto peligro" data-borrar-esc="${x.id}">✕</button></div>`).join("") || `<p class="ayuda">Añade tu primer escenario.</p>`;
}
$("#form-escenario").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fila = { nombre: $("#esc-nombre").value.trim(), prompt_visual: $("#esc-prompt").value.trim() || null,
    imagen_url: $("#esc-imagen").value.trim() || null, clip_url: $("#esc-clip").value.trim() || null };
  const { data, error } = await sb.from("estudio_escenarios").insert(fila).select().single();
  if (error) return toast(error.message, true);
  escenarios.push(data); e.target.reset(); pintarEscenarios();
});
$("#lista-escenarios").addEventListener("click", async (e) => {
  const c = e.target.closest("[data-copiar-esc]"), d = e.target.closest("[data-borrar-esc]");
  if (c) copiar(escenarios.find((x) => x.id === c.dataset.copiarEsc)?.prompt_visual ?? "");
  else if (d && confirm("¿Borrar este escenario?")) {
    await sb.from("estudio_escenarios").delete().eq("id", d.dataset.borrarEsc);
    escenarios = escenarios.filter((x) => x.id !== d.dataset.borrarEsc); pintarEscenarios();
  }
});

// ---------- baúl de los recuerdos ----------
$("#ba-categoria").innerHTML = CATEGORIAS_BAUL.map((c) => `<option>${c}</option>`).join("");
$("#ba-fortaleza").innerHTML = `<option value="">Fortaleza VIA…</option>` + VIA.map((x) => `<option>${x}</option>`).join("");
function pintarBaul() {
  const cats = ["Todos", ...CATEGORIAS_BAUL];
  $("#baul-filtros").innerHTML = cats.map((c) => {
    const n = c === "Todos" ? baul.length : baul.filter((x) => x.categoria === c).length;
    return `<button class="chip-btn ${c === filtroBaul ? "activa" : ""}" data-cat="${esc(c)}">${ICONOS_BAUL[c] ?? "✨"} ${esc(c)} · ${n}</button>`;
  }).join("");
  const lista = baul.filter((x) => filtroBaul === "Todos" || x.categoria === filtroBaul);
  $("#baul-lista").innerHTML = lista.map((x) => `
    <div class="recuerdo">
      ${x.imagen_url ? `<img src="${esc(x.imagen_url)}" alt="" loading="lazy">` : `<span class="icono-cat">${ICONOS_BAUL[x.categoria] ?? "✨"}</span>`}
      <b>${esc(x.nombre)}</b>
      <span class="meta">${esc(x.origen ?? "")}${x.decada ? " · " + esc(x.decada) : ""}</span>
      ${x.evocacion ? `<span class="evoca">«${esc(x.evocacion)}»</span>` : ""}
      <div class="etq">${x.fortaleza ? `<span class="f">💪 ${esc(x.fortaleza)}</span>` : ""}${x.emocion ? `<span>✨ ${esc(x.emocion)}</span>` : ""}</div>
      <div class="acc">
        <button class="btn texto" data-copiar-baul="${x.id}">Copiar prompt</button>
        <button class="btn texto" data-editar-baul="${x.id}">Editar</button>
      </div>
    </div>`).join("") || `<p class="ayuda">No hay recuerdos en esta categoría todavía.</p>`;
}
$("#baul-filtros").addEventListener("click", (e) => { const b = e.target.closest("[data-cat]"); if (b) { filtroBaul = b.dataset.cat; pintarBaul(); } });
$("#baul-lista").addEventListener("click", (e) => {
  const c = e.target.closest("[data-copiar-baul]"), ed = e.target.closest("[data-editar-baul]");
  if (c) copiar(baul.find((x) => x.id === c.dataset.copiarBaul)?.prompt_visual ?? "");
  if (ed) abrirPieza(ed.dataset.editarBaul);
});
$("#btn-baul-nuevo").addEventListener("click", () => abrirPieza(null));
function abrirPieza(id) {
  piezaAbierta = id ? baul.find((x) => x.id === id) : null;
  const x = piezaAbierta ?? { categoria: filtroBaul !== "Todos" ? filtroBaul : CATEGORIAS_BAUL[0] };
  $("#ba-categoria").value = x.categoria; $("#ba-nombre").value = x.nombre ?? ""; $("#ba-origen").value = x.origen ?? "";
  $("#ba-decada").value = x.decada ?? ""; $("#ba-evocacion").value = x.evocacion ?? ""; $("#ba-fortaleza").value = x.fortaleza ?? "";
  $("#ba-emocion").value = x.emocion ?? ""; $("#ba-prompt").value = x.prompt_visual ?? ""; $("#ba-imagen").value = x.imagen_url ?? "";
  $("#ba-borrar").hidden = !piezaAbierta;
  $("#dlg-baul").showModal();
}
$("#form-baul").addEventListener("submit", async (e) => {
  e.preventDefault();
  const v = (id) => $(id).value.trim() || null;
  const fila = { categoria: $("#ba-categoria").value, nombre: $("#ba-nombre").value.trim(), origen: v("#ba-origen"), decada: v("#ba-decada"),
    evocacion: v("#ba-evocacion"), fortaleza: v("#ba-fortaleza"), emocion: v("#ba-emocion"), prompt_visual: v("#ba-prompt"), imagen_url: v("#ba-imagen") };
  const q = piezaAbierta ? sb.from("estudio_baul").update(fila).eq("id", piezaAbierta.id).select().single() : sb.from("estudio_baul").insert(fila).select().single();
  const { data, error } = await q; if (error) return toast(error.message, true);
  baul = piezaAbierta ? baul.map((x) => (x.id === data.id ? data : x)) : [...baul, data];
  $("#dlg-baul").close(); pintarBaul(); toast("Recuerdo guardado");
});
$("#ba-borrar").addEventListener("click", async () => {
  if (!piezaAbierta || !confirm("¿Borrar este recuerdo del baúl?")) return;
  await sb.from("estudio_baul").delete().eq("id", piezaAbierta.id);
  baul = baul.filter((x) => x.id !== piezaAbierta.id); $("#dlg-baul").close(); pintarBaul();
});

iniciar();
