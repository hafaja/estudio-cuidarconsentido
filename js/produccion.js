// Sala de producción: proyectos (canal propio, artistas, clientes), material real
// (vídeos, fotos, audio) y producciones (videoclip al ritmo de la música o reel libre).
import { montarVideoclip } from "./montaje-clip.js";
import { decodificar, aplicarEfecto, mezclar, aMp3 } from "./voz.js";

export function iniciarProduccion(c) {
  const { sb, $, esc, toast, urlFirmada } = c;
  let proyectos = [], material = [], producciones = [], proyecto = null, prodAbierta = null, seleccion = [];
  let procesos = [], vigia = null;   // vídeos que la IA está procesando (nitidez / quitar fondo)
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
    const todo = m.data ?? [];
    material = todo.filter((x) => !x.estado && x.archivo_path); procesos = todo.filter((x) => x.estado);
    producciones = p.data ?? [];
    if (procesos.some((x) => x.estado === "pendiente")) vigilar();
    await pintarMaterial(); pintarProducciones(); cerrarEditor(); pintarVoz();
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
    if (ok) { toast(`${ok} archivo(s) subidos`); await pintarMaterial(); pintarVoz(); if (prodAbierta) await pintarSeleccion(); }
  });
  // CapCut: en Android abre la app (o Google Play si no está); en el ordenador, el editor web
  (() => {
    const a = $("#pr-capcut"); if (!a) return;
    if (/Android/i.test(navigator.userAgent)) {
      a.href = "intent://#Intent;package=com.lemon.lvoverseas;S.browser_fallback_url=" +
        encodeURIComponent("https://play.google.com/store/apps/details?id=com.lemon.lvoverseas") + ";end";
      a.removeAttribute("target");
    } else if (/iPhone|iPad/i.test(navigator.userAgent)) {
      a.href = "https://apps.apple.com/app/capcut-video-editor/id1500855883";
    }
  })();
  // fotos de referencia: personajes y escenas del Banco que tienen imagen
  async function pintarRefs() {
    const sel = $("#ia-refs"); if (!sel) return;
    const elegidas = new Set([...sel.selectedOptions].map((o) => o.dataset.k));
    // primero las fotos del propio proyecto (privadas, siempre disponibles)
    const propias = await Promise.all((material ?? []).filter((m) => m.tipo === "imagen" && m.archivo_path)
      .map(async (m) => ({ k: "m:" + m.id, n: "📷 " + (m.titulo ?? "foto"), u: await url(m.archivo_path) })));
    const pers = (c.personajes?.() ?? []).filter((p) => p.imagen_ref_url).map((p) => ({ k: "p:" + p.nombre, n: "👤 " + p.nombre, u: p.imagen_ref_url }));
    const esc_ = (c.escenarios?.() ?? []).filter((e) => e.imagen_url).map((e) => ({ k: "e:" + e.id, n: "🖼 " + e.nombre + " (Banco)", u: e.imagen_url }));
    sel.innerHTML = [...propias, ...pers, ...esc_].filter((x) => x.u)
      .map((x) => `<option data-k="${esc(x.k)}" value="${esc(x.u)}" ${elegidas.has(x.k) ? "selected" : ""}>${esc(x.n)}</option>`).join("");
  }
  $("#ia-refs")?.addEventListener("focus", pintarRefs);
  setTimeout(pintarRefs, 1500);
  $("#ia-crear").addEventListener("click", async () => {
    if (!proyecto) return toast("Elige un proyecto primero", true);
    const desc = $("#ia-prompt").value.trim();
    if (!desc) return toast("Describe la imagen", true);
    const btn = $("#ia-crear"), est = $("#ia-estado");
    btn.disabled = true; est.hidden = false; est.textContent = "Creando imagen… (unos 20 s)";
    try {
      const referencias = [...($("#ia-refs")?.selectedOptions ?? [])].map((o) => o.value).slice(0, 3);
      if (referencias.length) est.textContent = "Creando imagen con tus referencias… (hasta 1 min)";
      const r = await c.invocar("fal", { accion: "imagen", proyecto_id: proyecto.id, prompt: desc + " " + $("#ia-estilo").value, formato: $("#ia-formato").value, referencias });
      if (r?.error) throw new Error(r.error);
      material.push(r.material); await pintarMaterial();
      toast("Imagen creada y guardada en el material ✨");
    } catch (e) { toast("No se pudo crear: " + e.message, true); }
    btn.disabled = false; est.hidden = true;
  });
  async function pintarMaterial() {
    const caja = $("#pr-material");
    const enCurso = procesos.map((m) => `<div class="mat" title="${esc(m.notas ?? "")}"><div class="audio-ico">${m.estado === "error" ? "⚠️" : "⏳"}</div>
        <small>${esc((m.titulo ?? "").slice(0, 22))}</small>
        <small class="ayuda">${m.estado === "error" ? "No salió: " + esc((m.notas ?? "").slice(0, 60)) : "La IA lo está procesando…"}</small>
        <button type="button" class="quitar" data-borrar-proc="${m.id}" aria-label="Quitar">✕</button></div>`).join("");
    if (!material.length && !procesos.length) { caja.innerHTML = `<p class="ayuda">Aún no hay material. Sube vídeos, fotos o la canción.</p>`; return; }
    const html = await Promise.all(material.map(async (m) => {
      const u = await url(m.archivo_path);
      const vista = m.tipo === "video" ? `<video src="${u}#t=0.5" muted preload="metadata" playsinline></video>`
        : m.tipo === "imagen" ? `<img src="${u}" alt="" loading="lazy">` : `<div class="audio-ico">🎵</div>`;
      return `<div class="mat" title="${esc(m.titulo ?? "")}">${vista}
        <small>${m.tipo === "video" ? "🎥" : m.tipo === "imagen" ? "📷" : "🎵"} ${esc((m.titulo ?? "").slice(0, 22))}${m.duracion_s ? " · " + Math.round(m.duracion_s) + " s" : ""}</small>
        <a href="${u}" download target="_blank" rel="noopener" style="font-size:.75rem">⬇ Descargar</a>
        ${m.tipo === "imagen" ? `<span style="display:flex;gap:.3rem;flex-wrap:wrap"><button type="button" class="btn texto" style="font-size:.72rem;padding:.15rem .35rem" data-ia="mover_imagen" data-mat="${m.id}">🎥 Movimiento</button></span>` : ""}
        ${m.tipo === "video" ? `<span style="display:flex;gap:.3rem;flex-wrap:wrap"><button type="button" class="btn texto" style="font-size:.72rem;padding:.15rem .35rem" data-ia="mejorar_video" data-mat="${m.id}">✨ Nitidez</button><button type="button" class="btn texto" style="font-size:.72rem;padding:.15rem .35rem" data-ia="quitar_fondo" data-mat="${m.id}">✂️ Quitar fondo</button></span>` : ""}
        <button type="button" class="quitar" data-borrar-mat="${m.id}" aria-label="Borrar">✕</button></div>`;
    }));
    caja.innerHTML = html.join("") + enCurso;
  }
  async function vigilar() {
    if (vigia) return;
    vigia = setInterval(async () => {
      if (!proyecto || !procesos.some((x) => x.estado === "pendiente")) { clearInterval(vigia); vigia = null; return; }
      try {
        const r = await c.invocar("fal", { accion: "revisar_material", proyecto_id: proyecto.id });
        if (r?.listos) { toast(`✅ ${r.listos} vídeo(s) listo(s) en el material`); }
        if (r?.listos || r?.pendientes === 0) { const keep = vigia; vigia = null; clearInterval(keep); await cargarProyecto(); }
      } catch (e) { console.warn(e); }
    }, 25000);
  }
  $("#pr-material").addEventListener("click", async (e) => {
    const ia = e.target.closest("[data-ia]");
    if (ia) {
      const m = material.find((x) => x.id === ia.dataset.mat); if (!m) return;
      const nit = ia.dataset.ia === "mejorar_video";
      let indicacion = "";
      if (ia.dataset.ia === "mover_imagen") {
        const r0 = prompt("La foto se convertirá en un vídeo de 5 s en movimiento (unos 0,35 $, tarda unos minutos).\n\nOpcional: describe qué debe moverse (ej.: «el coro canta y se balancea, el director mueve las manos»). Deja vacío para un movimiento natural.", "");
        if (r0 === null) return;
        indicacion = r0;
      } else {
        const aviso = nit ? "Mejorar la nitidez de este vídeo con Real-ESRGAN (fal.ai). Cuesta unos céntimos y tarda unos minutos. ¿Seguimos?"
          : "Recortar a la persona de este vídeo sobre fondo verde (para poner otro fondo en CapCut o aquí). Cuesta unos céntimos y tarda unos minutos. ¿Seguimos?";
        if (!confirm(aviso)) return;
      }
      ia.disabled = true;
      try {
        const r = await c.invocar("fal", { accion: ia.dataset.ia, material_id: m.id, indicacion });
        if (r?.error) throw new Error(r.error);
        procesos.push(r.material); await pintarMaterial(); vigilar();
        toast("Enviado. Te aviso cuando esté listo (puedes seguir trabajando).");
      } catch (err) { toast("No se pudo: " + err.message, true); ia.disabled = false; }
      return;
    }
    const bp = e.target.closest("[data-borrar-proc]");
    if (bp) { await sb.from("estudio_material").delete().eq("id", bp.dataset.borrarProc); procesos = procesos.filter((x) => x.id !== bp.dataset.borrarProc); await pintarMaterial(); return; }
    const b = e.target.closest("[data-borrar-mat]"); if (!b) return;
    const m = material.find((x) => x.id === b.dataset.borrarMat);
    if (!m || !confirm(`¿Borrar «${m.titulo}» del proyecto? No se puede deshacer.`)) return;
    await sb.storage.from("estudio").remove([m.archivo_path]);
    await sb.from("estudio_material").delete().eq("id", m.id);
    material = material.filter((x) => x.id !== m.id); await pintarMaterial(); pintarVoz(); if (prodAbierta) await pintarSeleccion();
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

  // ---------- estudio de voz ----------
  const sonoros = () => material.filter((m) => m.tipo === "audio" || m.tipo === "video");
  const opcionesSonoras = (sel = "") => `<option value="">—</option>` + sonoros().map((m) => `<option value="${m.id}" ${m.id === sel ? "selected" : ""}>${m.tipo === "video" ? "🎥" : "🎵"} ${esc(m.titulo ?? "")}</option>`).join("");
  function pintarVoz() {
    const actual = $("#vz-pista").value;
    $("#vz-pista").innerHTML = opcionesSonoras(actual);
    const filas = [...$("#vz-mezcla").querySelectorAll(".pista")].map((f) => ({ id: f.querySelector("select").value, vol: f.querySelector("[data-vol]").value, desde: f.querySelector("[data-desde]").value }));
    $("#vz-mezcla").innerHTML = [0, 1, 2, 3].map((i) => `<div class="pista fila" style="align-items:center;flex-wrap:wrap">
      <select style="flex:2;min-width:160px">${opcionesSonoras(filas[i]?.id ?? "")}</select>
      <label style="flex:1;min-width:120px;margin:0">Volumen <input type="range" data-vol min="0" max="1.5" step="0.05" value="${filas[i]?.vol ?? (i ? 0.7 : 1)}"></label>
      <label style="flex:1;min-width:90px;margin:0">Empieza (s) <input type="number" data-desde min="0" step="0.05" value="${filas[i]?.desde ?? 0}"></label></div>`).join("");
  }
  const estadoVoz = (t) => { const e = $("#vz-estado"); e.hidden = !t; e.textContent = t || ""; };
  async function guardarAudio(blob, titulo, notas) {
    const ruta = `${c.usuario().id}/proyectos/${proyecto.id}/${Date.now()}-${titulo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").slice(0, 50)}.mp3`;
    const { error: eS } = await sb.storage.from("estudio").upload(ruta, blob, { contentType: "audio/mpeg" });
    if (eS) throw eS;
    const dur = await new Promise((ok) => { const a = new Audio(); a.preload = "metadata"; a.onloadedmetadata = () => ok(a.duration); a.onerror = () => ok(null); a.src = URL.createObjectURL(blob); });
    const { data, error } = await sb.from("estudio_material").insert({ proyecto_id: proyecto.id, tipo: "audio", titulo, archivo_path: ruta, duracion_s: dur ? Math.round(dur * 10) / 10 : null, notas }).select().single();
    if (error) throw error;
    return nuevoMaterial(data);
  }
  async function nuevoMaterial(m) {
    material.push(m); await pintarMaterial(); pintarVoz(); if (prodAbierta) await pintarSeleccion();
    const p = $("#vz-preview"); p.src = await url(m.archivo_path); p.hidden = false;
    toast(`Guardado: ${m.titulo}`);
  }
  const pistaElegida = () => { const m = material.find((x) => x.id === $("#vz-pista").value); if (!m) toast("Elige la pista de partida", true); return m; };
  async function conBoton(b, fn) { b.disabled = true; try { await fn(); } catch (err) { toast(err.message ?? String(err), true); } finally { b.disabled = false; estadoVoz(""); } }

  $("#vz-aplicar").addEventListener("click", (e) => conBoton(e.currentTarget, async () => {
    const m = pistaElegida(); if (!m) return;
    const ef = $("#vz-efecto"), nombre = ef.options[ef.selectedIndex].text.split(" (")[0];
    estadoVoz("Leyendo el audio…");
    const buf = await decodificar(await url(m.archivo_path));
    estadoVoz(`Aplicando «${nombre}»…`);
    const res = await aplicarEfecto(buf, ef.value);
    estadoVoz("Preparando el MP3…");
    await guardarAudio(await aMp3(res), `${nombre} · ${m.titulo}`.slice(0, 120), `Efecto ${ef.value} sobre «${m.titulo}»`);
  }));
  $("#vz-aislar").addEventListener("click", (e) => conBoton(e.currentTarget, async () => {
    const m = pistaElegida(); if (!m) return;
    if (!confirm("Se usará ElevenLabs (gasta créditos) para separar la voz de la música. ¿Seguimos?")) return;
    estadoVoz("Separando la voz… (puede tardar 1-2 min)");
    const r = await c.invocar("elevenlabs", { accion: "aislar", material_id: m.id });
    await nuevoMaterial(r.material);
  }));
  let vocesCargadas = false;
  $("#vz-voz").addEventListener("focus", async () => {
    if (vocesCargadas) return; vocesCargadas = true;
    try {
      const r = await c.invocar("elevenlabs", { accion: "lista_voces" });
      $("#vz-voz").innerHTML = `<option value="">Voz de destino…</option>` + r.voces.map((v) => `<option value="${esc(v.id)}">${esc(v.nombre)}${v.categoria ? " · " + esc(v.categoria) : ""}</option>`).join("");
    } catch (err) { vocesCargadas = false; toast("No se pudieron cargar las voces: " + err.message, true); }
  });
  $("#vz-cambiar").addEventListener("click", (e) => conBoton(e.currentTarget, async () => {
    const m = pistaElegida(); if (!m) return;
    const sel = $("#vz-voz"); if (!sel.value) return toast("Elige la voz de destino", true);
    if (!confirm("Se usará ElevenLabs (gasta créditos). Usa solo voces con permiso: la tuya, la del artista o voces de la biblioteca. ¿Seguimos?")) return;
    estadoVoz("Cambiando la voz… (puede tardar 1-2 min)");
    const r = await c.invocar("elevenlabs", { accion: "cambiar_voz", material_id: m.id, voice_id: sel.value, nombre_voz: sel.options[sel.selectedIndex].text.split(" · ")[0] });
    await nuevoMaterial(r.material);
  }));
  $("#vz-mezclar").addEventListener("click", (e) => conBoton(e.currentTarget, async () => {
    const filas = [...$("#vz-mezcla").querySelectorAll(".pista")].map((f) => ({ m: material.find((x) => x.id === f.querySelector("select").value), volumen: Number(f.querySelector("[data-vol]").value), desde: Number(f.querySelector("[data-desde]").value) || 0 })).filter((x) => x.m);
    if (filas.length < 2) return toast("Elige al menos dos pistas", true);
    estadoVoz("Leyendo las pistas…");
    const pistas = [];
    for (const f of filas) pistas.push({ buffer: await decodificar(await url(f.m.archivo_path)), volumen: f.volumen, desde: f.desde });
    estadoVoz("Mezclando…");
    const res = await mezclar(pistas);
    estadoVoz("Preparando el MP3…");
    await guardarAudio(await aMp3(res), `Mezcla · ${filas.map((f) => f.m.titulo).join(" + ")}`.slice(0, 120), "Mezcla de " + filas.length + " pistas");
  }));

  return { cargar };
}
