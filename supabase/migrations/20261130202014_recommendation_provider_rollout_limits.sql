-- Agreed initial limits for recommendation background refresh.
--
-- These limits count granted provider reservations, including attempts
-- that subsequently fail. Releasing a concurrent slot does not refund
-- the daily allowance.
--
-- Keep providers disabled until the application is deployed and the
-- hosted worker has been verified.

UPDATE public.recommendation_provider_policies
SET
  enabled = false,
  daily_call_limit = 300,
  user_daily_call_limit = 30,
  concurrent_call_limit = 3
WHERE provider = 'jev';

UPDATE public.recommendation_provider_policies
SET
  enabled = false,
  daily_call_limit = 100,
  user_daily_call_limit = 5,
  concurrent_call_limit = 2
WHERE provider = 'groq';