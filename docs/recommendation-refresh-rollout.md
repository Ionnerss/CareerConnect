# Recommendation refresh rollout

This guide covers CareerConnect's manual and scheduled recommendation refreshes, hosted configuration, provider limits, and verification for issue #201.

## Current verification status

As of December 3, 2026:

- The database and web checks passed during development.
- The provider-failure migrations from PR #391 were applied to the linked hosted Supabase project. A subsequent status response included `provider_failure_reason` and `provider_retry_at`.
- A manual recommendation refresh worked against the updated database.
- A request from hosted Supabase to the deployed worker returned HTTP 200 with `success: true`, `selected: 1`, `claimed: 1`, and `succeeded: 1`.
- Supabase Cron invoked the deployed worker at **07:17 UTC on December 3, 2026**. The response was HTTP 200 with `success: true` and `selected: 0`. This proves the scheduled call reached the worker, but that run had no eligible seeker to update.
- An unattended scheduled update of an eligible seeker's saved recommendations has **not yet been verified**.

Keep the manual request and scheduled response screenshots with the #201 verification evidence. Do not describe the `selected: 0` scheduled run as proof that it updated a seeker.

## How refresh works

`GET /api/recommendations` reads the last successful recommendations. Pending or failed work does not remove those saved results.

An authenticated manual `POST /api/recommendations/refresh` requests work and attempts to process that seeker's claim immediately. `POST /api/recommendations` uses the same refresh handler for compatibility. A completed refresh returns HTTP 200 with `status: "refreshed"`; work that cannot currently be claimed returns HTTP 202 with `status: "already_pending"`.

Manual and scheduled processing share the recommendation cache, provider reservations, retry accounting, and checks that prevent stale work from being published. A manual request can take several minutes. It does not require the scheduled caller or background-processing flag.

`GET /api/recommendations/status` reports freshness, claim progress, and persisted provider failures. “Check for updates” reads status and saved results without requesting another generation.

The scheduled worker accepts a server-side POST at:

```text
https://career-connect-att-third.vercel.app/api/internal/recommendations/refresh
```

The route requires a bearer secret and processes at most one eligible seeker per invocation. Its successful response includes `success: true` and `stats`.

## GitHub Actions scheduling difficulties

Background recommendation refreshes were initially scheduled through GitHub Actions. During deployment verification, the recommendation workflow was active on `main`, but no automatic `schedule` runs appeared during the observation period.

A separate diagnostic workflow was added on the default branch to run every five minutes and print the triggering event and current time. It required no application secrets or worker invocation, but it also produced no scheduled runs during the investigation.

A manual GitHub Actions run successfully reached the deployed Vercel worker and completed a recommendation refresh. Together, these observations pointed to scheduled-event delivery as the likely failure point. They did not establish why GitHub omitted those runs. GitHub documents that scheduled workflows can be delayed or dropped under load, but the specific cause in this repository was not confirmed.

With the project submission approaching, the automatic caller was moved to Supabase Cron. It invokes the same authenticated worker endpoint every 30 minutes, preserving the existing claim handling, caching, retry logic, and provider budgets.

Verification established that:

- A manual HTTP request from Supabase completed a refresh for one seeker.
- The scheduled Supabase invocation at 07:17 UTC on December 3, 2026 returned HTTP 200 with `success: true` and `selected: 0`.
- GitHub's `RECOMMENDATION_DISPATCH_ENABLED` variable was set to `false` to prevent duplicate automatic callers.

The scheduled Supabase result verifies timer delivery and worker connectivity. Since no seeker was selected in that run, it does not by itself demonstrate an unattended update of saved recommendations.

Reference: [GitHub scheduled workflow documentation](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).

## Automatic caller

Supabase Cron is the automatic caller for the hosted deployment. The earlier GitHub Actions recommendation workflow remains in the repository, but its job is gated by the Actions variable `RECOMMENDATION_DISPATCH_ENABLED`. Keep that variable set to `false` while Supabase Cron is active so there is only one automatic caller.

| Setting | Hosted value |
| --- | --- |
| Supabase extensions | `pg_cron` and `pg_net` |
| Cron job name | `careerconnect-recommendation-refresh` |
| Schedule | `17,47 * * * *` — at :17 and :47 UTC each hour |
| Worker URL | `https://career-connect-att-third.vercel.app/api/internal/recommendations/refresh` |
| HTTP timeout | 270,000 milliseconds |
| Supabase Vault secret name | `recommendation_worker_secret` |
| Vault secret value | Must match Vercel's `RECOMMENDATION_WORKER_SECRET` |
| Vercel background-processing flag | `RECOMMENDATION_BACKGROUND_REFRESH_ENABLED=true` |
| GitHub Actions dispatch flag | `RECOMMENDATION_DISPATCH_ENABLED=false` |

Store the worker secret **value** in Vault. Never commit it to the repository or include it in screenshots, issue comments, or logs.

### Create the job on a hosted project

Confirm that the extensions are available and that the Vault secret exists in the intended hosted project. Then run this SQL in that project's SQL Editor:

```sql
select cron.schedule(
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
);
```

A job with that name already exists in the currently configured hosted project. Check the job before running setup SQL again. Scheduling with the same name updates the existing job.

For a new environment, review the URL and provide that environment's own Vault secret before activating a job. A copied or preview database must not call the production worker accidentally.

### Check scheduled execution

```sql
select jobid, jobname, schedule, active
from cron.job
where jobname = 'careerconnect-recommendation-refresh';
```

After a scheduled slot, inspect the Cron run:

```sql
select status, return_message, start_time, end_time
from cron.job_run_details
where jobid = (
  select jobid
  from cron.job
  where jobname = 'careerconnect-recommendation-refresh'
)
order by start_time desc
limit 5;
```

Inspect the HTTP result from approximately the same time:

```sql
select id, status_code, content, timed_out, error_msg, created
from net._http_response
order by created desc
limit 10;
```

A successful Cron SQL run only proves that Cron submitted the HTTP request. Confirm that the corresponding HTTP result is `200` and its JSON body has `success: true` and `stats`.

| Result | Interpretation |
| --- | --- |
| HTTP 200 with `success: true`, `selected: 0` | Worker reached; no seeker eligible in that batch. |
| HTTP 200 with `success: true`, `succeeded: 1` | One claimed seeker completed processing; verify saved recommendations and freshness separately. |
| HTTP 200 with `skipped: true`, `reason: "DISABLED"` | The deployed background-processing flag is off. |
| HTTP 401 | Check whether the Vault secret matches the deployed worker secret. Do not print either value. |
| HTTP 404 | Check the deployment URL and `/api/internal/recommendations/refresh` path. |
| HTTP 500, 503, timeout, or failure counters | Investigate the worker, provider configuration, and response before claiming a healthy refresh. |

To prove the end-to-end unattended behavior, queue a refresh for a designated test seeker, leave the browser closed, and confirm that a **scheduled** run updates the seeker's saved recommendations. Record the run time, response counters, and freshness result on #201.

### Pause or remove the scheduled job

Pause the job without deleting its definition:

```sql
select cron.alter_job(
  job_id := (
    select jobid
    from cron.job
    where jobname = 'careerconnect-recommendation-refresh'
  ),
  active := false
);
```

Reactivate it after checking the URL, secret, and other automatic callers:

```sql
select cron.alter_job(
  job_id := (
    select jobid
    from cron.job
    where jobname = 'careerconnect-recommendation-refresh'
  ),
  active := true
);
```

Remove it entirely if the automatic caller is being retired:

```sql
select cron.unschedule(jobid)
from cron.job
where jobname = 'careerconnect-recommendation-refresh';
```

Verify the resulting state in `cron.job`. Do not enable the GitHub caller while an active Supabase job is also dispatching refreshes.

## Provider limits and failures

Jev and Groq calls require provider reservations. The rollout policy records these limits:

| Provider | Global calls per UTC day | Calls per seeker per UTC day | Concurrent calls |
| --- | ---: | ---: | ---: |
| Jev | 300 | 30 | 3 |
| Groq | 100 | 5 | 2 |

Provider policies start disabled and must be deliberately enabled in the target database. Confirm their current values before enabling automatic processing.

A daily-limit denial reports the next midnight UTC, displayed in the seeker's local time. A capacity denial reports that the service is busy. Reservation, configuration, and cleanup failures report service unavailability without claiming that the daily limit was reached. The failure reason is retained in refresh status, and the last successful recommendations remain readable.

The manual-refresh cooldown is separate from provider daily limits. Do not increase provider budgets simply to clear pending or failed work.

## Database rollout

PR #391 added these migrations, in order:

1. `20261201195802_recommendation_provider_reservation_outcomes.sql` — detailed reservation outcomes and reset time, preserving the existing UUID-returning function.
2. `20261201201119_recommendation_refresh_provider_failures.sql` — persisted provider failure reason and retry time.
3. `20261202015239_recommendation_refresh_provider_status.sql` — provider failure details in refresh status.

These migrations were applied to the linked hosted Supabase project during development. For another environment, compare migration history with the application revision and apply missing migrations through the project's normal process before serving code that uses the new database functions.

From the repository root, inspect history and pending migrations without applying them:

```bash
npx supabase@2.122.1 migration list --linked
npx supabase@2.122.1 db push --linked --dry-run
```

The hosted Cron job was initially configured in the Supabase SQL Editor. Its definition and safe reconciliation can also be recorded in a new version-controlled migration. A migration records the intended configuration; the hosted Cron log and HTTP response prove that it actually ran.

## References

- [Database development and deployment](database-workflow.md)
- [Recommendation refresh workflow](../.github/workflows/recommendation-refresh.yml)
- [Supabase Cron documentation](https://supabase.com/docs/guides/cron/quickstart)
- [Supabase pg_net documentation](https://supabase.com/docs/guides/database/extensions/pg_net)