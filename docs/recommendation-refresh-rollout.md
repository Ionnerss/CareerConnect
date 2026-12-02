# Recommendation refresh rollout

This document covers manual refresh, background refresh, provider limits, and the checks required before closing #201.

## Current verification status

- Local database tests passed, as reported during development.
- Web tests, lint, and typecheck passed, as reported during development.
- The three provider-failure migrations in PR #391 were applied to the linked hosted Supabase project. A subsequent status response included `provider_failure_reason` and `provider_retry_at`.
- A manual refresh worked against the updated database, as verified in the browser during development.
- An unattended scheduled refresh on the deployed application has not yet been verified. Do not use the successful localhost manual refresh as evidence for that acceptance criterion.

Update this section with links to the final CI run and hosted workflow run when available.

## How refresh works

`GET /api/recommendations` reads the last successful recommendations. Failed or pending work does not remove those saved results.

An authenticated manual `POST /api/recommendations/refresh` requests work and attempts to process that seeker's claim immediately. `POST /api/recommendations` uses the same refresh handler for compatibility. A completed refresh returns `200` with `status: "refreshed"`; work that cannot currently be claimed returns `202` with `status: "already_pending"`.

Generation and publication use the same cache, provider reservations, retry accounting, and stale-publication checks as scheduled work. A manual request can take several minutes. It does not require the scheduled workflow, dispatch variable, or background-processing flag.

`GET /api/recommendations/status` reports freshness, claim progress, and any persisted provider failure. "Check for updates" reads status and saved results without requesting another generation.

## Provider limits and failures

Jev and Groq calls require a provider reservation. The rollout policy records these limits:

| Provider | Global calls per UTC day | Calls per seeker per UTC day | Concurrent calls |
| --- | ---: | ---: | ---: |
| Jev | 300 | 30 | 3 |
| Groq | 100 | 5 | 2 |

Provider policies start disabled and must be enabled deliberately in the target database. Confirm their current values before enabling automatic processing.

A daily-limit denial reports the next midnight UTC, displayed in the seeker's local time. A capacity denial reports that the service is busy. Reservation, configuration, and cleanup failures report service unavailability without claiming that the daily limit was reached. The failure reason is retained in refresh status, and the last successful recommendations remain readable.

The manual-refresh cooldown is separate from provider daily limits. Do not raise provider budgets merely to clear a pending or failed refresh.

## Database rollout

PR #391 adds these migrations, in order:

1. `20261201195802_recommendation_provider_reservation_outcomes.sql` — detailed reservation outcomes and reset time, while preserving the existing UUID-returning function.
2. `20261201201119_recommendation_refresh_provider_failures.sql` — persisted provider failure reason and retry time.
3. `20261202015239_recommendation_refresh_provider_status.sql` — provider failure details in refresh status.

These three migrations were applied to the linked hosted Supabase project during development after a dry run listed exactly these files. Before deploying the application in another environment, compare that environment's migration history with the application revision. Apply any missing migrations through the project's normal migration process before serving code that calls the new database functions.

To inspect the linked project's history from the repository root:

```bash
npx supabase migration list --linked
npx supabase db push --linked --dry-run