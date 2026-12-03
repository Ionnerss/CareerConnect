import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createBudgetedRecommendationProviders,
  RecommendationProviderError,
} from "./provider-budget";

const {
  mockService,
  mockRpc,
  mockAsk,
  mockComplete,
} = vi.hoisted(() => ({
  mockService: vi.fn(),
  mockRpc: vi.fn(),
  mockAsk: vi.fn(),
  mockComplete: vi.fn(),
}));

vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: mockService,
}));

vi.mock("@/lib/ai/jev", () => ({
  askJevScores: mockAsk,
}));

vi.mock("./summaries", () => ({
  groqComplete: mockComplete,
}));

const USER_ID = "fb100000-0000-4000-8000-000000000001";
const TOKEN = "fb200000-0000-4000-8000-000000000001";
const RESET_AT = "2026-12-02T00:00:00+00:00";

const RESERVED = {
  status: "reserved",
  token: TOKEN,
  retry_at: null,
};

beforeEach(() => {
  vi.resetAllMocks();

  mockService.mockReturnValue({ rpc: mockRpc });

  mockRpc.mockImplementation(async (name: string) => {
    if (
      name === "reserve_recommendation_provider_call_detailed"
    ) {
      return { data: RESERVED, error: null };
    }

    if (name === "release_recommendation_provider_call") {
      return { data: true, error: null };
    }

    throw new Error("Unexpected RPC");
  });

  mockAsk.mockResolvedValue({});
  mockComplete.mockResolvedValue('{"summaries":[]}');
});

describe("createBudgetedRecommendationProviders", () => {
  it("reserves and releases capacity around a Jev call", async () => {
    const providers =
      createBudgetedRecommendationProviders(USER_ID);

    await expect(
      providers.options.ask({}, {}),
    ).resolves.toEqual({});

    expect(mockRpc.mock.calls).toEqual([
      [
        "reserve_recommendation_provider_call_detailed",
        {
          p_user_id: USER_ID,
          p_provider: "jev",
          p_lease_seconds: 60,
        },
      ],
      [
        "release_recommendation_provider_call",
        { p_token: TOKEN },
      ],
    ]);

    expect(mockRpc.mock.invocationCallOrder[0]).toBeLessThan(
      mockAsk.mock.invocationCallOrder[0],
    );

    expect(mockAsk.mock.invocationCallOrder[0]).toBeLessThan(
      mockRpc.mock.invocationCallOrder[1],
    );

    expect(() => providers.assertAvailable()).not.toThrow();
  });

  it("uses the Groq budget for summaries", async () => {
    const providers =
      createBudgetedRecommendationProviders(USER_ID);

    const messages = [
      { role: "user" as const, content: "Test input" },
    ];

    await providers.options.complete(messages);

    expect(mockComplete).toHaveBeenCalledWith(messages);

    expect(mockRpc).toHaveBeenCalledWith(
      "reserve_recommendation_provider_call_detailed",
      {
        p_user_id: USER_ID,
        p_provider: "groq",
        p_lease_seconds: 60,
      },
    );

    expect(mockRpc).toHaveBeenCalledWith(
      "release_recommendation_provider_call",
      { p_token: TOKEN },
    );

    expect(() => providers.assertAvailable()).not.toThrow();
  });

  it("preserves a daily denial and reset time after the caller catches it", async () => {
    mockRpc.mockResolvedValueOnce({
      data: {
        status: "daily_limit_reached",
        token: null,
        retry_at: RESET_AT,
      },
      error: null,
    });

    const providers =
      createBudgetedRecommendationProviders(USER_ID);

    let caught: unknown;

    try {
      await providers.options.ask({}, {});
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(
      RecommendationProviderError,
    );
    expect(caught).toMatchObject({
      reason: "daily_limit_reached",
      retryAt: RESET_AT,
    });

    // Simulate a helper catching the original error and
    // attempting to continue with fallback output.
    let publicationError: unknown;

    try {
      providers.assertAvailable();
    } catch (error) {
      publicationError = error;
    }

    expect(publicationError).toBe(caught);

    // The same attempt must stop making reservations.
    await expect(
      providers.options.complete([]),
    ).rejects.toBe(caught);

    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockAsk).not.toHaveBeenCalled();
    expect(mockComplete).not.toHaveBeenCalled();
  });

  it.each([
    "capacity_busy",
    "provider_disabled",
    "ineligible_user",
  ] as const)(
    "preserves %s without inventing a daily reset",
    async (reason) => {
      mockRpc.mockResolvedValueOnce({
        data: {
          status: reason,
          token: null,
          retry_at: null,
        },
        error: null,
      });

      const providers =
        createBudgetedRecommendationProviders(USER_ID);

      await expect(
        providers.options.ask({}, {}),
      ).rejects.toMatchObject({
        name: "RecommendationProviderError",
        reason,
        retryAt: null,
      });

      expect(() => providers.assertAvailable()).toThrow(
        RecommendationProviderError,
      );

      expect(mockAsk).not.toHaveBeenCalled();
      expect(mockRpc).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    null,
    TOKEN,
    {},
    {
      status: "reserved",
      token: "invalid",
      retry_at: null,
    },
    {
      status: "reserved",
      token: TOKEN,
      retry_at: RESET_AT,
    },
    {
      status: "daily_limit_reached",
      token: null,
      retry_at: null,
    },
    {
      status: "daily_limit_reached",
      token: null,
      retry_at: "not-a-date",
    },
    {
      status: "capacity_busy",
      token: TOKEN,
      retry_at: null,
    },
    {
      status: "capacity_busy",
      token: null,
      retry_at: RESET_AT,
    },
    {
      status: "unknown",
      token: null,
      retry_at: null,
    },
  ])("rejects malformed reservation data: %j", async (data) => {
    mockRpc.mockResolvedValueOnce({ data, error: null });

    const providers =
      createBudgetedRecommendationProviders(USER_ID);

    await expect(
      providers.options.ask({}, {}),
    ).rejects.toMatchObject({
      reason: "reservation_unavailable",
      retryAt: null,
    });

    expect(() => providers.assertAvailable()).toThrow(
      RecommendationProviderError,
    );

    expect(mockAsk).not.toHaveBeenCalled();
    expect(mockRpc).toHaveBeenCalledTimes(1);
  });

  it("treats RPC errors as infrastructure failures even with a denial payload", async () => {
    mockRpc.mockResolvedValueOnce({
      data: {
        status: "daily_limit_reached",
        token: null,
        retry_at: RESET_AT,
      },
      error: { message: "Private database details" },
    });

    const providers =
      createBudgetedRecommendationProviders(USER_ID);

    await expect(
      providers.options.ask({}, {}),
    ).rejects.toMatchObject({
      reason: "reservation_unavailable",
      retryAt: null,
      message: "Recommendation provider budget is unavailable",
    });

    expect(mockAsk).not.toHaveBeenCalled();
  });

  it("treats rejected reservation RPCs as infrastructure failures", async () => {
    mockRpc.mockRejectedValueOnce(
      new Error("Private connection details"),
    );

    const providers =
      createBudgetedRecommendationProviders(USER_ID);

    await expect(
      providers.options.ask({}, {}),
    ).rejects.toMatchObject({
      reason: "reservation_unavailable",
      retryAt: null,
    });

    expect(mockAsk).not.toHaveBeenCalled();
  });

  it("handles service-client creation failure", async () => {
    mockService.mockImplementationOnce(() => {
      throw new Error("Private configuration details");
    });

    const providers =
      createBudgetedRecommendationProviders(USER_ID);

    await expect(
      providers.options.ask({}, {}),
    ).rejects.toMatchObject({
      reason: "reservation_unavailable",
      retryAt: null,
    });

    expect(mockRpc).not.toHaveBeenCalled();
    expect(mockAsk).not.toHaveBeenCalled();
  });

  it("releases capacity after an ordinary provider failure", async () => {
    const providerError = new Error("Provider timeout");
    mockAsk.mockRejectedValueOnce(providerError);

    const providers =
      createBudgetedRecommendationProviders(USER_ID);

    await expect(
      providers.options.ask({}, {}),
    ).rejects.toBe(providerError);

    expect(mockRpc).toHaveBeenCalledWith(
      "release_recommendation_provider_call",
      { p_token: TOKEN },
    );

    expect(() => providers.assertAvailable()).not.toThrow();

    // Ordinary provider errors do not block later calls.
    await expect(
      providers.options.ask({}, {}),
    ).resolves.toEqual({});
  });

  it.each([
    { data: false, error: null },
    { data: null, error: null },
    {
      data: null,
      error: { message: "Private release details" },
    },
  ])("blocks publication when release fails: %j", async (release) => {
    mockRpc.mockResolvedValueOnce({
      data: RESERVED,
      error: null,
    });
    mockRpc.mockResolvedValueOnce(release);

    const providers =
      createBudgetedRecommendationProviders(USER_ID);

    await expect(
      providers.options.ask({}, {}),
    ).rejects.toMatchObject({
      reason: "release_failed",
      retryAt: null,
    });

    expect(() => providers.assertAvailable()).toThrow(
      "Unable to release recommendation provider capacity",
    );

    await expect(
      providers.options.complete([]),
    ).rejects.toMatchObject({
      reason: "release_failed",
      retryAt: null,
    });

    expect(mockRpc).toHaveBeenCalledTimes(2);
    expect(mockComplete).not.toHaveBeenCalled();
  });

  it("records cleanup failure when release throws after a successful call", async () => {
    mockRpc.mockResolvedValueOnce({
      data: RESERVED,
      error: null,
    });
    mockRpc.mockRejectedValueOnce(
      new Error("Private release details"),
    );

    const providers =
      createBudgetedRecommendationProviders(USER_ID);

    await expect(
      providers.options.complete([]),
    ).rejects.toMatchObject({
      reason: "release_failed",
      retryAt: null,
    });

    expect(() => providers.assertAvailable()).toThrow(
      RecommendationProviderError,
    );
  });

  it("preserves the provider error when release also fails", async () => {
    const providerError = new Error("Provider timeout");
    mockAsk.mockRejectedValueOnce(providerError);

    mockRpc.mockResolvedValueOnce({
      data: RESERVED,
      error: null,
    });
    mockRpc.mockRejectedValueOnce(
      new Error("Private release details"),
    );

    const providers =
      createBudgetedRecommendationProviders(USER_ID);

    await expect(
      providers.options.ask({}, {}),
    ).rejects.toBe(providerError);

    expect(() => providers.assertAvailable()).toThrow(
      "Unable to release recommendation provider capacity",
    );

    await expect(
      providers.options.complete([]),
    ).rejects.toMatchObject({
      reason: "release_failed",
      retryAt: null,
    });

    expect(mockRpc).toHaveBeenCalledTimes(2);
    expect(mockComplete).not.toHaveBeenCalled();
  });

  it("preserves an undefined rejection and still releases capacity", async () => {
    mockAsk.mockRejectedValueOnce(undefined);

    const providers =
      createBudgetedRecommendationProviders(USER_ID);

    await expect(
      providers.options.ask({}, {}),
    ).rejects.toBeUndefined();

    expect(mockRpc).toHaveBeenCalledWith(
      "release_recommendation_provider_call",
      { p_token: TOKEN },
    );

    expect(() => providers.assertAvailable()).not.toThrow();
  });

  it("serializes Jev calls within the worker attempt", async () => {
    let active = 0;
    let peak = 0;

    mockAsk.mockImplementation(async () => {
      active += 1;
      peak = Math.max(peak, active);

      await Promise.resolve();

      active -= 1;
      return {};
    });

    const providers =
      createBudgetedRecommendationProviders(USER_ID);

    await Promise.all([
      providers.options.ask({}, {}),
      providers.options.ask({}, {}),
      providers.options.ask({}, {}),
    ]);

    expect(mockAsk).toHaveBeenCalledTimes(3);
    expect(peak).toBe(1);
  });
});