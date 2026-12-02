ALTER TABLE public.recommendation_refresh_state
  ADD COLUMN provider_failure_reason text
    CHECK (
      provider_failure_reason IN (
        'daily_limit_reached',
        'capacity_busy',
        'provider_disabled',
        'ineligible_user',
        'reservation_unavailable',
        'release_failed'
      )
    ),
  ADD COLUMN provider_retry_at timestamptz,
  ADD CONSTRAINT recommendation_provider_retry_time_check
    CHECK (
      (
        provider_failure_reason = 'daily_limit_reached'
        AND provider_retry_at IS NOT NULL
        AND isfinite(provider_retry_at)
      )
      OR (
        provider_failure_reason IS DISTINCT FROM 'daily_limit_reached'
        AND provider_retry_at IS NULL
      )
    );

-- Clear metadata when ownership or the relevant input state changes.
-- The provider failure function sets fresh metadata after releasing a claim.
CREATE FUNCTION public.clear_recommendation_provider_failure()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF NEW.claim_token IS DISTINCT FROM OLD.claim_token
     OR NEW.requested_revision IS DISTINCT FROM OLD.requested_revision
     OR NEW.completed_revision IS DISTINCT FROM OLD.completed_revision
     OR NEW.completed_posting_revision
       IS DISTINCT FROM OLD.completed_posting_revision
     OR NEW.last_failure_code IS DISTINCT FROM OLD.last_failure_code THEN
    NEW.provider_failure_reason := NULL;
    NEW.provider_retry_at := NULL;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER clear_recommendation_provider_failure
BEFORE UPDATE ON public.recommendation_refresh_state
FOR EACH ROW
EXECUTE FUNCTION public.clear_recommendation_provider_failure();

REVOKE ALL
  ON FUNCTION public.clear_recommendation_provider_failure()
  FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.fail_recommendation_refresh_provider(
  p_claim_token uuid,
  p_provider_failure_reason text,
  p_provider_retry_at timestamptz,
  p_retry_seconds integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid;
  v_released boolean;
BEGIN
  IF p_provider_failure_reason IS NULL
     OR p_provider_failure_reason NOT IN (
       'daily_limit_reached',
       'capacity_busy',
       'provider_disabled',
       'ineligible_user',
       'reservation_unavailable',
       'release_failed'
     ) THEN
    RAISE EXCEPTION 'Invalid recommendation provider failure reason'
      USING ERRCODE = '22023';
  END IF;

  IF p_provider_failure_reason = 'daily_limit_reached' THEN
    IF p_provider_retry_at IS NULL
       OR NOT isfinite(p_provider_retry_at) THEN
      RAISE EXCEPTION 'Daily limit failures require a finite reset time'
        USING ERRCODE = '22023';
    END IF;
  ELSIF p_provider_retry_at IS NOT NULL THEN
    RAISE EXCEPTION 'Only daily limit failures may include a reset time'
      USING ERRCODE = '22023';
  END IF;

  SELECT refresh_state.user_id
  INTO v_user_id
  FROM public.recommendation_refresh_state AS refresh_state
  WHERE refresh_state.claim_token = p_claim_token;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  -- Reuse the existing run-then-owner-then-state locking and
  -- ownership checks. Both operations execute in one transaction.
  v_released := public.fail_recommendation_refresh(
    p_claim_token,
    'generation_failed',
    p_retry_seconds
  );

  IF NOT v_released THEN
    RETURN false;
  END IF;

  UPDATE public.recommendation_refresh_state
  SET provider_failure_reason = p_provider_failure_reason,
      provider_retry_at = p_provider_retry_at,
      next_attempt_at = CASE
        WHEN p_provider_failure_reason = 'daily_limit_reached'
          THEN greatest(next_attempt_at, p_provider_retry_at)
        ELSE next_attempt_at
      END,
      -- Daily exhaustion should wait for reset without consuming
      -- the ordinary generation retry allowance.
      attempt_count = CASE
        WHEN p_provider_failure_reason = 'daily_limit_reached'
          THEN greatest(attempt_count - 1, 0)
        ELSE attempt_count
      END
  WHERE user_id = v_user_id;

  RETURN true;
END;
$function$;

REVOKE ALL
  ON FUNCTION public.fail_recommendation_refresh_provider(
    uuid, text, timestamptz, integer
  )
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE
  ON FUNCTION public.fail_recommendation_refresh_provider(
    uuid, text, timestamptz, integer
  )
  TO service_role;