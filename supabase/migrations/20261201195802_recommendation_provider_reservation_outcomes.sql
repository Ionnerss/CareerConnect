-- Detailed reservation outcomes for trusted server callers.
-- Keep the existing UUID-returning function as a compatibility wrapper.

CREATE FUNCTION public.reserve_recommendation_provider_call_detailed(
  p_user_id uuid,
  p_provider text,
  p_lease_seconds integer DEFAULT 60
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_policy public.recommendation_provider_policies%ROWTYPE;
  v_now timestamptz;
  v_day date;
  v_reset_at timestamptz;
  v_global_calls integer;
  v_user_calls integer;
  v_active_calls bigint;
  v_token uuid;
BEGIN
  IF p_lease_seconds IS NULL
     OR p_lease_seconds < 1
     OR p_lease_seconds > 300 THEN
    RAISE EXCEPTION 'Provider lease must be between 1 and 300 seconds'
      USING ERRCODE = '22023';
  END IF;

  -- Serialize reservations and releases for this provider.
  SELECT *
  INTO v_policy
  FROM public.recommendation_provider_policies
  WHERE provider = p_provider
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown recommendation provider'
      USING ERRCODE = '22023';
  END IF;

  IF NOT v_policy.enabled THEN
    RETURN jsonb_build_object(
      'status', 'provider_disabled',
      'token', NULL,
      'retry_at', NULL
    );
  END IF;

  PERFORM profile.id
  FROM public.profiles AS profile
  WHERE profile.id = p_user_id
    AND profile.role = 'job_seeker'
  FOR SHARE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'status', 'ineligible_user',
      'token', NULL,
      'retry_at', NULL
    );
  END IF;

  v_now := clock_timestamp();
  v_day := (v_now AT TIME ZONE 'UTC')::date;
  v_reset_at := (v_day + 1)::timestamp AT TIME ZONE 'UTC';

  DELETE FROM public.recommendation_provider_call_leases
  WHERE provider = p_provider
    AND expires_at <= v_now;

  SELECT coalesce((
    SELECT usage.calls
    FROM public.recommendation_provider_daily_usage AS usage
    WHERE usage.provider = p_provider
      AND usage.usage_day = v_day
  ), 0)
  INTO v_global_calls;

  SELECT coalesce((
    SELECT usage.calls
    FROM public.recommendation_provider_user_usage AS usage
    WHERE usage.provider = p_provider
      AND usage.usage_day = v_day
      AND usage.user_id = p_user_id
  ), 0)
  INTO v_user_calls;

  -- Check daily limits before capacity: if both apply, waiting for
  -- capacity alone cannot make another reservation succeed.
  IF v_global_calls >= v_policy.daily_call_limit
     OR v_user_calls >= v_policy.user_daily_call_limit THEN
    RETURN jsonb_build_object(
      'status', 'daily_limit_reached',
      'token', NULL,
      'retry_at', v_reset_at
    );
  END IF;

  SELECT count(*)
  INTO v_active_calls
  FROM public.recommendation_provider_call_leases
  WHERE provider = p_provider;

  IF v_active_calls >= v_policy.concurrent_call_limit THEN
    RETURN jsonb_build_object(
      'status', 'capacity_busy',
      'token', NULL,
      'retry_at', NULL
    );
  END IF;

  INSERT INTO public.recommendation_provider_daily_usage AS usage (
    provider,
    usage_day,
    calls
  )
  VALUES (
    p_provider,
    v_day,
    1
  )
  ON CONFLICT (provider, usage_day) DO UPDATE
  SET calls = usage.calls + 1;

  INSERT INTO public.recommendation_provider_user_usage AS usage (
    provider,
    usage_day,
    user_id,
    calls
  )
  VALUES (
    p_provider,
    v_day,
    p_user_id,
    1
  )
  ON CONFLICT (provider, usage_day, user_id) DO UPDATE
  SET calls = usage.calls + 1;

  INSERT INTO public.recommendation_provider_call_leases (
    provider,
    user_id,
    expires_at
  )
  VALUES (
    p_provider,
    p_user_id,
    v_now + make_interval(secs => p_lease_seconds)
  )
  RETURNING token INTO v_token;

  RETURN jsonb_build_object(
    'status', 'reserved',
    'token', v_token,
    'retry_at', NULL
  );
END;
$function$;

REVOKE ALL
  ON FUNCTION public.reserve_recommendation_provider_call_detailed(
    uuid, text, integer
  )
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE
  ON FUNCTION public.reserve_recommendation_provider_call_detailed(
    uuid, text, integer
  )
  TO service_role;

-- Existing callers continue receiving a UUID for success and NULL
-- for a denied reservation. Both interfaces use the same budget logic.
CREATE OR REPLACE FUNCTION public.reserve_recommendation_provider_call(
  p_user_id uuid,
  p_provider text,
  p_lease_seconds integer DEFAULT 60
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  v_result := public.reserve_recommendation_provider_call_detailed(
    p_user_id,
    p_provider,
    p_lease_seconds
  );

  RETURN (v_result ->> 'token')::uuid;
END;
$function$;

REVOKE ALL
  ON FUNCTION public.reserve_recommendation_provider_call(
    uuid, text, integer
  )
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE
  ON FUNCTION public.reserve_recommendation_provider_call(
    uuid, text, integer
  )
  TO service_role;