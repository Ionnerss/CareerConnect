import { describe, expect, it } from "vitest";
import {
  persistedRefreshProblem,
  providerRefreshProblem,
  refreshProblemMessage,
} from "./refresh-problem";
import type { RecommendationRefreshStatus } from "./refresh-status";

const RESET_AT = "2026-12-02T00:00:00+00:00";
const BEFORE_RESET = Date.parse("2026-12-01T20:00:00Z");

function status(
  overrides: Partial<RecommendationRefreshStatus> = {},
): RecommendationRefreshStatus {
  return {
    status: "retry_wait",
    stale: true,
    background_enabled: false,
    manual_pending: true,
    attempt_count: 0,
    max_attempts: 3,
    next_attempt_at: RESET_AT,
    last_failure_code: "generation_failed",
    generated_at: null,
    checked_at: null,
    provider_failure_reason: "daily_limit_reached",
    provider_retry_at: RESET_AT,
    ...overrides,
  };
}

describe("recommendation refresh problems", () => {
  it("retains the daily reset time", () => {
    expect(
      persistedRefreshProblem(status(), BEFORE_RESET),
    ).toMatchObject({
      code: "DAILY_LIMIT_REACHED",
      retryAt: RESET_AT,
    });
  });

  it("does not keep blocking after the reset", () => {
    expect(
      persistedRefreshProblem(
        status(),
        Date.parse(RESET_AT),
      ),
    ).toBeNull();
  });

  it("does not show an old failure while new work is running", () => {
    expect(
      persistedRefreshProblem(
        status({ status: "running" }),
        BEFORE_RESET,
      ),
    ).toBeNull();
  });

  it("does not show the failure for fresh results", () => {
    expect(
      persistedRefreshProblem(
        status({ stale: false }),
        BEFORE_RESET,
      ),
    ).toBeNull();
  });

  it("does not confuse capacity with daily exhaustion", () => {
    expect(
      providerRefreshProblem("capacity_busy", null),
    ).toMatchObject({
      code: "PROVIDER_BUSY",
      retryAt: null,
    });
  });

  it("does not invent a reset for infrastructure failures", () => {
    expect(
      providerRefreshProblem(
        "reservation_unavailable",
        null,
      ),
    ).toMatchObject({
      code: "PROVIDER_UNAVAILABLE",
      retryAt: null,
    });
  });

  it("does not present malformed reset information as a daily limit", () => {
    expect(
      providerRefreshProblem(
        "daily_limit_reached",
        "invalid",
      ),
    ).toMatchObject({
      code: "PROVIDER_UNAVAILABLE",
      retryAt: null,
    });
  });

  it("formats the reset using the local date formatter", () => {
    expect(
      refreshProblemMessage(
        "DAILY_LIMIT_REACHED",
        RESET_AT,
      ),
    ).toBe(
      "The daily recommendation limit has been reached. " +
        `Try again after ${new Date(RESET_AT).toLocaleString()}.`,
    );
  });
});