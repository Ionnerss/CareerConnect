import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  cancelInterviewAction,
  createInterviewAction,
  updateInterviewAction,
} from "./actions";

const mocks = vi.hoisted(() => ({
  createInterview: vi.fn(),
  updateInterview: vi.fn(),
  cancelInterview: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/recruiter/interviews", () => ({
  createInterview: mocks.createInterview,
  updateInterview: mocks.updateInterview,
  cancelInterview: mocks.cancelInterview,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

const APPLICATION_ID = "11111111-1111-4111-8111-111111111111";
const INTERVIEW_ID = "22222222-2222-4222-8222-222222222222";
const JOB_ID = "33333333-3333-4333-8333-333333333333";

const input = { scheduledAt: "2026-12-10T15:00", durationMinutes: 30 };
const success = { success: true, interviewId: INTERVIEW_ID, jobId: JOB_ID };
const failure = { success: false, error: "This interview was not found." };

beforeEach(() => {
  vi.resetAllMocks();
});

describe("createInterviewAction", () => {
  it("passes the application id and input to createInterview", async () => {
    mocks.createInterview.mockResolvedValue(success);

    await createInterviewAction(APPLICATION_ID, input);

    expect(mocks.createInterview).toHaveBeenCalledWith(APPLICATION_ID, input);
  });

  it("refreshes the interviews and applicants pages after a successful create", async () => {
    mocks.createInterview.mockResolvedValue(success);

    const result = await createInterviewAction(APPLICATION_ID, input);

    expect(result).toEqual(success);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/recruiter/interviews");
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      `/recruiter/jobs/${JOB_ID}/applicants`,
    );
  });

  it("only refreshes the interviews page when there is no job id", async () => {
    mocks.createInterview.mockResolvedValue({ ...success, jobId: null });

    await createInterviewAction(APPLICATION_ID, input);

    expect(mocks.revalidatePath).toHaveBeenCalledTimes(1);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/recruiter/interviews");
  });

  it("returns the error and refreshes nothing when create fails", async () => {
    mocks.createInterview.mockResolvedValue(failure);

    const result = await createInterviewAction(APPLICATION_ID, input);

    expect(result).toEqual(failure);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("updateInterviewAction", () => {
  it("passes the interview id and input to updateInterview and refreshes on success", async () => {
    mocks.updateInterview.mockResolvedValue(success);

    const result = await updateInterviewAction(INTERVIEW_ID, input);

    expect(mocks.updateInterview).toHaveBeenCalledWith(INTERVIEW_ID, input);
    expect(result).toEqual(success);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/recruiter/interviews");
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      `/recruiter/jobs/${JOB_ID}/applicants`,
    );
  });

  it("returns field errors and refreshes nothing when update fails", async () => {
    const fieldFailure = {
      success: false,
      error: "Please fix the highlighted fields.",
      fieldErrors: { scheduledAt: "Interview time must be in the future." },
    };
    mocks.updateInterview.mockResolvedValue(fieldFailure);

    const result = await updateInterviewAction(INTERVIEW_ID, input);

    expect(result).toEqual(fieldFailure);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("cancelInterviewAction", () => {
  it("passes the interview id to cancelInterview and refreshes on success", async () => {
    mocks.cancelInterview.mockResolvedValue(success);

    const result = await cancelInterviewAction(INTERVIEW_ID);

    expect(mocks.cancelInterview).toHaveBeenCalledWith(INTERVIEW_ID);
    expect(result).toEqual(success);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/recruiter/interviews");
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      `/recruiter/jobs/${JOB_ID}/applicants`,
    );
  });

  it("returns the error and refreshes nothing when cancel fails", async () => {
    mocks.cancelInterview.mockResolvedValue(failure);

    const result = await cancelInterviewAction(INTERVIEW_ID);

    expect(result).toEqual(failure);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
