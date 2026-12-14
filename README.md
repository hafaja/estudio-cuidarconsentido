# Estudio CuidarConSentido

Panel privado para planificar la serie de shorts **"Dos abuelos, dos mundos"** (psicología positiva con humor, entre África y el Mediterráneo) para YouTube (@cuidarconsentido) y TikTok (@johannemaria24).

- **Calendario semanal** de episodios, con estados: Idea → Guion listo → Aprobado → En producción → Vídeo listo → Programado → Publicado.
- **Ficha de cada episodio**: gancho, guion con diálogo, dato de psicología positiva, refrán africano y español, reto, prompts de imagen y animación, música, título, descripción, texto de TikTok y hashtags. Cada campo tiene su botón de **Copiar**.
- **Ajustes**: episodios por semana, días, hora, idioma, tono, **personajes** (Mama Uwase y Avi Joan de ejemplo) y **temas**, que son los ítems que defines tú.
- **✨ Generar semana con IA**: Claude escribe los episodios de la semana siguiente con los temas menos usados.
- **Opcional**: generación automática cada viernes.

La web es estática (GitHub Pages). Los datos van en tu proyecto de Supabase **cuidatea**, en tablas propias, separado de Logos.

---

## Estado actual (ya hecho)

- **Base de datos** en el proyecto de Supabase **cuidatea**: tablas `estudio_*`, separadas de las de CuidaTEA (`supabase/schema.sql`).
- **Acceso**: solo la cuenta **hafaja14@gmail.com** puede usar el Estudio (tabla `estudio_autorizados`). Los demás usuarios de CuidaTEA no ven nada. Para autorizar a otra persona, ejecuta en el SQL Editor:
  `insert into public.estudio_autorizados(uid) select id from auth.users where email = 'CORREO';`
- **Función de IA** `generar-episodios` subida y activa.
- `js/config.js` ya tiene la URL y la clave pública del proyecto.

## Lo que falta: tu clave de la IA

En Supabase, abre el proyecto **cuidatea** y ve a **Edge Functions → Secrets → Add new secret**:
- Nombre: `ANTHROPIC_API_KEY`
- Valor: tu clave de la API de Anthropic (console.anthropic.com → API Keys)

Sin ese secreto, el botón "Generar semana con IA" avisará de que falta la clave. Todo lo demás funciona sin ella.

## Publicar en GitHub Pages

1. Crea un repositorio nuevo, por ejemplo `hafaja/estudio-cuidarconsentido`.
2. Sube todo el contenido de esta carpeta (index.html, css/, js/, supabase/, README.md).
3. Ve a **Settings → Pages → Source: Deploy from a branch → main / (root) → Save**.
4. No hace falta tocar la configuración de acceso de Supabase: el Estudio entra con correo y contraseña.

La página lleva `noindex`, así que Google no la mostrará. Aunque alguien la encuentre, sin tu usuario no ve nada: cada usuario solo puede leer sus propios datos.

## (Opcional) Generación automática semanal

1. En **Edge Functions → Secrets** añade `CRON_SECRET` (una contraseña larga inventada) y `OWNER_ID` (tu UID, en Authentication → Users).
2. Abre `supabase/cron-semanal.sql`, cambia `TU_PROYECTO` y `TU_CRON_SECRET`, y ejecútalo en el SQL Editor.
3. Cada viernes a las 9:00 UTC aparecerán en el calendario los episodios de la semana siguiente, en estado **Guion listo**, para que los revises.

---

## Flujo semanal

1. **Revisa** los guiones de la semana y pásalos a *Aprobado*.
2. **Produce**: imágenes con los prompts, animación (Kling, Hailuo, Runway…), voces en ElevenLabs y montaje en CapCut. Pasa el episodio a *En producción* y luego a *Vídeo listo*.
3. **Programa** en Metricool o Blotato (YouTube y TikTok a la vez), o en YouTube Studio y TikTok. Copia título, descripción y hashtags desde la ficha y pásalo a *Programado*.
4. Cuando salga, pega los enlaces y márcalo como *Publicado*.

Recuerda marcar en ambas plataformas que el vídeo contiene contenido generado con IA, y usar música libre de derechos (Biblioteca de audio de YouTube, Pixabay, biblioteca comercial de TikTok o Suno).

---
Desarrollo: Hafashimana Jean Marie Vianney · CuidarConSentido
