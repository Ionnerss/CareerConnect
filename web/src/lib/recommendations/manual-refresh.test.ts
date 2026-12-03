import { beforeEach, expect, it, vi } from "vitest";
import { processManualRecommendationRefresh } from "./manual-refresh";

const { rpc, processClaim, fail } = vi.hoisted(() => ({
  rpc: vi.fn(), processClaim: vi.fn(), fail: vi.fn(),
}));

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({ rpc }) }));

vi.mock("./worker", () => ({ processRecommendationClaim: processClaim }));

vi.mock("./worker-retry", () => ({ failRecommendationRefresh: fail }));

const user = "fe100000-0000-4000-8000-000000000001";
const token = "fe200000-0000-4000-8000-000000000001";

beforeEach(() => {
  vi.resetAllMocks();
  rpc.mockResolvedValue({ data: [{ claim_token: token }], error: null });
  processClaim.mockResolvedValue({ success: true });
});

it("immediately processes only the authenticated owner's claim", async () => {
  expect(await processManualRecommendationRefresh(user)).toBe("refreshed");
  expect(rpc).toHaveBeenCalledWith("claim_recommendation_refresh", { p_user_id: user, p_lease_seconds: 300 });
  expect(processClaim).toHaveBeenCalledExactlyOnceWith(token);
});

it("joins existing work without starting a duplicate", async () => {
  rpc.mockResolvedValue({ data: [], error: null });
  expect(await processManualRecommendationRefresh(user)).toBe("already_pending");
  expect(processClaim).not.toHaveBeenCalled();
});

it.each([null, [{ claim_token: "bad" }]])("rejects malformed claims", async (data) => {
  rpc.mockResolvedValue({ data, error: null });
  await expect(processManualRecommendationRefresh(user)).rejects.toThrow();
  expect(processClaim).not.toHaveBeenCalled();
});

it("rejects claim RPC errors", async () => {
  rpc.mockResolvedValue({ data: [], error: { message: "private" } });
  await expect(processManualRecommendationRefresh(user)).rejects.toThrow("Unable to claim");
});

it.each(["LOAD_FAILED", "CLAIM_UNAVAILABLE"])("releases unusable claim: %s", async (code) => {
  processClaim.mockResolvedValue({ success: false, code });
  await expect(processManualRecommendationRefresh(user)).rejects.toThrow();
  expect(fail).toHaveBeenCalledWith(token, "load_failed");
});

it.each(["GENERATION_FAILED", "PUBLICATION_FAILED"])("reports recorded failure: %s", async (code) => {
  processClaim.mockResolvedValue({ success: false, code, cleanup_failed: false });
  await expect(processManualRecommendationRefresh(user)).rejects.toThrow();
  expect(fail).not.toHaveBeenCalled();
});

it("does not release a run reservation owned by another invocation", async () => {
  processClaim.mockResolvedValue({ success: false, code: "RESERVATION_FAILED" });
  expect(await processManualRecommendationRefresh(user)).toBe("already_pending");
  expect(fail).not.toHaveBeenCalled();
});
