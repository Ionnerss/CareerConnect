BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT plan(6);

INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES (
  'fc400000-0000-4000-8000-000000000001',
  'provider-status-test@example.com',
  '{"full_name":"Provider Status Test"}'::jsonb
);

UPDATE public.profiles
SET role = 'job_seeker'
WHERE id = 'fc400000-0000-4000-8000-000000000001';

CREATE TEMP TABLE provider_status_claim (
  claim_token uuid,
  claimed_revision bigint,
  lease_expires_at timestamptz
);

CREATE TEMP TABLE provider_status_reset (
  reset_at timestamptz NOT NULL
);

INSERT INTO provider_status_reset
VALUES (clock_timestamp() + interval '1 day');

GRANT SELECT ON provider_status_reset TO authenticated;
GRANT SELECT, INSERT ON provider_status_claim TO service_role;
GRANT SELECT ON provider_status_reset TO service_role;

SET LOCAL ROLE service_role;

SELECT public.mark_recommendation_inputs_changed(
  'fc400000-0000-4000-8000-000000000001'
);

INSERT INTO provider_status_claim
SELECT *
FROM public.claim_recommendation_refresh(
  'fc400000-0000-4000-8000-000000000001',
  300
);

-- 1
SELECT is(
  (SELECT count(*)::integer FROM provider_status_claim),
  1,
  'test seeker receives a claim'
);

-- 2
SELECT is(
  public.fail_recommendation_refresh_provider(
    (SELECT claim_token FROM provider_status_claim),
    'daily_limit_reached',
    (SELECT reset_at FROM provider_status_reset),
    60
  ),
  true,
  'provider failure is recorded'
);

RESET ROLE;
SET LOCAL ROLE authenticated;

SELECT set_config(
  'request.jwt.claims',
  '{"sub":"fc400000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}',
  true
);

-- 3
SELECT is(
  public.get_recommendation_refresh_status()
    ->> 'provider_failure_reason',
  'daily_limit_reached',
  'status exposes the provider failure reason'
);

-- 4
SELECT is(
  (
    public.get_recommendation_refresh_status()
      ->> 'provider_retry_at'
  )::timestamptz,
  (SELECT reset_at FROM provider_status_reset),
  'status exposes the reset timestamp'
);

RESET ROLE;
SET LOCAL ROLE service_role;

SELECT public.mark_recommendation_inputs_changed(
  'fc400000-0000-4000-8000-000000000001'
);

RESET ROLE;
SET LOCAL ROLE authenticated;

-- 5
SELECT ok(
  public.get_recommendation_refresh_status()
    ->> 'provider_failure_reason' IS NULL,
  'new inputs do not expose an old provider failure'
);

-- 6
SELECT ok(
  public.get_recommendation_refresh_status()
    ->> 'provider_retry_at' IS NULL,
  'new inputs do not expose an old reset timestamp'
);

RESET ROLE;

SELECT * FROM finish();

ROLLBACK;