-- =============================================================
-- OPCIONAL: generación automática cada semana
-- Antes: en Edge Functions > Secrets añade CRON_SECRET (una contraseña larga)
-- y OWNER_ID (tu id de usuario: Authentication > Users > tu usuario > UID).
-- Cambia abajo TU_PROYECTO y TU_CRON_SECRET y ejecútalo en el SQL Editor.
-- Por defecto: cada viernes a las 9:00 (hora UTC) prepara la semana siguiente.
-- =============================================================
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('estudio-semanal') where exists (select 1 from cron.job where jobname = 'estudio-semanal');

select cron.schedule(
  'estudio-semanal',
  '0 9 * * 5',
  $$
  select net.http_post(
    url := 'https://TU_PROYECTO.supabase.co/functions/v1/generar-episodios',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','TU_CRON_SECRET'),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);
