import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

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

let usuario = null, ajustes = null, personajes = [], temas = [], episodios = [];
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
  sb.auth.onAuthStateChange((_e, s) => { if (!s) mostrarLogin(); });
  data.session ? await entrar(data.session.user) : mostrarLogin();
}
function mostrarLogin() { $("#vista-app").hidden = true; $("#vista-login").hidden = false; }

$("#form-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("#login-msg").textContent = "";
  const { data, error } = await sb.auth.signInWithPassword({ email: $("#login-email").value.trim(), password: $("#login-pass").value });
  if (error) { $("#login-msg").textContent = "Correo o contraseña incorrectos."; return; }
  await entrar(data.user);
});
$("#btn-salir").addEventListener("click", () => sb.auth.signOut());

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

async function cargarTodo() {
  const [a, p, t] = await Promise.all([
    sb.from("estudio_ajustes").select("*").maybeSingle(),
    sb.from("estudio_personajes").select("*").order("created_at"),
    sb.from("estudio_temas").select("*").order("created_at"),
  ]);
  if (a.error) { toast("Error al leer la base de datos. ¿Ejecutaste schema.sql?", true); return; }
  ajustes = a.data;
  personajes = p.data ?? []; temas = t.data ?? [];
  if (!ajustes) await sembrar();
  $("#nombre-serie").textContent = ajustes.serie;
  await cargarEpisodios();
  pintarAjustes();
}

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
  ["calendario", "tablero", "ajustes"].forEach((v) => ($(`#panel-${v}`).hidden = v !== b.dataset.vista));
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
  $("#ep-borrar").hidden = !episodioAbierto;
  $("#dlg-episodio").showModal();
}
$("#form-episodio").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fila = {
    titulo: $("#ep-titulo").value.trim() || "Episodio sin título",
    estado: $("#ep-estado").value,
    fecha_publicacion: $("#ep-fecha").value || null,
    hora_publicacion: $("#ep-hora").value || null,
    tema_id: $("#ep-tema").value || null,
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
  if (!confirm(`La IA preparará ${n} episodios para la semana que viene (se usa tu clave de la API de Claude). ¿Seguimos?`)) return;
  const b = $("#btn-generar"); b.disabled = true; b.textContent = "Generando… (hasta 1-2 min)";
  try {
    const { data, error } = await sb.functions.invoke("generar-episodios", { body: { cantidad: n } });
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
    <div class="item ${p.activo ? "" : "inactivo"}"><div class="txt"><b>${esc(p.nombre)}</b><small>${esc(p.origen ?? "")}</small></div>
    <button class="btn texto" data-editar="${p.id}">Editar</button></div>`).join("") || `<p class="ayuda">Aún no hay personajes.</p>`;
}
$("#lista-personajes").addEventListener("click", (e) => { const b = e.target.closest("[data-editar]"); if (b) abrirPersonaje(b.dataset.editar); });
$("#btn-personaje").addEventListener("click", () => abrirPersonaje(null));
function abrirPersonaje(id) {
  personajeAbierto = id ? personajes.find((p) => p.id === id) : null;
  const p = personajeAbierto ?? { activo: true };
  $("#pe-nombre").value = p.nombre ?? ""; $("#pe-origen").value = p.origen ?? "";
  $("#pe-personalidad").value = p.personalidad ?? ""; $("#pe-visual").value = p.prompt_visual ?? "";
  $("#pe-voz").value = p.voz ?? ""; $("#pe-activo").checked = p.activo;
  $("#pe-borrar").hidden = !personajeAbierto;
  $("#dlg-personaje").showModal();
}
$("#form-personaje").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fila = { nombre: $("#pe-nombre").value.trim(), origen: $("#pe-origen").value.trim(), personalidad: $("#pe-personalidad").value.trim(),
    prompt_visual: $("#pe-visual").value.trim(), voz: $("#pe-voz").value.trim(), activo: $("#pe-activo").checked };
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

iniciar();
