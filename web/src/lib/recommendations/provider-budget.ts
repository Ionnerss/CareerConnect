import { z } from "zod";
import { askJevScores } from "@/lib/ai/jev";
import { createServiceClient } from "@/lib/supabase/service";
import type { AskJev } from "./job-fit";
import type { BuildRecommendationsOptions } from "./recommend";
import { groqComplete, type CompleteText } from "./summaries";

const PROVIDER_LEASE_SECONDS = 60;

type Provider = "jev" | "groq";

type ProviderOutcome<T> =
  | { success: true; value: T }
  | { success: false; error: unknown };

export function createBudgetedRecommendationProviders(
  userId: string,
  options: BuildRecommendationsOptions = {},
) {
  let budgetUnavailable = false;
  let jevQueue: Promise<void> = Promise.resolve();

  const baseAsk: AskJev = options.ask ?? askJevScores;
  const baseComplete: CompleteText = options.complete ?? groqComplete;

  async function withBudget<T>(
    provider: Provider,
    call: () => Promise<T>,
  ): Promise<T> {
    if (budgetUnavailable) {
      throw new Error("Recommendation provider budget is unavailable");
    }

    let service: ReturnType<typeof createServiceClient>;
    let token: string;

    try {
      service = createServiceClient();

      const { data, error } = await service.rpc(
        "reserve_recommendation_provider_call",
        {
          p_user_id: userId,
          p_provider: provider,
          p_lease_seconds: PROVIDER_LEASE_SECONDS,
        },
      );

      const parsedToken = z.uuid().safeParse(data);

      if (error || !parsedToken.success) {
        throw new Error("Provider reservation unavailable");
      }

      token = parsedToken.data;
    } catch {
      budgetUnavailable = true;
      throw new Error("Recommendation provider budget is unavailable");
    }

    // Capture either outcome so cleanup runs before returning or throwing.
    // A separate success flag also preserves rejections such as undefined.
    let outcome: ProviderOutcome<T>;

    try {
      outcome = { success: true, value: await call() };
    } catch (error) {
      outcome = { success: false, error };
    }

    let releaseFailed = false;

    try {
      const { data, error } = await service.rpc(
        "release_recommendation_provider_call",
        { p_token: token },
      );

      releaseFailed = Boolean(error) || data !== true;
    } catch {
      releaseFailed = true;
    }

    if (releaseFailed) {
      // Provider helpers may catch errors and return fallback results.
      // assertAvailable() must still prevent publication in this case.
      budgetUnavailable = true;
    }

    if (!outcome.success) {
      throw outcome.error;
    }

    if (releaseFailed) {
      throw new Error(
        "Unable to release recommendation provider capacity",
      );
    }

    return outcome.value;
  }

  const ask: AskJev = (state, questions) => {
    const result = jevQueue.then(() =>
      withBudget("jev", () => baseAsk(state, questions)),
    );

    // Keep the queue usable after an ordinary provider failure.
    jevQueue = result.then(
      () => undefined,
      () => undefined,
    );

    return result;
  };

  const complete: CompleteText = (messages) =>
    withBudget("groq", () => baseComplete(messages));

  function assertAvailable(): void {
    if (budgetUnavailable) {
      throw new Error("Recommendation provider budget is unavailable");
    }
  }

  return {
    options: {
      ...options,
      ask,
      complete,
    },
    assertAvailable,
  };
}