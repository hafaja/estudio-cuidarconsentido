// Sala de producción: proyectos (canal propio, artistas, clientes), material real
// (vídeos, fotos, audio) y producciones (videoclip al ritmo de la música o reel libre).
import { montarVideoclip } from "./montaje-clip.js";

export function iniciarProduccion(c) {
  const { sb, $, esc, toast, urlFirmada } = c;
  let proyectos = [], material = [], producciones = [], proyecto = null, prodAbierta = null, seleccion = [];
  const urls = new Map();
  const url = async (ruta) => { if (!urls.has(ruta)) urls.set(ruta, await urlFirmada(ruta)); return urls.get(ruta); };
  const TIPOS = { canal: "📺 Canal propio", artista: "🎤 Artista", cliente: "💼 Cliente" };

  async function cargar() {
    const { data } = await sb.from("estudio_proyectos").select("*").order("created_at");
    proyectos = data ?? [];
    const guardado = localStorage.getItem("estudio_proyecto");
    proyecto = proyectos.find((p) => p.id === guardado) ?? proyectos[0] ?? null;
    pintarProyectos();
    await cargarProyecto();
  }
  function pintarProyectos() {
    $("#pr-proyecto").innerHTML = proyectos.map((p) => `<option value="${p.id}" ${p.id === proyecto?.id ? "selected" : ""}>${esc(p.nombre)} · ${TIPOS[p.tipo] ?? ""}</option>`).join("");
    $("#pr-desc").textContent = proyecto?.descripcion ?? "";
    $("#pr-permiso").textContent = proyecto?.permiso ? "📄 Permiso: " + proyecto.permiso : "⚠️ Anota el permiso del artista (botón Editar).";
  }
  async function cargarProyecto() {
    if (!proyecto) { $("#pr-material").innerHTML = ""; $("#pr-lista").innerHTML = ""; return; }
    try { localStorage.setItem("estudio_proyecto", proyecto.id); } catch { /* */ }
    const [m, p] = await Promise.all([
      sb.from("estudio_material").select("*").eq("proyecto_id", proyecto.id).order("created_at"),
      sb.from("estudio_producciones").select("*").eq("proyecto_id", proyecto.id).order("created_at", { ascending: false }),
    ]);
    material = m.data ?? []; producciones = p.data ?? [];
    await pintarMaterial(); pintarProducciones(); cerrarEditor();
  }

  // ---------- proyectos ----------
  $("#pr-proyecto").addEventListener("change", async (e) => { proyecto = proyectos.find((p) => p.id === e.target.value); pintarProyectos(); await cargarProyecto(); });
  $("#pr-nuevo").addEventListener("click", async () => {
    const nombre = prompt("Nombre del proyecto (artista, cliente o canal):"); if (!nombre?.trim()) return;
    const tipo = confirm("¿Es un artista o cliente externo? (Aceptar = sí; Cancelar = canal propio)") ? "artista" : "canal";
    const { data, error } = await sb.from("estudio_proyectos").insert({ nombre: nombre.trim(), tipo }).select().single();
    if (error) return toast(error.message, true);
    proyectos.push(data); proyecto = data; pintarProyectos(); await cargarProyecto(); toast("Proyecto creado");
  });
  $("#pr-editar").addEventListener("click", async () => {
    if (!proyecto) return;
    const descripcion = prompt("Descripción del proyecto:", proyecto.descripcion ?? ""); if (descripcion === null) return;
    const permiso = prompt("Permiso del artista (qué ha autorizado y cuándo):", proyecto.permiso ?? ""); if (permiso === null) return;
    const { data, error } = await sb.from("estudio_proyectos").update({ descripcion, permiso }).eq("id", proyecto.id).select().single();
    if (error) return toast(error.message, true);
    Object.assign(proyecto, data); pintarProyectos(); toast("Proyecto actualizado");
  });

  // ---------- material ----------
  const tipoDe = (f) => f.type.startsWith("video") || /\.(mp4|mov|webm|m4v)$/i.test(f.name) ? "video" : f.type.startsWith("image") ? "imagen" : "audio";
  function medir(f, tipo) {
    return new Promise((ok) => {
      if (tipo === "imagen") return ok({ dur: null, valido: true });
      const el = document.createElement(tipo === "video" ? "video" : "audio");
      el.preload = "metadata"; el.muted = true;
      el.onloadedmetadata = () => ok({ dur: el.duration, valido: tipo !== "video" || el.videoWidth > 0 });
      el.onerror = () => ok({ dur: null, valido: false });
      el.src = URL.createObjectURL(f);
      setTimeout(() => ok({ dur: null, valido: false }), 15000);
    });
  }
  $("#pr-subir").addEventListener("change", async (e) => {
    if (!proyecto) return toast("Crea o elige un proyecto primero", true);
    const files = [...e.target.files]; e.target.value = "";
    const estado = $("#pr-subiendo"); estado.hidden = false;
    let ok = 0;
    for (const [i, f] of files.entries()) {
      estado.textContent = `Subiendo ${i + 1} de ${files.length}: ${f.name}…`;
      if (f.size > 50 * 1048576) { toast(`${f.name} pasa de 50 MB: súbelo más corto o comprimido`, true); continue; }
      const tipo = tipoDe(f);
      const { dur, valido } = await medir(f, tipo);
      if (!valido) toast(`${f.name}: el navegador no lo reproduce (¿vídeo HEVC del iPhone?). Pásalo a MP4 normal.`, true);
      const limpio = f.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9.]+/g, "-");
      const ruta = `${c.usuario().id}/proyectos/${proyecto.id}/${Date.now()}-${limpio}`;
      const { error: eS } = await sb.storage.from("estudio").upload(ruta, f, { contentType: f.type || undefined });
      if (eS) { toast(`${f.name}: ${eS.message}`, true); continue; }
      const { data, error } = await sb.from("estudio_material").insert({ proyecto_id: proyecto.id, tipo, titulo: f.name, archivo_path: ruta, duracion_s: dur ? Math.round(dur * 10) / 10 : null }).select().single();
      if (error) { toast(error.message, true); continue; }
      material.push(data); ok++;
    }
    estado.hidden = true;
    if (ok) { toast(`${ok} archivo(s) subidos`); await pintarMaterial(); if (prodAbierta) await pintarSeleccion(); }
  });
  async function pintarMaterial() {
    const caja = $("#pr-material");
    if (!material.length) { caja.innerHTML = `<p class="ayuda">Aún no hay material. Sube vídeos, fotos o la canción.</p>`; return; }
    const html = await Promise.all(material.map(async (m) => {
      const u = await url(m.archivo_path);
      const vista = m.tipo === "video" ? `<video src="${u}#t=0.5" muted preload="metadata" playsinline></video>`
        : m.tipo === "imagen" ? `<img src="${u}" alt="" loading="lazy">` : `<div class="audio-ico">🎵</div>`;
      return `<div class="mat" title="${esc(m.titulo ?? "")}">${vista}
        <small>${m.tipo === "video" ? "🎥" : m.tipo === "imagen" ? "📷" : "🎵"} ${esc((m.titulo ?? "").slice(0, 22))}${m.duracion_s ? " · " + Math.round(m.duracion_s) + " s" : ""}</small>
        <button type="button" class="quitar" data-borrar-mat="${m.id}" aria-label="Borrar">✕</button></div>`;
    }));
    caja.innerHTML = html.join("");
  }
  $("#pr-material").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-borrar-mat]"); if (!b) return;
    const m = material.find((x) => x.id === b.dataset.borrarMat);
    if (!m || !confirm(`¿Borrar «${m.titulo}» del proyecto? No se puede deshacer.`)) return;
    await sb.storage.from("estudio").remove([m.archivo_path]);
    await sb.from("estudio_material").delete().eq("id", m.id);
    material = material.filter((x) => x.id !== m.id); await pintarMaterial(); if (prodAbierta) await pintarSeleccion();
  });

  // ---------- producciones ----------
  function pintarProducciones() {
    $("#pr-lista").innerHTML = producciones.map((p) => `<div class="item">
      <div style="flex:1;min-width:0"><b>${p.formato === "reel" ? "📱" : "🎬"} ${esc(p.titulo)}</b>
      <small class="ayuda" style="display:block">${p.formato === "reel" ? "Reel" : "Videoclip"} · ${p.orientacion} · ${(p.material_ids ?? []).length} planos elegidos · ${esc(p.estado)}</small></div>
      <button class="btn texto" data-abrir-prod="${p.id}">Abrir</button></div>`).join("") || `<p class="ayuda">Todavía no hay producciones en este proyecto.</p>`;
  }
  $("#pr-lista").addEventListener("click", (e) => { const b = e.target.closest("[data-abrir-prod]"); if (b) abrirEditor(producciones.find((p) => p.id === b.dataset.abrirProd)); });
  $("#pr-nueva-clip").addEventListener("click", () => abrirEditor({ formato: "videoclip", titulo: "", artista: proyecto?.tipo === "artista" ? proyecto.nombre : "", orientacion: "vertical", ritmo: "energico", inicio_s: 0, material_ids: [] }));
  $("#pr-nueva-reel").addEventListener("click", () => abrirEditor({ formato: "reel", titulo: "", artista: "", orientacion: "vertical", ritmo: "suave", inicio_s: 0, material_ids: [] }));

  function cerrarEditor() { prodAbierta = null; $("#pr-editor").hidden = true; }
  $("#pr-cerrar").addEventListener("click", cerrarEditor);

  async function abrirEditor(p) {
    if (!proyecto) return toast("Crea o elige un proyecto primero", true);
    prodAbierta = p; seleccion = [...(p.material_ids ?? [])];
    $("#pr-editor").hidden = false;
    $("#pr-ed-titulo").textContent = p.id ? "Editar producción" : p.formato === "reel" ? "Nuevo reel" : "Nuevo videoclip";
    $("#pf-titulo").value = p.titulo ?? ""; $("#pf-artista").value = p.artista ?? "";
    $("#pf-formato").value = p.formato; $("#pf-orient").value = p.orientacion; $("#pf-ritmo").value = p.ritmo;
    $("#pf-inicio").value = p.inicio_s ?? 0; $("#pf-dur").value = p.duracion_s ?? "";
    $("#pf-letra").value = p.letra ?? ""; $("#pf-cierre").value = p.cierre ?? "";
    // Audio: canciones del banco + audios/vídeos del proyecto (el MP4 original sirve como canción)
    const canc = c.canciones();
    const opciones = [
      ...material.filter((m) => m.tipo === "audio" || m.tipo === "video").map((m) => ({ v: "m:" + m.id, t: `${m.tipo === "video" ? "🎥" : "🎵"} ${m.titulo} (material del proyecto)` })),
      ...canc.map((x) => ({ v: "c:" + x.id, t: `${x.origen ? "🎤" : "🤖"} ${x.titulo} (banco de canciones)` })),
    ];
    const actual = p.audio_material_id ? "m:" + p.audio_material_id : p.cancion_id ? "c:" + p.cancion_id : "";
    $("#pf-audio").innerHTML = `<option value="">Elige la canción…</option>` + opciones.map((x) => `<option value="${x.v}" ${x.v === actual ? "selected" : ""}>${esc(x.t)}</option>`).join("");
    $("#pr-resultado").hidden = true; $("#pr-resultado").innerHTML = ""; $("#pr-progreso").hidden = true;
    await pintarSeleccion();
    $("#pr-editor").scrollIntoView({ behavior: "smooth" });
  }
  async function pintarSeleccion() {
    const visuales = material.filter((m) => m.tipo !== "audio");
    seleccion = seleccion.filter((id) => visuales.some((m) => m.id === id));
    const html = await Promise.all(visuales.map(async (m) => {
      const u = await url(m.archivo_path), n = seleccion.indexOf(m.id) + 1;
      const vista = m.tipo === "video" ? `<video src="${u}#t=0.5" muted preload="metadata" playsinline></video>` : `<img src="${u}" alt="" loading="lazy">`;
      return `<button type="button" class="mat sel ${n ? "elegido" : ""}" data-sel="${m.id}">${vista}${n ? `<span class="num">${n}</span>` : ""}<small>${m.tipo === "video" ? "🎥" : "📷"} ${esc((m.titulo ?? "").slice(0, 18))}</small></button>`;
    }));
    $("#pf-material").innerHTML = html.join("") || `<p class="ayuda">Sube primero vídeos o fotos al proyecto.</p>`;
    $("#pf-cuenta").textContent = seleccion.length ? `${seleccion.length} elegidos (se usan en este orden, repitiéndose si hace falta)` : "Toca los vídeos y fotos en el orden en que quieres que salgan. Si no eliges ninguno, se usan todos.";
  }
  $("#pf-material").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-sel]"); if (!b) return;
    const id = b.dataset.sel;
    seleccion = seleccion.includes(id) ? seleccion.filter((x) => x !== id) : [...seleccion, id];
    await pintarSeleccion();
  });

  function leerEditor() {
    const audio = $("#pf-audio").value;
    return {
      proyecto_id: proyecto.id, titulo: $("#pf-titulo").value.trim() || "Sin título", artista: $("#pf-artista").value.trim() || null,
      formato: $("#pf-formato").value, orientacion: $("#pf-orient").value, ritmo: $("#pf-ritmo").value,
      inicio_s: Number($("#pf-inicio").value) || 0, duracion_s: Number($("#pf-dur").value) || null,
      letra: $("#pf-letra").value.trim() || null, cierre: $("#pf-cierre").value.trim() || null,
      audio_material_id: audio.startsWith("m:") ? audio.slice(2) : null, cancion_id: audio.startsWith("c:") ? audio.slice(2) : null,
      material_ids: seleccion,
    };
  }
  async function guardar() {
    const datos = leerEditor();
    const q = prodAbierta?.id
      ? sb.from("estudio_producciones").update(datos).eq("id", prodAbierta.id).select().single()
      : sb.from("estudio_producciones").insert(datos).select().single();
    const { data, error } = await q;
    if (error) { toast(error.message, true); return null; }
    const i = producciones.findIndex((p) => p.id === data.id);
    if (i >= 0) producciones[i] = data; else producciones.unshift(data);
    prodAbierta = data; pintarProducciones();
    return data;
  }
  $("#pf-guardar").addEventListener("click", async () => { if (await guardar()) toast("Producción guardada"); });
  $("#pf-borrar").addEventListener("click", async () => {
    if (!prodAbierta?.id) return cerrarEditor();
    if (!confirm("¿Borrar esta producción? El material del proyecto no se borra.")) return;
    await sb.from("estudio_producciones").delete().eq("id", prodAbierta.id);
    producciones = producciones.filter((p) => p.id !== prodAbierta.id); pintarProducciones(); cerrarEditor();
  });

  $("#pf-montar").addEventListener("click", async () => {
    const p = await guardar(); if (!p) return;
    let cancionUrl = null;
    if (p.audio_material_id) { const m = material.find((x) => x.id === p.audio_material_id); if (m) cancionUrl = await url(m.archivo_path); }
    else if (p.cancion_id) { const x = c.canciones().find((y) => y.id === p.cancion_id); if (x?.archivo_path) cancionUrl = await url(x.archivo_path); }
    if (!cancionUrl) return toast("Elige la canción (del banco o un audio/vídeo del proyecto)", true);
    const ids = p.material_ids?.length ? p.material_ids : material.filter((m) => m.tipo !== "audio" && m.id !== p.audio_material_id).map((m) => m.id);
    const mat = await Promise.all(ids.map(async (id) => { const m = material.find((x) => x.id === id); return m ? { url: await url(m.archivo_path), tipo: m.tipo } : null; }));
    const lista = mat.filter(Boolean);
    if (!lista.length) return toast("Sube vídeos o fotos al proyecto", true);
    const b = $("#pf-montar"); b.disabled = true;
    const caja = $("#pr-progreso"); caja.hidden = false; $("#pr-resultado").hidden = true;
    try {
      const res = await montarVideoclip({
        cancion: cancionUrl, material: lista, letra: p.letra, titulo: p.titulo, artista: p.artista, cierre: p.cierre,
        orientacion: p.orientacion, ritmo: p.ritmo, inicio: p.inicio_s, duracion: p.duracion_s,
        alProgreso: (f, txt) => { caja.querySelector("span").style.width = Math.round(f * 100) + "%"; caja.querySelector("small").textContent = `${txt} ${Math.round(f * 100)}%`; },
      });
      const nombre = (p.artista ? p.artista + "-" : "") + p.titulo;
      const base = nombre.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/(^-|-$)/g, "").toLowerCase() + (p.orientacion === "horizontal" ? "-16x9" : "-9x16");
      const mb = (x) => (x.size / 1048576).toFixed(1) + " MB";
      const u = URL.createObjectURL(res.blob);
      $("#pr-resultado").innerHTML = `<video src="${u}" controls playsinline></video>
        <div class="acc-video"><b>✅ Montado</b><small>${res.bpm} BPM · ${res.planos} planos · ${mb(res.blob)}</small>
        <a class="btn primario" href="${u}" download="${base}.${res.ext}">⬇ Alta calidad</a>
        ${res.ligero ? `<a class="btn" href="${URL.createObjectURL(res.ligero)}" download="${base}-ligero.${res.ext}">⬇ Versión ligera (${mb(res.ligero)})</a>` : ""}
        <small class="ayuda">¿No te gusta el orden? Cambia la selección y vuelve a montar: cada vez sale distinto.</small></div>`;
      $("#pr-resultado").hidden = false;
      await sb.from("estudio_producciones").update({ estado: "montado" }).eq("id", p.id);
      p.estado = "montado"; pintarProducciones();
    } catch (err) { toast("No se pudo montar: " + err.message, true); }
    finally { b.disabled = false; caja.hidden = true; }
  });

  return { cargar };
}
