BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT plan(9);

INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES (
  'fc100000-0000-4000-8000-000000000001',
  'refresh-provider-failure@example.com',
  '{"full_name":"Refresh Provider Failure"}'::jsonb
);

UPDATE public.profiles
SET role = 'job_seeker'
WHERE id = 'fc100000-0000-4000-8000-000000000001';

CREATE TEMP TABLE provider_failure_claims (
  claim_token uuid,
  claimed_revision bigint,
  lease_expires_at timestamptz
);

CREATE TEMP TABLE provider_failure_reset (
  reset_at timestamptz NOT NULL
);

INSERT INTO provider_failure_reset
VALUES (
  (
    ((clock_timestamp() AT TIME ZONE 'UTC')::date + 1)::timestamp
    AT TIME ZONE 'UTC'
  )
);

GRANT SELECT, INSERT ON provider_failure_claims TO service_role;
GRANT SELECT ON provider_failure_reset TO service_role;

SET LOCAL ROLE service_role;

SELECT public.mark_recommendation_inputs_changed(
  'fc100000-0000-4000-8000-000000000001'
);

INSERT INTO provider_failure_claims
SELECT *
FROM public.claim_recommendation_refresh(
  'fc100000-0000-4000-8000-000000000001',
  300
);

INSERT INTO public.recommendation_runs (
  user_id,
  status,
  seeker_input_hash,
  scoring_version,
  started_at,
  refresh_claim_token,
  refresh_revision
)
SELECT
  'fc100000-0000-4000-8000-000000000001',
  'running',
  'provider-failure-test-hash',
  'test-scoring-v1',
  clock_timestamp(),
  claim_token,
  claimed_revision
FROM provider_failure_claims;

-- 1.
SELECT is(
  public.fail_recommendation_refresh_provider(
    (SELECT claim_token FROM provider_failure_claims),
    'daily_limit_reached',
    (SELECT reset_at FROM provider_failure_reset),
    60
  ),
  true,
  'the current claim can record a daily-limit failure'
);

-- 2.
SELECT is(
  (
    SELECT provider_failure_reason
    FROM public.recommendation_refresh_state
    WHERE user_id = 'fc100000-0000-4000-8000-000000000001'
  ),
  'daily_limit_reached',
  'the specific provider failure is persisted'
);

-- 3.
SELECT is(
  (
    SELECT provider_retry_at
    FROM public.recommendation_refresh_state
    WHERE user_id = 'fc100000-0000-4000-8000-000000000001'
  ),
  (SELECT reset_at FROM provider_failure_reset),
  'the daily reset timestamp is persisted'
);

-- 4.
SELECT ok(
  (
    SELECT next_attempt_at >= provider_retry_at
    FROM public.recommendation_refresh_state
    WHERE user_id = 'fc100000-0000-4000-8000-000000000001'
  ),
  'automatic retry is delayed until at least the daily reset'
);

-- 5.
SELECT is(
  (
    SELECT attempt_count
    FROM public.recommendation_refresh_state
    WHERE user_id = 'fc100000-0000-4000-8000-000000000001'
  ),
  0,
  'daily exhaustion does not consume an ordinary retry attempt'
);

-- 6.
SELECT is(
  (
    SELECT status
    FROM public.recommendation_runs
    WHERE refresh_claim_token = (
      SELECT claim_token FROM provider_failure_claims
    )
  ),
  'failed',
  'the unsuccessful run is still marked failed'
);

-- 7.
SELECT is(
  public.fail_recommendation_refresh_provider(
    (SELECT claim_token FROM provider_failure_claims),
    'capacity_busy',
    NULL,
    60
  ),
  false,
  'a released claim cannot overwrite the persisted reason'
);

-- 8.
SELECT is(
  (
    SELECT count(*)::integer
    FROM public.claim_recommendation_refresh(
      'fc100000-0000-4000-8000-000000000001',
      300
    )
  ),
  0,
  'unchanged inputs cannot be claimed before the daily reset'
);

RESET ROLE;
SET LOCAL ROLE authenticated;

-- 9.
SELECT throws_ok(
  $$
    SELECT public.fail_recommendation_refresh_provider(
      'fc200000-0000-4000-8000-000000000001',
      'capacity_busy',
      NULL,
      60
    )
  $$,
  '42501',
  NULL,
  'browser clients cannot record provider failures'
);

RESET ROLE;

SELECT * FROM finish();

ROLLBACK;