-- =============================================================
-- Estudio CuidarConSentido — esquema de base de datos (Supabase)
-- Ejecutar entero en: Supabase > SQL Editor > New query > Run
-- =============================================================

-- ---------- Ajustes (uno por usuario) ----------
create table if not exists public.estudio_ajustes (
  owner uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  episodios_por_semana int not null default 3 check (episodios_por_semana between 1 and 14),
  dias_publicacion text[] not null default array['lun','mie','vie'],
  hora_publicacion time not null default '18:00',
  idioma text not null default 'es',
  tono text not null default 'Humor tierno, curiosidad y enseñanza práctica de psicología positiva para personas mayores y sus familias.',
  serie text not null default 'Dos abuelos, dos mundos',
  updated_at timestamptz not null default now()
);

-- ---------- Personajes ----------
create table if not exists public.estudio_personajes (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nombre text not null,
  origen text,
  personalidad text,
  prompt_visual text,
  voz text,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- Temas (los "ítems" que defines tú) ----------
create table if not exists public.estudio_temas (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  titulo text not null,
  categoria text,
  descripcion text,
  veces_usado int not null default 0,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- Episodios ----------
create table if not exists public.estudio_episodios (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tema_id uuid references public.estudio_temas(id) on delete set null,
  estado text not null default 'idea'
    check (estado in ('idea','guion','aprobado','produccion','listo','programado','publicado','descartado')),
  fecha_publicacion date,
  hora_publicacion time,
  idioma text default 'es',
  titulo text not null default 'Episodio sin título',
  gancho text,
  guion text,
  dato_cientifico text,
  refran_africano text,
  refran_espanol text,
  reto text,
  prompts_imagen text,
  prompt_animacion text,
  musica text,
  titulo_youtube text,
  descripcion_youtube text,
  texto_tiktok text,
  hashtags text,
  url_youtube text,
  url_tiktok text,
  notas text,
  generado_ia boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists estudio_episodios_owner_fecha on public.estudio_episodios(owner, fecha_publicacion);
create index if not exists estudio_episodios_tema on public.estudio_episodios(tema_id);

-- updated_at automático
create or replace function public.estudio_tocar_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

drop trigger if exists episodios_updated on public.estudio_episodios;
create trigger episodios_updated before update on public.estudio_episodios
  for each row execute function public.estudio_tocar_updated_at();

drop trigger if exists ajustes_updated on public.estudio_ajustes;
create trigger ajustes_updated before update on public.estudio_ajustes
  for each row execute function public.estudio_tocar_updated_at();

-- ---------- Quién puede usar el Estudio ----------
-- El proyecto de Supabase puede tener otros usuarios (p. ej. los de CuidaTEA):
-- solo los que estén en esta lista pueden usar el Estudio.
create table if not exists public.estudio_autorizados (
  uid uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.estudio_autorizados enable row level security; -- sin políticas: nadie la lee desde la web

create or replace function public.estudio_es_autorizado() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.estudio_autorizados a where a.uid = (select auth.uid()))
$$;
revoke all on function public.estudio_es_autorizado() from public, anon;
grant execute on function public.estudio_es_autorizado() to authenticated;

-- Para autorizar tu usuario (cambia el correo):
-- insert into public.estudio_autorizados(uid) select id from auth.users where email = 'TU_CORREO' on conflict do nothing;

-- ---------- Seguridad: solo autorizados, y cada uno solo ve lo suyo ----------
alter table public.estudio_ajustes    enable row level security;
alter table public.estudio_personajes enable row level security;
alter table public.estudio_temas      enable row level security;
alter table public.estudio_episodios  enable row level security;

do $$
declare t text;
begin
  foreach t in array array['estudio_ajustes','estudio_personajes','estudio_temas','estudio_episodios'] loop
    execute format('drop policy if exists "propio_%1$s" on public.%1$I', t);
    execute format(
      'create policy "propio_%1$s" on public.%1$I for all to authenticated
         using ((select auth.uid()) = owner and public.estudio_es_autorizado())
         with check ((select auth.uid()) = owner and public.estudio_es_autorizado())', t);
  end loop;
end $$;
