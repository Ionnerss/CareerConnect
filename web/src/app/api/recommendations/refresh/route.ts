export const runtime = "nodejs";
export const maxDuration = 240;

import {
  BACKEND_ERROR,
  RECOMMENDATIONS_ERROR_STATUS,
} from "@/lib/recommendations/api-response";
import { requestRecommendationRefresh } from "@/lib/recommendations/refresh-request";

const NO_STORE = {
  "Cache-Control": "private, no-store",
};

const ERROR_STATUS = {
  ...RECOMMENDATIONS_ERROR_STATUS,
  RATE_LIMITED: 429,
  DAILY_LIMIT_REACHED: 429,
  PROVIDER_BUSY: 503,
  PROVIDER_UNAVAILABLE: 503,
};

export async function POST() {
  try {
    const result = await requestRecommendationRefresh({ immediate: true });

    if (result.success) {
      return Response.json(result, {
        status: result.status === "refreshed" ? 200 : 202,
        headers: NO_STORE,
      });
    }

    const retryAfter =
      result.code === "RATE_LIMITED"
        ? 60
        : result.code === "DAILY_LIMIT_REACHED" &&
            result.retry_at
          ? Math.max(
              1,
              Math.ceil(
                (Date.parse(result.retry_at) - Date.now()) /
                  1000,
              ),
            )
          : null;

    return Response.json(result, {
      status: ERROR_STATUS[result.code],
      headers: {
        ...NO_STORE,
        ...(retryAfter !== null &&
        Number.isFinite(retryAfter)
          ? { "Retry-After": String(retryAfter) }
          : {}),
      },
    });
  } catch {
    return Response.json(
      {
        success: false,
        code: "BACKEND_ERROR",
        error: BACKEND_ERROR,
      },
      {
        status: 500,
        headers: NO_STORE,
      },
    );
  }
}