# Recommendation refresh rollout

Manual POST requests to `/api/recommendations/refresh` and `/api/recommendations`
request a revision with the authenticated RPC, then immediately attempt to claim
and process that seeker's work. They use the same cache, provider budgets, retry
accounting, and stale-publication guard as scheduled work. They await completion:
200/refreshed means publication completed; 202/already_pending means the claim
could not be acquired (for example another run or retry backoff). Provider or
publication failure returns an error and retains the last successful results.

Manual generation does not require the automatic-processing flag, GitHub schedule,
or worker bearer secret. It still requires Supabase server credentials, applicable
provider keys and enabled provider policies with available quota. Generation may
take several minutes; immediate means it starts without waiting for a cron tick.

Automatic processing still requires the server background flag and worker secret,
the GitHub app URL and matching secret, dispatch enabled, and the workflow on main.
Keep these off until controlled hosted verification. The scheduler continues to
recover/retry unfinished manual work as well as automatic work when enabled.
Keep maxUsers at 1: three sequential worst-case provider attempts do not fit the
240-second route limit. No provider budgets or opt-in defaults change here.

## Before merging into dev

The Supabase integration deploys pending migrations when dev changes. From the
correct linked project checkout, inspect pending changes without applying them:

```bash
npx supabase@2.122.1 migration list --linked
npx supabase@2.122.1 db push --linked --dry-run
```

A dry run lists pending migrations; it does not execute or validate their SQL.
Keep the successful local reset/pgTAP results as execution evidence. Do not replace
the integration deployment with a manual push. This manual-refresh change adds
no migrations.

## Verify after deployment

With automatic processing disabled, use an eligible test seeker and enabled
provider policies to request a manual refresh. Confirm POST returns 200/refreshed
and GET returns the new saved run. Verify cooldown, simultaneous requests, and
retention of saved results on failure. Then verify automatic processing separately.
Do not claim live-provider or hosted verification from mocked unit tests.
