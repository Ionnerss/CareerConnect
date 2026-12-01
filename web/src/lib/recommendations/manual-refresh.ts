import { z } from "zod";
import { createServiceClient } from "@/lib/supabase/service";
import { processRecommendationClaim } from "./worker";
import { failRecommendationRefresh } from "./worker-retry";

const claimsSchema = z.array(z.object({ claim_token: z.uuid() })).max(1);

/** Trusted server use only: userId must come from authorized session access. */
export async function processManualRecommendationRefresh(
  userId: string,
): Promise<"refreshed" | "already_pending"> {
  const { data, error } = await createServiceClient().rpc(
    "claim_recommendation_refresh",
    { p_user_id: userId, p_lease_seconds: 300 },
  );

  const claims = claimsSchema.safeParse(data);

  if (error || !claims.success) throw new Error("Unable to claim refresh");

  if (claims.data.length === 0) return "already_pending";

  const token = claims.data[0].claim_token;
  const result = await processRecommendationClaim(token);

  if (result.success) return "refreshed";

  // A reservation failure may mean another invocation owns this attempt.
  if (result.code === "RESERVATION_FAILED") return "already_pending";

  if (result.code === "LOAD_FAILED" || result.code === "CLAIM_UNAVAILABLE") {
    await failRecommendationRefresh(token, "load_failed");
  }
  
  // Generation/publication failures are already recorded by the worker.
  throw new Error("Unable to complete recommendation refresh");
}
