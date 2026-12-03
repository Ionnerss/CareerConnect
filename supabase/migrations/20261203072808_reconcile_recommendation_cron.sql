-- Record the hosted recommendation timer in migration history.
-- An existing job keeps its active state. A job created by this migration
-- starts inactive so local/preview databases cannot call production by default.
-- Provision the Vault secret separately; never place its value in a migration.

CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

DO $migration$
DECLARE
  existing_job_id bigint;
  new_job_id bigint;
BEGIN
  SELECT jobid
  INTO existing_job_id
  FROM cron.job
  WHERE jobname = 'careerconnect-recommendation-refresh';

  IF existing_job_id IS NOT NULL THEN
    PERFORM cron.alter_job(
      job_id := existing_job_id,
      schedule := '17,47 * * * *',
      command := $job$
        select net.http_post(
          url := 'https://career-connect-att-third.vercel.app/api/internal/recommendations/refresh',
          headers := jsonb_build_object(
            'Authorization',
            'Bearer ' || (
              select decrypted_secret
              from vault.decrypted_secrets
              where name = 'recommendation_worker_secret'
            ),
            'Accept', 'application/json'
          ),
          body := '{}'::jsonb,
          timeout_milliseconds := 270000
        );
      $job$
    );
  ELSE
    SELECT cron.schedule(
      'careerconnect-recommendation-refresh',
      '17,47 * * * *',
      $job$
        select net.http_post(
          url := 'https://career-connect-att-third.vercel.app/api/internal/recommendations/refresh',
          headers := jsonb_build_object(
            'Authorization',
            'Bearer ' || (
              select decrypted_secret
              from vault.decrypted_secrets
              where name = 'recommendation_worker_secret'
            ),
            'Accept', 'application/json'
          ),
          body := '{}'::jsonb,
          timeout_milliseconds := 270000
        );
      $job$
    )
    INTO new_job_id;

    PERFORM cron.alter_job(job_id := new_job_id, active := false);
  END IF;
END;
$migration$;