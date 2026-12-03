// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ApplicantStatusSelect from "./select-applicant-status";

const mocks = vi.hoisted(() => ({ updateApplicantStatus: vi.fn() }));

vi.mock("@/app/recruiter/jobs/[jobId]/applicants/actions", () => ({
  updateApplicantStatus: mocks.updateApplicantStatus,
}));

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(cleanup);

function renderSelect() {
  render(<ApplicantStatusSelect applicationId="app-1" jobId="job-1" initialStatus="In Progress" />);
  return screen.getByRole("combobox") as HTMLSelectElement;
}

describe("ApplicantStatusSelect", () => {
  it("offers every application status and starts on the current one", () => {
    const select = renderSelect();

    expect(select.value).toBe("In Progress");
    expect([...select.options].map((option) => option.value)).toEqual([
      "In Progress",
      "Interview",
      "Accepted",
      "Rejected",
    ]);
  });

  it("saves the new status for this application", async () => {
    mocks.updateApplicantStatus.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    const select = renderSelect();

    await user.selectOptions(select, "Interview");

    expect(mocks.updateApplicantStatus).toHaveBeenCalledWith("app-1", "job-1", "Interview");
    await waitFor(() => expect(select.disabled).toBe(false));
    expect(select.value).toBe("Interview");
    expect(screen.queryByText(/unable/i)).toBeNull();
  });

  it("goes back to the previous status and explains when saving fails", async () => {
    mocks.updateApplicantStatus.mockResolvedValue({ success: false, error: "Unauthorized." });
    const user = userEvent.setup();
    const select = renderSelect();

    await user.selectOptions(select, "Rejected");

    expect(await screen.findByText("Unauthorized.")).toBeTruthy();
    expect(select.value).toBe("In Progress");
  });

  it("shows a default message when the server gives no reason", async () => {
    mocks.updateApplicantStatus.mockResolvedValue({ success: false });
    const user = userEvent.setup();
    const select = renderSelect();

    await user.selectOptions(select, "Accepted");

    expect(await screen.findByText("Unable to update status.")).toBeTruthy();
    expect(select.value).toBe("In Progress");
  });
});
describe("ApplicantStatusSelect additional edge cases", () => {
  it.each(["Interview", "Accepted", "Rejected"] as const)(
    "initializes correctly with %s status",
    (initialStatus) => {
      render(
        <ApplicantStatusSelect
          applicationId="app-1"
          jobId="job-1"
          initialStatus={initialStatus}
        />,
      );

      const select = screen.getByRole("combobox") as HTMLSelectElement;

      expect(select.value).toBe(initialStatus);
      expect(select.disabled).toBe(false);
      expect(mocks.updateApplicantStatus).not.toHaveBeenCalled();
    },
  );

  it("disables the selector while a status update is pending", async () => {
    let resolveUpdate!: (result: { success: boolean }) => void;

    mocks.updateApplicantStatus.mockReturnValue(
      new Promise<{ success: boolean }>((resolve) => {
        resolveUpdate = resolve;
      }),
    );

    const user = userEvent.setup();
    const select = renderSelect();

    await user.selectOptions(select, "Interview");

    expect(select.disabled).toBe(true);
    expect(select.value).toBe("Interview");

    resolveUpdate({ success: true });

    await waitFor(() => expect(select.disabled).toBe(false));

    expect(select.value).toBe("Interview");
  });

  it("prevents additional status changes while an update is pending", async () => {
    let resolveUpdate!: (result: { success: boolean }) => void;

    mocks.updateApplicantStatus.mockReturnValue(
      new Promise<{ success: boolean }>((resolve) => {
        resolveUpdate = resolve;
      }),
    );

    const user = userEvent.setup();
    const select = renderSelect();

    await user.selectOptions(select, "Interview");

    expect(select.disabled).toBe(true);

    await user.selectOptions(select, "Accepted");

    expect(mocks.updateApplicantStatus).toHaveBeenCalledTimes(1);
    expect(select.value).toBe("Interview");

    resolveUpdate({ success: true });

    await waitFor(() => expect(select.disabled).toBe(false));
  });

  it("re-enables the selector after a failed update", async () => {
    mocks.updateApplicantStatus.mockResolvedValue({
      success: false,
      error: "Update failed.",
    });

    const user = userEvent.setup();
    const select = renderSelect();

    await user.selectOptions(select, "Accepted");

    expect(await screen.findByText("Update failed.")).toBeTruthy();

    await waitFor(() => expect(select.disabled).toBe(false));

    expect(select.value).toBe("In Progress");
  });

  it("clears the previous error after a successful retry", async () => {
    mocks.updateApplicantStatus
      .mockResolvedValueOnce({
        success: false,
        error: "Update failed.",
      })
      .mockResolvedValueOnce({
        success: true,
      });

    const user = userEvent.setup();
    const select = renderSelect();

    await user.selectOptions(select, "Interview");

    expect(await screen.findByText("Update failed.")).toBeTruthy();

    await waitFor(() => expect(select.disabled).toBe(false));

    await user.selectOptions(select, "Interview");

    await waitFor(() => {
      expect(select.disabled).toBe(false);
      expect(select.value).toBe("Interview");
      expect(screen.queryByText("Update failed.")).toBeNull();
    });

    expect(mocks.updateApplicantStatus).toHaveBeenCalledTimes(2);
  });

  it("supports consecutive successful status changes", async () => {
    mocks.updateApplicantStatus.mockResolvedValue({
      success: true,
    });

    const user = userEvent.setup();
    const select = renderSelect();

    await user.selectOptions(select, "Interview");

    await waitFor(() => expect(select.disabled).toBe(false));

    await user.selectOptions(select, "Accepted");

    await waitFor(() => expect(select.disabled).toBe(false));

    expect(select.value).toBe("Accepted");

    expect(mocks.updateApplicantStatus).toHaveBeenNthCalledWith(
      1,
      "app-1",
      "job-1",
      "Interview",
    );

    expect(mocks.updateApplicantStatus).toHaveBeenNthCalledWith(
      2,
      "app-1",
      "job-1",
      "Accepted",
    );
  });

  it("restores the latest successful status when a subsequent update fails", async () => {
    mocks.updateApplicantStatus
      .mockResolvedValueOnce({
        success: true,
      })
      .mockResolvedValueOnce({
        success: false,
        error: "Status update failed.",
      });

    const user = userEvent.setup();
    const select = renderSelect();

    await user.selectOptions(select, "Interview");

    await waitFor(() => expect(select.disabled).toBe(false));

    expect(select.value).toBe("Interview");

    await user.selectOptions(select, "Accepted");

    expect(
      await screen.findByText("Status update failed."),
    ).toBeTruthy();

    expect(select.value).toBe("Interview");
  });

  it("keeps status selectors independent for different applications", async () => {
    mocks.updateApplicantStatus.mockResolvedValue({
      success: true,
    });

    const user = userEvent.setup();

    render(
      <>
        <ApplicantStatusSelect
          applicationId="app-1"
          jobId="job-1"
          initialStatus="In Progress"
        />

        <ApplicantStatusSelect
          applicationId="app-2"
          jobId="job-1"
          initialStatus="Interview"
        />
      </>,
    );

    const [firstSelect, secondSelect] = screen.getAllByRole(
      "combobox",
    ) as HTMLSelectElement[];

    await user.selectOptions(firstSelect, "Accepted");

    await waitFor(() => expect(firstSelect.disabled).toBe(false));

    expect(firstSelect.value).toBe("Accepted");
    expect(secondSelect.value).toBe("Interview");

    expect(mocks.updateApplicantStatus).toHaveBeenCalledExactlyOnceWith(
      "app-1",
      "job-1",
      "Accepted",
    );
  });
});