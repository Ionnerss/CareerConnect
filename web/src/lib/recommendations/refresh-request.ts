import { processManualRecommendationRefresh } from "./manual-refresh";
import { authorizeRecommendationAccess } from "./refresh-preferences";
import {
  LOAD_FAILED_ERROR,
  type RecommendationInputsErrorCode,
} from "./recommendation-inputs";
import { recommendationRefreshStatusSchema } from "./refresh-status";
import {
  RecommendationRefreshProblem,
  persistedRefreshProblem,
  type RefreshProblemCode,
} from "./refresh-problem";

export type RefreshRequestResponse =
  | {
      success: true;
      status: "queued" | "already_pending" | "refreshed";
    }
  | {
      success: false;
      code:
        | RecommendationInputsErrorCode
        | "RATE_LIMITED"
        | RefreshProblemCode;
      error: string;
      retry_at?: string | null;
    };

function problemResponse(
  problem: RecommendationRefreshProblem,
): RefreshRequestResponse {
  return {
    success: false,
    code: problem.code,
    error: problem.message,
    retry_at: problem.retryAt,
  };
}

function loadFailure(): RefreshRequestResponse {
  return {
    success: false,
    code: "LOAD_FAILED",
    error: LOAD_FAILED_ERROR,
  };
}

export async function requestRecommendationRefresh(
  options: { immediate?: boolean } = {},
): Promise<RefreshRequestResponse> {
  const access = await authorizeRecommendationAccess();

  if (!access.success) return access;

  if (options.immediate) {
    const { data, error } = await access.client.rpc(
      "get_recommendation_refresh_status",
    );

    if (error) return loadFailure();

    const parsed =
      recommendationRefreshStatusSchema.safeParse(data);

    if (!parsed.success) return loadFailure();

    const problem = persistedRefreshProblem(parsed.data);

    if (problem?.code === "DAILY_LIMIT_REACHED") {
      return problemResponse(problem);
    }
  }

  // The database independently derives auth.uid().
  const { data, error } = await access.client.rpc(
    "request_recommendation_refresh",
  );

  if (error) return loadFailure();

  if (data === "queued" || data === "already_pending") {
    if (!options.immediate) {
      return { success: true, status: data };
    }

    try {
      const status =
        await processManualRecommendationRefresh(
          access.userId,
        );

      return { success: true, status };
    } catch (error) {
      if (error instanceof RecommendationRefreshProblem) {
        return problemResponse(error);
      }

      return loadFailure();
    }
  }

  if (data === "rate_limited") {
    return {
      success: false,
      code: "RATE_LIMITED",
      error: "Please wait before requesting another refresh.",
    };
  }

  return loadFailure();
}