BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT plan(9);

INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES (
  'fc300000-0000-4000-8000-000000000001',
  'provider-retry-accounting@example.com',
  '{"full_name":"Provider Retry Accounting"}'::jsonb
);

UPDATE public.profiles
SET role = 'job_seeker'
WHERE id = 'fc300000-0000-4000-8000-000000000001';

CREATE TEMP TABLE provider_retry_claims (
  attempt integer PRIMARY KEY,
  claim_token uuid NOT NULL,
  claimed_revision bigint NOT NULL,
  lease_expires_at timestamptz NOT NULL
);

GRANT SELECT, INSERT ON provider_retry_claims TO service_role;

SET LOCAL ROLE service_role;

SELECT public.mark_recommendation_inputs_changed(
  'fc300000-0000-4000-8000-000000000001'
);

INSERT INTO provider_retry_claims
SELECT 1, claim.*
FROM public.claim_recommendation_refresh(
  'fc300000-0000-4000-8000-000000000001',
  300
) AS claim;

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
  'fc300000-0000-4000-8000-000000000001',
  'running',
  'provider-retry-busy-hash',
  'test-scoring-v1',
  clock_timestamp(),
  claim_token,
  claimed_revision
FROM provider_retry_claims
WHERE attempt = 1;

-- 1
SELECT is(
  public.fail_recommendation_refresh_provider(
    (SELECT claim_token FROM provider_retry_claims WHERE attempt = 1),
    'capacity_busy',
    NULL,
    60
  ),
  true,
  'busy capacity releases the current claim'
);

-- 2
SELECT is(
  (
    SELECT attempt_count
    FROM public.recommendation_refresh_state
    WHERE user_id = 'fc300000-0000-4000-8000-000000000001'
  ),
  0,
  'busy capacity does not consume a generation attempt'
);

-- 3
SELECT ok(
  (
    SELECT next_attempt_at > clock_timestamp() + interval '4 minutes'
    FROM public.recommendation_refresh_state
    WHERE user_id = 'fc300000-0000-4000-8000-000000000001'
  ),
  'busy capacity schedules a delayed retry'
);

-- 4
SELECT is(
  (
    SELECT count(*)::integer
    FROM public.claim_recommendation_refresh(
      'fc300000-0000-4000-8000-000000000001',
      300
    )
  ),
  0,
  'busy capacity cannot be retried immediately'
);

-- Simulate the delay elapsing without waiting five minutes.
UPDATE public.recommendation_refresh_state
SET next_attempt_at = clock_timestamp() - interval '1 second'
WHERE user_id = 'fc300000-0000-4000-8000-000000000001';

INSERT INTO provider_retry_claims
SELECT 2, claim.*
FROM public.claim_recommendation_refresh(
  'fc300000-0000-4000-8000-000000000001',
  300
) AS claim;

-- 5
SELECT is(
  (SELECT count(*)::integer
   FROM provider_retry_claims
   WHERE attempt = 2),
  1,
  'work can be claimed after the busy delay'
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
  'fc300000-0000-4000-8000-000000000001',
  'running',
  'provider-retry-disabled-hash',
  'test-scoring-v1',
  clock_timestamp(),
  claim_token,
  claimed_revision
FROM provider_retry_claims
WHERE attempt = 2;

-- 6
SELECT is(
  public.fail_recommendation_refresh_provider(
    (SELECT claim_token FROM provider_retry_claims WHERE attempt = 2),
    'provider_disabled',
    NULL,
    60
  ),
  true,
  'disabled provider releases the current claim'
);

-- 7
SELECT is(
  (
    SELECT attempt_count
    FROM public.recommendation_refresh_state
    WHERE user_id = 'fc300000-0000-4000-8000-000000000001'
  ),
  0,
  'disabled provider does not consume a generation attempt'
);

-- 8
SELECT ok(
  (
    SELECT next_attempt_at > clock_timestamp() + interval '59 minutes'
    FROM public.recommendation_refresh_state
    WHERE user_id = 'fc300000-0000-4000-8000-000000000001'
  ),
  'disabled provider schedules a longer retry delay'
);

-- 9
SELECT is(
  (
    SELECT count(*)::integer
    FROM public.claim_recommendation_refresh(
      'fc300000-0000-4000-8000-000000000001',
      300
    )
  ),
  0,
  'disabled provider cannot be retried immediately'
);

RESET ROLE;

SELECT * FROM finish();

ROLLBACK;