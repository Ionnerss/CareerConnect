import { beforeEach, describe, expect, it, vi } from "vitest";
import { reuseRecommendationRun } from "./result-cache";

const { mockService, mockRpc } = vi.hoisted(() => ({
  mockService: vi.fn(),
  mockRpc: vi.fn(),
}));

vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: mockService,
}));

const RUN_ID = "fc100000-0000-4000-8000-000000000001";

beforeEach(() => {
  vi.resetAllMocks();
  mockService.mockReturnValue({ rpc: mockRpc });
});

describe("reuseRecommendationRun", () => {
  it("returns true when the database reuses and publishes the run", async () => {
    mockRpc.mockResolvedValue({ data: true, error: null });

    await expect(reuseRecommendationRun(RUN_ID, 5)).resolves.toBe(true);

    expect(mockRpc).toHaveBeenCalledExactlyOnceWith(
      "reuse_recommendation_run",
      {
        p_run_id: RUN_ID,
        p_summary_count: 5,
        p_max_age_seconds: 900,
      },
    );
  });

  it("returns false on a cache miss so generation can continue", async () => {
    mockRpc.mockResolvedValue({ data: false, error: null });

    await expect(reuseRecommendationRun(RUN_ID, 0)).resolves.toBe(false);

    expect(mockRpc).toHaveBeenCalledWith(
      "reuse_recommendation_run",
      {
        p_run_id: RUN_ID,
        p_summary_count: 0,
        p_max_age_seconds: 900,
      },
    );
  });

  it("rejects database errors even when data is boolean", async () => {
    mockRpc.mockResolvedValue({
      data: true,
      error: { message: "Private database details" },
    });

    await expect(reuseRecommendationRun(RUN_ID, 5)).rejects.toThrow(
      "Unable to reuse recommendation results",
    );
  });

  it.each([null, undefined, 0, 1, "true", {}, []])(
    "rejects a non-boolean response: %j",
    async (data) => {
      mockRpc.mockResolvedValue({ data, error: null });

      await expect(reuseRecommendationRun(RUN_ID, 5)).rejects.toThrow(
        "Unable to reuse recommendation results",
      );
    },
  );

  it("propagates a rejected RPC", async () => {
    const error = new Error("RPC unavailable");
    mockRpc.mockRejectedValue(error);

    await expect(reuseRecommendationRun(RUN_ID, 5)).rejects.toBe(error);
  });

  it("propagates service-client creation failure", async () => {
    const error = new Error("Service unavailable");
    mockService.mockImplementation(() => {
      throw error;
    });

    await expect(reuseRecommendationRun(RUN_ID, 5)).rejects.toBe(error);
    expect(mockRpc).not.toHaveBeenCalled();
  });
});