import { beforeEach, describe, expect, it, vi } from "vitest";
import { requestRecommendationRefresh } from "./refresh-request";
import { RecommendationRefreshProblem } from "./refresh-problem";

const STATUS = {
  status: "idle",
  stale: false,
  background_enabled: false,
  manual_pending: false,
  attempt_count: 0,
  max_attempts: 3,
  next_attempt_at: null,
  last_failure_code: null,
  generated_at: null,
  checked_at: null,
  provider_failure_reason: null,
  provider_retry_at: null,
};

const { mockAuthorize, mockRpc, mockManual } = vi.hoisted(() => ({
  mockManual: vi.fn(),
  mockAuthorize: vi.fn(),
  mockRpc: vi.fn(),
}));

vi.mock("./refresh-preferences", () => ({
  authorizeRecommendationAccess: mockAuthorize,
}));

vi.mock("./manual-refresh", () => ({ processManualRecommendationRefresh: mockManual }));

beforeEach(() => {
  vi.resetAllMocks();
  mockManual.mockResolvedValue("refreshed");

  mockAuthorize.mockResolvedValue({
    success: true,
    userId: "fe100000-0000-4000-8000-000000000001",
    client: { rpc: mockRpc },
  });

  mockRpc.mockImplementation(async (name: string) => ({
    data:
      name === "get_recommendation_refresh_status"
        ? STATUS
        : "queued",
    error: null,
  }));
});

describe("requestRecommendationRefresh", () => {
  it.each(["queued", "already_pending"] as const)(
    "returns the database queue result %s",
    async (status) => {
      mockRpc.mockResolvedValue({
        data: status,
        error: null,
      });

      expect(await requestRecommendationRefresh()).toEqual({
        success: true,
        status,
      });
    },
  );

  it.each([
    "UNAUTHENTICATED",
    "MFA_REQUIRED",
    "NOT_JOB_SEEKER",
  ] as const)(
    "stops before queueing when authorization returns %s",
    async (code) => {
      const failure = {
        success: false,
        code,
        error: "Access denied.",
      };

      mockAuthorize.mockResolvedValue(failure);

      expect(await requestRecommendationRefresh()).toEqual(
        failure,
      );

      expect(mockRpc).not.toHaveBeenCalled();
    },
  );

  it("returns a rate-limit response for the cooldown", async () => {
    mockRpc.mockResolvedValue({
      data: "rate_limited",
      error: null,
    });

    expect(await requestRecommendationRefresh()).toEqual({
      success: false,
      code: "RATE_LIMITED",
      error: "Please wait before requesting another refresh.",
    });
  });

  it("handles database errors without exposing their details", async () => {
    mockRpc.mockResolvedValue({
      data: null,
      error: { message: "Private database details" },
    });

    const result = await requestRecommendationRefresh();

    expect(result).toMatchObject({
      success: false,
      code: "LOAD_FAILED",
    });

    expect(JSON.stringify(result)).not.toContain(
      "Private database details",
    );
  });

  it("rejects an unexpected database response", async () => {
    mockRpc.mockResolvedValue({
      data: "unexpected",
      error: null,
    });

    expect(await requestRecommendationRefresh()).toMatchObject({
      success: false,
      code: "LOAD_FAILED",
    });
  });

  it("calls the queue function without a caller-selected identity", async () => {
    await requestRecommendationRefresh();

    expect(mockAuthorize).toHaveBeenCalledOnce();

    expect(mockRpc).toHaveBeenCalledExactlyOnceWith(
      "request_recommendation_refresh",
    );
  });
});
it("immediately runs queued work for the session owner", async () => {
  expect(await requestRecommendationRefresh({ immediate: true })).toEqual({ success: true, status: "refreshed" });
  expect(mockManual).toHaveBeenCalledExactlyOnceWith("fe100000-0000-4000-8000-000000000001");
});
it("attempts existing pending work when it can be claimed", async () => {
  mockRpc.mockImplementation(async (name: string) => ({
    data:
      name === "get_recommendation_refresh_status"
        ? STATUS
        : "already_pending",
    error: null,
  }));
  expect(await requestRecommendationRefresh({ immediate: true })).toEqual({ success: true, status: "refreshed" });
});
it("does not generate when the cooldown rejects the request", async () => {
  mockRpc.mockResolvedValue({ data: "rate_limited", error: null });
  await requestRecommendationRefresh({ immediate: true });
  expect(mockManual).not.toHaveBeenCalled();
});
it("does not generate for an unauthorized caller", async () => {
  mockAuthorize.mockResolvedValue({ success: false, code: "UNAUTHENTICATED", error: "Denied" });
  await requestRecommendationRefresh({ immediate: true });
  expect(mockManual).not.toHaveBeenCalled();
});
it("sanitizes immediate generation failure", async () => {
  mockManual.mockRejectedValue(new Error("private"));
  const result = await requestRecommendationRefresh({ immediate: true });
  expect(result).toMatchObject({ success: false, code: "LOAD_FAILED" });
  expect(JSON.stringify(result)).not.toContain("private");
});
it("returns a distinct daily-limit response from generation", async () => {
  const resetAt = "2099-12-02T00:00:00+00:00";

  mockManual.mockRejectedValueOnce(
    new RecommendationRefreshProblem(
      "DAILY_LIMIT_REACHED",
      resetAt,
    ),
  );

  expect(
    await requestRecommendationRefresh({
      immediate: true,
    }),
  ).toMatchObject({
    success: false,
    code: "DAILY_LIMIT_REACHED",
    retry_at: resetAt,
  });
});

it("returns the persisted daily denial without queueing or generating", async () => {
  const resetAt = "2099-12-02T00:00:00+00:00";

  mockRpc.mockResolvedValueOnce({
    data: {
      ...STATUS,
      status: "retry_wait",
      stale: true,
      manual_pending: true,
      last_failure_code: "generation_failed",
      provider_failure_reason: "daily_limit_reached",
      provider_retry_at: resetAt,
      next_attempt_at: resetAt,
    },
    error: null,
  });

  expect(
    await requestRecommendationRefresh({
      immediate: true,
    }),
  ).toMatchObject({
    success: false,
    code: "DAILY_LIMIT_REACHED",
    retry_at: resetAt,
  });

  expect(mockRpc).toHaveBeenCalledExactlyOnceWith(
    "get_recommendation_refresh_status",
  );
  expect(mockManual).not.toHaveBeenCalled();
});

it("returns a distinct busy-service response", async () => {
  mockManual.mockRejectedValueOnce(
    new RecommendationRefreshProblem("PROVIDER_BUSY"),
  );

  expect(
    await requestRecommendationRefresh({
      immediate: true,
    }),
  ).toMatchObject({
    success: false,
    code: "PROVIDER_BUSY",
    retry_at: null,
  });
});