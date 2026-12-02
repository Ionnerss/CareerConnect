import type { RecommendationRefreshStatus } from "./refresh-status";

export type RefreshProblemCode =
  | "DAILY_LIMIT_REACHED"
  | "PROVIDER_BUSY"
  | "PROVIDER_UNAVAILABLE";

export const REFRESH_PROBLEM_MESSAGES: Record<
  RefreshProblemCode,
  string
> = {
  DAILY_LIMIT_REACHED:
    "The daily recommendation limit has been reached. Try again after the daily reset.",
  PROVIDER_BUSY:
    "The recommendation service is busy. Please try again shortly.",
  PROVIDER_UNAVAILABLE:
    "The recommendation service is temporarily unavailable. Please try again later.",
};

export class RecommendationRefreshProblem extends Error {
  constructor(
    readonly code: RefreshProblemCode,
    readonly retryAt: string | null = null,
  ) {
    super(REFRESH_PROBLEM_MESSAGES[code]);
    this.name = "RecommendationRefreshProblem";
  }
}

export function providerRefreshProblem(
  reason: string,
  retryAt: string | null,
): RecommendationRefreshProblem {
  switch (reason) {
    case "daily_limit_reached":
      if (
        retryAt === null ||
        !Number.isFinite(Date.parse(retryAt))
      ) {
        return new RecommendationRefreshProblem(
          "PROVIDER_UNAVAILABLE",
        );
      }

      return new RecommendationRefreshProblem(
        "DAILY_LIMIT_REACHED",
        retryAt,
      );

    case "capacity_busy":
      return new RecommendationRefreshProblem(
        "PROVIDER_BUSY",
      );

    default:
      return new RecommendationRefreshProblem(
        "PROVIDER_UNAVAILABLE",
      );
  }
}

export function persistedRefreshProblem(
  status: RecommendationRefreshStatus,
  now = Date.now(),
): RecommendationRefreshProblem | null {
  const reason = status.provider_failure_reason;

  if (
    !reason ||
    !status.stale ||
    status.status === "running" ||
    status.last_failure_code !== "generation_failed"
  ) {
    return null;
  }

  const retryAt = status.provider_retry_at ?? null;

  // A past daily reset must not continue blocking new requests.
  if (
    reason === "daily_limit_reached" &&
    retryAt !== null &&
    Date.parse(retryAt) <= now
  ) {
    return null;
  }

  return providerRefreshProblem(reason, retryAt);
}

export function persistedRefreshMessage(
  status: RecommendationRefreshStatus,
): string | null {
  const problem = persistedRefreshProblem(status);
  return problem
    ? refreshProblemMessage(problem.code, problem.retryAt)
    : null;
}

export function refreshProblemMessage(
  code: RefreshProblemCode,
  retryAt: string | null,
): string {
  if (
    code === "DAILY_LIMIT_REACHED" &&
    retryAt !== null &&
    Number.isFinite(Date.parse(retryAt))
  ) {
    return (
      "The daily recommendation limit has been reached. " +
      `Try again after ${new Date(retryAt).toLocaleString()}.`
    );
  }

  return REFRESH_PROBLEM_MESSAGES[code];
}

export function isRefreshProblemCode(
  code: string,
): code is RefreshProblemCode {
  return (
    code === "DAILY_LIMIT_REACHED" ||
    code === "PROVIDER_BUSY" ||
    code === "PROVIDER_UNAVAILABLE"
  );
}