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

export type RecommendationProviderFailureReason =
  | "daily_limit_reached"
  | "capacity_busy"
  | "provider_disabled"
  | "ineligible_user"
  | "reservation_unavailable"
  | "release_failed";

const FAILURE_MESSAGES: Record<
  RecommendationProviderFailureReason,
  string
> = {
  daily_limit_reached:
    "The daily recommendation limit has been reached.",
  capacity_busy:
    "Recommendation provider capacity is temporarily busy.",
  provider_disabled:
    "The recommendation provider is disabled.",
  ineligible_user:
    "The user is not eligible for recommendation provider calls.",
  reservation_unavailable:
    "Recommendation provider budget is unavailable",
  release_failed:
    "Unable to release recommendation provider capacity",
};

export class RecommendationProviderError extends Error {
  constructor(
    readonly reason: RecommendationProviderFailureReason,
    readonly retryAt: string | null = null,
  ) {
    super(FAILURE_MESSAGES[reason]);
    this.name = "RecommendationProviderError";
  }
}

const reservationSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("reserved"),
    token: z.uuid(),
    retry_at: z.null(),
  }),
  z.object({
    status: z.literal("daily_limit_reached"),
    token: z.null(),
    retry_at: z.iso.datetime({ offset: true }),
  }),
  z.object({
    status: z.enum([
      "capacity_busy",
      "provider_disabled",
      "ineligible_user",
    ]),
    token: z.null(),
    retry_at: z.null(),
  }),
]);

export function createBudgetedRecommendationProviders(
  userId: string,
  options: BuildRecommendationsOptions = {},
) {
  let failure: RecommendationProviderError | null = null;
  let jevQueue: Promise<void> = Promise.resolve();

  const baseAsk: AskJev = options.ask ?? askJevScores;
  const baseComplete: CompleteText =
    options.complete ?? groqComplete;

  // Keep the first recorded failure so later calls or cleanup
  // cannot replace its reason or reset timestamp.
  function rememberFailure(
    error: RecommendationProviderError,
  ): RecommendationProviderError {
    failure ??= error;
    return failure;
  }

  async function withBudget<T>(
    provider: Provider,
    call: () => Promise<T>,
  ): Promise<T> {
    if (failure) {
      throw failure;
    }

    let service: ReturnType<typeof createServiceClient>;
    let reservationData: unknown;

    // Only infrastructure operations are inside this catch.
    // Known reservation outcomes are handled afterward.
    try {
      service = createServiceClient();

      const { data, error } = await service.rpc(
        "reserve_recommendation_provider_call_detailed",
        {
          p_user_id: userId,
          p_provider: provider,
          p_lease_seconds: PROVIDER_LEASE_SECONDS,
        },
      );

      if (error) {
        throw new Error("Provider reservation lookup failed");
      }

      reservationData = data;
    } catch {
      throw rememberFailure(
        new RecommendationProviderError(
          "reservation_unavailable",
        ),
      );
    }

    const parsed = reservationSchema.safeParse(reservationData);

    if (!parsed.success) {
      throw rememberFailure(
        new RecommendationProviderError(
          "reservation_unavailable",
        ),
      );
    }

    const reservation = parsed.data;

    if (reservation.status !== "reserved") {
      throw rememberFailure(
        new RecommendationProviderError(
          reservation.status,
          reservation.retry_at,
        ),
      );
    }

    const token = reservation.token;

    // Capture either outcome so cleanup runs before returning
    // or throwing, including when the provider rejects undefined.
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
      rememberFailure(
        new RecommendationProviderError("release_failed"),
      );
    }

    // Preserve the original provider error even if cleanup failed.
    // assertAvailable() will still expose the recorded cleanup failure.
    if (!outcome.success) {
      throw outcome.error;
    }

    if (releaseFailed) {
      assertAvailable();
    }

    return outcome.value;
  }

  const ask: AskJev = (state, questions) => {
    const result = jevQueue.then(() =>
      withBudget("jev", () => baseAsk(state, questions)),
    );

    // An ordinary provider error does not poison the queue.
    jevQueue = result.then(
      () => undefined,
      () => undefined,
    );

    return result;
  };

  const complete: CompleteText = (messages) =>
    withBudget("groq", () => baseComplete(messages));

  function assertAvailable(): void {
    if (failure) {
      throw failure;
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