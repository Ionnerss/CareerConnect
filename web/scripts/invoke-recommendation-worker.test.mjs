import { describe, expect, it, vi } from "vitest";
import {
  formatWorkerReport,
  invokeRecommendationWorker,
} from "./invoke-recommendation-worker.mjs";

const base = {
  baseUrl: "https://app.example",
  secret: "test-secret",
};

const stats = {
  recovered: 0,
  selected: 1,
  claimed: 1,
  succeeded: 1,
  failed: 0,
  skipped: 0,
  claim_errors: 0,
  cleanup_errors: 0,
};

function response(body) {
  return Response.json(body);
}

describe("invokeRecommendationWorker", () => {
  it("sends one authenticated POST and returns only known counters", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      response({
        success: true,
        stats: { ...stats, private_field: "private-details" },
      }),
    );

    const result = await invokeRecommendationWorker({
      ...base,
      secret: " test-secret ",
      fetcher,
    });

    expect(fetcher).toHaveBeenCalledTimes(1);

    const [url, options] = fetcher.mock.calls[0];
    expect(url.href).toBe(
      "https://app.example/api/internal/recommendations/refresh",
    );
    expect(options).toMatchObject({
      method: "POST",
      headers: {
        Authorization: "Bearer test-secret",
        Accept: "application/json",
      },
      redirect: "manual",
      cache: "no-store",
    });
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(result).toEqual({ kind: "completed", stats });

    const report = formatWorkerReport(result);
    expect(report).toContain("Completed without reported worker errors.");
    expect(report).toContain("| succeeded | 1 |");
    expect(report).not.toContain("private-details");
  });

  it.each(["failed", "claim_errors", "cleanup_errors"])(
    "reports attention for %s",
    async (field) => {
      const result = await invokeRecommendationWorker({
        ...base,
        fetcher: async () =>
          response({
            success: true,
            stats: { ...stats, [field]: 1 },
          }),
      });

      expect(result.kind).toBe("attention");
      expect(formatWorkerReport(result)).toContain(
        "Completed with worker errors.",
      );
    },
  );

  it("reports disabled processing explicitly", async () => {
    const result = await invokeRecommendationWorker({
      ...base,
      fetcher: async () =>
        response({ success: true, skipped: true, reason: "DISABLED" }),
    });

    expect(result).toEqual({ kind: "disabled" });
    expect(formatWorkerReport(result)).toContain(
      "Skipped: application processing is disabled.",
    );
  });

  it("rejects an unknown skip reason", async () => {
    await expect(
      invokeRecommendationWorker({
        ...base,
        fetcher: async () =>
          response({ success: true, skipped: true, reason: "UNKNOWN" }),
      }),
    ).rejects.toThrow("unknown skip reason");
  });

  it.each([
    "not a URL",
    "http://remote.example",
    "http://localhost:3000",
    "https://user:password@app.example",
    "https://app.example/path",
    "https://app.example?token=value",
    "https://app.example/#fragment",
  ])("rejects invalid origin %s before fetching", async (baseUrl) => {
    const fetcher = vi.fn();

    await expect(
      invokeRecommendationWorker({ ...base, baseUrl, fetcher }),
    ).rejects.toThrow();

    expect(fetcher).not.toHaveBeenCalled();
  });

  it("allows local HTTP only with the local option", async () => {
    const result = await invokeRecommendationWorker({
      ...base,
      baseUrl: "http://127.0.0.1:3000",
      allowLocal: true,
      fetcher: async () =>
        response({ success: true, skipped: true, reason: "DISABLED" }),
    });

    expect(result.kind).toBe("disabled");

    await expect(
      invokeRecommendationWorker({
        ...base,
        baseUrl: "http://remote.example",
        allowLocal: true,
      }),
    ).rejects.toThrow("Use an HTTPS application origin");
  });

  it.each([undefined, "", "   ", "bad\nheader"])(
    "rejects invalid secret %j before fetching",
    async (secret) => {
      const fetcher = vi.fn();

      await expect(
        invokeRecommendationWorker({ ...base, secret, fetcher }),
      ).rejects.toThrow("valid RECOMMENDATION_WORKER_SECRET");

      expect(fetcher).not.toHaveBeenCalled();
    },
  );

  it("does not retry or expose network error details", async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error("private-token"));

    await expect(
      invokeRecommendationWorker({ ...base, fetcher }),
    ).rejects.toThrow(
      "Worker request did not complete. Check server state before invoking again.",
    );

    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("reports HTTP status without exposing the response body", async () => {
    await expect(
      invokeRecommendationWorker({
        ...base,
        fetcher: async () =>
          new Response("private-details", { status: 503 }),
      }),
    ).rejects.toThrow("Worker request failed (HTTP 503).");
  });

  it("rejects malformed JSON", async () => {
    await expect(
      invokeRecommendationWorker({
        ...base,
        fetcher: async () => new Response("<html>unexpected</html>"),
      }),
    ).rejects.toThrow("invalid JSON");
  });

  it("rejects an unsuccessful response", async () => {
    await expect(
      invokeRecommendationWorker({
        ...base,
        fetcher: async () => response({ success: false, stats }),
      }),
    ).rejects.toThrow("did not report a successful batch");
  });

  it.each([-1, 1.5, undefined])(
    "rejects invalid statistics: %j",
    async (claimed) => {
      await expect(
        invokeRecommendationWorker({
          ...base,
          fetcher: async () =>
            response({
              success: true,
              stats: { ...stats, claimed },
            }),
        }),
      ).rejects.toThrow("invalid batch statistics");
    },
  );
});