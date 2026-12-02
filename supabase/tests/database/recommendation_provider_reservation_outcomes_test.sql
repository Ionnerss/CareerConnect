BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT plan(13);

INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES
  (
    'fb100000-0000-4000-8000-000000000001',
    'reservation-outcomes-a@example.com',
    '{"full_name":"Reservation Outcomes A"}'::jsonb
  ),
  (
    'fb100000-0000-4000-8000-000000000002',
    'reservation-outcomes-b@example.com',
    '{"full_name":"Reservation Outcomes B"}'::jsonb
  );

UPDATE public.profiles
SET role = 'job_seeker'
WHERE id IN (
  'fb100000-0000-4000-8000-000000000001',
  'fb100000-0000-4000-8000-000000000002'
);

-- Isolate the scenarios from pre-existing local usage.
-- Everything in this test is rolled back.
DELETE FROM public.recommendation_provider_call_leases
WHERE provider = 'jev';

DELETE FROM public.recommendation_provider_daily_usage
WHERE provider = 'jev';

DELETE FROM public.recommendation_provider_user_usage
WHERE provider = 'jev';

UPDATE public.recommendation_provider_policies
SET enabled = false,
    daily_call_limit = 2,
    user_daily_call_limit = 1,
    concurrent_call_limit = 1
WHERE provider = 'jev';

CREATE TEMP TABLE reservation_outcomes (
  label text PRIMARY KEY,
  result jsonb NOT NULL
);

GRANT SELECT, INSERT ON reservation_outcomes TO service_role;

SET LOCAL ROLE service_role;

-- 1.
SELECT is(
  public.reserve_recommendation_provider_call_detailed(
    'fb100000-0000-4000-8000-000000000001',
    'jev',
    60
  ) ->> 'status',
  'provider_disabled',
  'disabled providers have a distinct outcome'
);

RESET ROLE;

UPDATE public.recommendation_provider_policies
SET enabled = true
WHERE provider = 'jev';

SET LOCAL ROLE service_role;

INSERT INTO reservation_outcomes (label, result)
VALUES (
  'first',
  public.reserve_recommendation_provider_call_detailed(
    'fb100000-0000-4000-8000-000000000001',
    'jev',
    60
  )
);

-- 2.
SELECT is(
  (SELECT result ->> 'status'
   FROM reservation_outcomes WHERE label = 'first'),
  'reserved',
  'an eligible request receives a reservation'
);

-- 3.
SELECT ok(
  (SELECT (result ->> 'token')::uuid IS NOT NULL
   FROM reservation_outcomes WHERE label = 'first'),
  'a successful reservation includes a UUID token'
);

INSERT INTO reservation_outcomes (label, result)
VALUES (
  'busy',
  public.reserve_recommendation_provider_call_detailed(
    'fb100000-0000-4000-8000-000000000002',
    'jev',
    60
  )
);

-- 4.
SELECT is(
  (SELECT result ->> 'status'
   FROM reservation_outcomes WHERE label = 'busy'),
  'capacity_busy',
  'occupied capacity is distinct from daily exhaustion'
);

-- 5.
SELECT ok(
  (SELECT result ->> 'retry_at' IS NULL
   FROM reservation_outcomes WHERE label = 'busy'),
  'capacity denial does not claim a daily reset time'
);

-- 6.
SELECT is(
  public.release_recommendation_provider_call(
    (SELECT (result ->> 'token')::uuid
     FROM reservation_outcomes WHERE label = 'first')
  ),
  true,
  'the granted token works with the existing release function'
);

INSERT INTO reservation_outcomes (label, result)
VALUES (
  'user_limit',
  public.reserve_recommendation_provider_call_detailed(
    'fb100000-0000-4000-8000-000000000001',
    'jev',
    60
  )
);

-- 7.
SELECT is(
  (SELECT result ->> 'status'
   FROM reservation_outcomes WHERE label = 'user_limit'),
  'daily_limit_reached',
  'per-user daily exhaustion is reported after capacity is released'
);

-- 8.
SELECT is(
  (SELECT (result ->> 'retry_at')::timestamptz
   FROM reservation_outcomes WHERE label = 'user_limit'),
  (
    ((clock_timestamp() AT TIME ZONE 'UTC')::date + 1)::timestamp
    AT TIME ZONE 'UTC'
  ),
  'daily exhaustion includes the next midnight UTC'
);

INSERT INTO reservation_outcomes (label, result)
VALUES (
  'second',
  public.reserve_recommendation_provider_call_detailed(
    'fb100000-0000-4000-8000-000000000002',
    'jev',
    60
  )
);

-- 9.
SELECT is(
  (SELECT result ->> 'status'
   FROM reservation_outcomes WHERE label = 'second'),
  'reserved',
  'another user can consume the remaining daily allowance'
);

-- Keep the second lease active to exercise both limits together.
RESET ROLE;

UPDATE public.recommendation_provider_policies
SET user_daily_call_limit = 10
WHERE provider = 'jev';

SET LOCAL ROLE service_role;

-- 10.
SELECT is(
  public.reserve_recommendation_provider_call_detailed(
    'fb100000-0000-4000-8000-000000000001',
    'jev',
    60
  ) ->> 'status',
  'daily_limit_reached',
  'global daily exhaustion takes precedence over occupied capacity'
);

-- 11.
SELECT is(
  (
    SELECT calls
    FROM public.recommendation_provider_daily_usage
    WHERE provider = 'jev'
      AND usage_day = (clock_timestamp() AT TIME ZONE 'UTC')::date
  ),
  2,
  'denied reservations do not consume more daily allowance'
);

-- 12.
SELECT is(
  public.reserve_recommendation_provider_call(
    'fb100000-0000-4000-8000-000000000001',
    'jev',
    60
  ),
  NULL::uuid,
  'the legacy interface still returns NULL for a denial'
);

RESET ROLE;
SET LOCAL ROLE authenticated;

-- 13.
SELECT throws_ok(
  $$
    SELECT public.reserve_recommendation_provider_call_detailed(
      'fb100000-0000-4000-8000-000000000001',
      'jev',
      60
    )
  $$,
  '42501',
  NULL,
  'browser clients cannot call the detailed reservation function'
);

RESET ROLE;

SELECT * FROM finish();

ROLLBACK;