// @vitest-environment jsdom

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
  fireEvent,
  act,
} from "@testing-library/react";

import userEvent from "@testing-library/user-event";
import JobApplicationForm from "./JobApplicationForm";

const mocks = vi.hoisted(() => ({
  getActiveApplicationResumes: vi.fn(),
  submitJobApplication: vi.fn(),
  getApplicationProfileImport: vi.fn(),
  uploadApplicationCoverLetter: vi.fn(),
}));

vi.mock("@/app/jobs/actions", () => ({
  getActiveApplicationResumes: mocks.getActiveApplicationResumes,
  submitJobApplication: mocks.submitJobApplication,
}));

vi.mock("@/app/jobs/[jobID]/apply/profile-import-actions", () => ({
  getApplicationProfileImport: mocks.getApplicationProfileImport,
}));

vi.mock("@/app/jobs/cover-letter-actions", () => ({
  uploadApplicationCoverLetter: mocks.uploadApplicationCoverLetter,
}));

const JOB_ID = "11111111-1111-4111-8111-111111111111";
const RESUME_ID = "22222222-2222-4222-8222-222222222222";
const APPLICATION_ID = "33333333-3333-4333-8333-333333333333";

const sampleResumes = [
  {
    id: RESUME_ID,
    file_name: "Software-Engineer.pdf",
  },
];

type User = ReturnType<typeof userEvent.setup>;

function renderForm() {
  return render(
    <JobApplicationForm
      jobId={JOB_ID}
      jobTitle="Software Engineer"
      company="Example Company"
    />,
  );
}

async function waitForResumes() {
  const select = screen.getByLabelText(
    /saved resume \/ cv/i,
  ) as HTMLSelectElement;

  await waitFor(() => expect(select.disabled).toBe(false));

  return select;
}

async function fillPersonalInformation(user: User) {
  await user.type(
    screen.getByLabelText(/first name/i),
    "Alex",
  );

  await user.type(
    screen.getByLabelText(/last name/i),
    "Smith",
  );

  await user.type(
    screen.getByLabelText(/email address/i),
    "alex@example.com",
  );

  await user.type(
    screen.getByLabelText(/phone number/i),
    "5145551234",
  );
}

async function fillRequiredFields(user: User) {
  const select = await waitForResumes();

  await fillPersonalInformation(user);
  await user.selectOptions(select, RESUME_ID);
}

async function openConfirmation(user: User) {
  await fillRequiredFields(user);

  await user.click(
    screen.getByRole("button", {
      name: "Continue to confirmation",
    }),
  );

  return screen.findByRole("dialog");
}

async function confirmApplication(user: User) {
  const dialog = screen.getByRole("dialog");

  await user.click(
    within(dialog).getByRole("checkbox"),
  );

  await user.click(
    within(dialog).getByRole("button", {
      name: "Confirm submission",
    }),
  );
}

function deferred<T>() {
  let resolve!: (value: T) => void;

  const promise = new Promise<T>((res) => {
    resolve = res;
  });

  return { promise, resolve };
}

beforeEach(() => {
  vi.resetAllMocks();

  mocks.getActiveApplicationResumes.mockResolvedValue({
    ok: true,
    resumes: sampleResumes,
  });

  mocks.submitJobApplication.mockResolvedValue({
    ok: true,
    applicationId: APPLICATION_ID,
  });

  mocks.uploadApplicationCoverLetter.mockResolvedValue({
    ok: true,
  });
});

afterEach(cleanup);

// ==================================================
// 1. Resume loading
// ==================================================

describe("JobApplicationForm resume loading", () => {
  it("loads and displays available saved resumes", async () => {
    renderForm();

    const select = await waitForResumes();

    expect(
      [...select.options].map((option) => option.value),
    ).toEqual(["", RESUME_ID]);

    expect(select.value).toBe("");

    expect(
      mocks.getActiveApplicationResumes,
    ).toHaveBeenCalledOnce();

    expect(mocks.submitJobApplication).not.toHaveBeenCalled();
  });

  it("disables continuation while resumes are loading", async () => {
    const pending = deferred<{
      ok: true;
      resumes: typeof sampleResumes;
    }>();

    mocks.getActiveApplicationResumes.mockReturnValue(
      pending.promise,
    );

    renderForm();

    const select = screen.getByLabelText(
      /saved resume \/ cv/i,
    ) as HTMLSelectElement;

    const button = screen.getByRole("button", {
      name: "Continue to confirmation",
    }) as HTMLButtonElement;

    expect(select.disabled).toBe(true);
    expect(button.disabled).toBe(true);

    await act(async () => {
      pending.resolve({
        ok: true,
        resumes: sampleResumes,
      });
    });

    expect(select.disabled).toBe(false);
    expect(button.disabled).toBe(false);
  });

  it("shows an upload link when no saved resumes exist", async () => {
    mocks.getActiveApplicationResumes.mockResolvedValue({
      ok: true,
      resumes: [],
    });

    renderForm();

    expect(
      await screen.findByText(/no saved resumes available/i),
    ).toBeTruthy();

    expect(
      screen
        .getByRole("link", { name: "Upload a new resume" })
        .getAttribute("href"),
    ).toBe("/upload-resume");

    expect(mocks.submitJobApplication).not.toHaveBeenCalled();
  });

  it.each([
    [
      "signed_out",
      "Please sign in to access your saved resumes.",
    ],
    [
      "database_error",
      "Unable to load saved resumes.",
    ],
  ])(
    "handles resume loading failure: %s",
    async (reason, message) => {
      mocks.getActiveApplicationResumes.mockResolvedValue({
        ok: false,
        reason,
      });

      renderForm();

      expect(
        (await screen.findByRole("alert")).textContent,
      ).toContain(message);

      expect(mocks.submitJobApplication).not.toHaveBeenCalled();
    },
  );

  it("handles unexpected resume loading exceptions", async () => {
    mocks.getActiveApplicationResumes.mockRejectedValue(
      new Error("Network failure"),
    );

    renderForm();

    expect(
      (await screen.findByRole("alert")).textContent,
    ).toContain("Unable to load saved resumes.");
  });
});

// ==================================================
// 2. Form validation
// ==================================================

describe("JobApplicationForm validation", () => {
  it("requires all personal information fields", async () => {
    const user = userEvent.setup();

    renderForm();

    const select = await waitForResumes();
    await user.selectOptions(select, RESUME_ID);

    for (const label of [
      /first name/i,
      /last name/i,
      /email address/i,
      /phone number/i,
    ]) {
      const input = screen.getByLabelText(
        label,
      ) as HTMLInputElement;

      expect(input.required).toBe(true);
      expect(input.checkValidity()).toBe(false);
    }

    await user.click(
      screen.getByRole("button", {
        name: "Continue to confirmation",
      }),
    );

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.submitJobApplication).not.toHaveBeenCalled();
  });

  it("rejects an invalid email address", async () => {
    const user = userEvent.setup();

    renderForm();

    await fillRequiredFields(user);

    const email = screen.getByLabelText(
      /email address/i,
    ) as HTMLInputElement;

    await user.clear(email);
    await user.type(email, "invalid-email");

    expect(email.checkValidity()).toBe(false);

    await user.click(
      screen.getByRole("button", {
        name: "Continue to confirmation",
      }),
    );

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.submitJobApplication).not.toHaveBeenCalled();
  });

  it("requires a saved resume before confirmation", async () => {
    const user = userEvent.setup();

    renderForm();

    const select = await waitForResumes();

    await fillPersonalInformation(user);

    expect(select.required).toBe(true);
    expect(select.checkValidity()).toBe(false);

    await user.click(
      screen.getByRole("button", {
        name: "Continue to confirmation",
      }),
    );

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.submitJobApplication).not.toHaveBeenCalled();
  });

  it("rejects direct form submission without a resume", async () => {
    renderForm();

    const select = await waitForResumes();

    const form = select.closest("form");

    expect(form).not.toBeNull();

    fireEvent.submit(form!);

    expect(
      (await screen.findByRole("alert")).textContent,
    ).toContain("Please select a saved resume.");

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.submitJobApplication).not.toHaveBeenCalled();
  });
});

// ==================================================
// 3. Confirmation and submission
// ==================================================

describe("JobApplicationForm confirmation and submission", () => {
  it("requires explicit acknowledgment before submission", async () => {
    const user = userEvent.setup();

    renderForm();

    const dialog = await openConfirmation(user);

    const confirmButton = within(dialog).getByRole(
      "button",
      { name: "Confirm submission" },
    ) as HTMLButtonElement;

    expect(confirmButton.disabled).toBe(true);

    await user.click(confirmButton);

    expect(mocks.submitJobApplication).not.toHaveBeenCalled();

    await user.click(
      within(dialog).getByRole("checkbox"),
    );

    expect(confirmButton.disabled).toBe(false);
  });

  it("resets acknowledgment when confirmation is reopened", async () => {
    const user = userEvent.setup();

    renderForm();

    const dialog = await openConfirmation(user);

    await user.click(
      within(dialog).getByRole("checkbox"),
    );

    await user.click(
      within(dialog).getByRole("button", {
        name: "Go back",
      }),
    );

    expect(screen.queryByRole("dialog")).toBeNull();

    await user.click(
      screen.getByRole("button", {
        name: "Continue to confirmation",
      }),
    );

    const reopened = await screen.findByRole("dialog");

    const checkbox = within(reopened).getByRole(
      "checkbox",
    ) as HTMLInputElement;

    expect(checkbox.checked).toBe(false);
    expect(mocks.submitJobApplication).not.toHaveBeenCalled();
  });

  it("successfully submits an application without a cover letter", async () => {
    const user = userEvent.setup();

    renderForm();

    await openConfirmation(user);
    await confirmApplication(user);

    expect(
      await screen.findByText(
        "Application submitted successfully!",
      ),
    ).toBeTruthy();

    expect(
      mocks.submitJobApplication,
    ).toHaveBeenCalledExactlyOnceWith({
      jobId: JOB_ID,
      resumeId: RESUME_ID,
    });

    expect(
      mocks.uploadApplicationCoverLetter,
    ).not.toHaveBeenCalled();

    expect(
      screen
        .getByRole("link", { name: "View my applications" })
        .getAttribute("href"),
    ).toBe("/application-status");

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("prevents repeated submissions while confirmation is pending", async () => {
    const user = userEvent.setup();

    const pending = deferred<{
      ok: true;
      applicationId: string;
    }>();

    mocks.submitJobApplication.mockReturnValue(
      pending.promise,
    );

    renderForm();

    await openConfirmation(user);
    await confirmApplication(user);

    const submittingButton = screen.getByRole("button", {
      name: "Submitting...",
    }) as HTMLButtonElement;

    expect(submittingButton.disabled).toBe(true);

    await user.click(submittingButton);

    expect(mocks.submitJobApplication).toHaveBeenCalledOnce();

    await act(async () => {
      pending.resolve({
        ok: true,
        applicationId: APPLICATION_ID,
      });
    });

    expect(
      await screen.findByText(
        "Application submitted successfully!",
      ),
    ).toBeTruthy();
  });

  it.each([
    [
      "already_applied",
      "You have already applied for this job.",
    ],
    [
      "signed_out",
      "Your session expired. Please sign in again.",
    ],
    [
      "job_unavailable",
      "This job is no longer accepting applications.",
    ],
    [
      "resume_unavailable",
      "The selected resume is no longer available.",
    ],
    [
      "invalid_input",
      "Invalid application details.",
    ],
    [
      "database_error",
      "Unable to submit your application. Please try again.",
    ],
  ])(
    "handles application submission failure: %s",
    async (reason, message) => {
      const user = userEvent.setup();

      mocks.submitJobApplication.mockResolvedValue({
        ok: false,
        reason,
      });

      renderForm();

      await openConfirmation(user);
      await confirmApplication(user);

      expect(
        (await screen.findByRole("alert")).textContent,
      ).toContain(message);

      expect(screen.queryByRole("dialog")).toBeNull();

      expect(
        screen.queryByText(
          "Application submitted successfully!",
        ),
      ).toBeNull();

      expect(
        mocks.uploadApplicationCoverLetter,
      ).not.toHaveBeenCalled();
    },
  );

  it("handles an unconfirmed submission result safely", async () => {
    const user = userEvent.setup();

    mocks.submitJobApplication.mockRejectedValue(
      new Error("Network failure"),
    );

    renderForm();

    await openConfirmation(user);
    await confirmApplication(user);

    expect(
      (await screen.findByRole("alert")).textContent,
    ).toContain(
      "The submission result could not be confirmed. Check My Applications before trying again.",
    );

    expect(screen.queryByRole("dialog")).toBeNull();

    expect(
      mocks.uploadApplicationCoverLetter,
    ).not.toHaveBeenCalled();
  });
});

// ==================================================
// 4. Cover letter validation and upload
// ==================================================

describe("JobApplicationForm cover letter", () => {
  it.each([
    [
      "letter.txt",
      "text/plain",
      "Please select a PDF file.",
    ],
    [
      "letter.pdf",
      "text/plain",
      "Please select a PDF file.",
    ],
    [
      "letter.txt",
      "application/pdf",
      "Please select a PDF file.",
    ],
  ])(
    "rejects invalid cover letter %s with MIME type %s",
    async (name, type, message) => {
      const user = userEvent.setup({
        applyAccept: false,
      });

      renderForm();

      await waitForResumes();

      const file = new File(["content"], name, { type });

      await user.upload(
        screen.getByLabelText(/cover letter \(optional\)/i),
        file,
      );

      expect(
        (await screen.findByRole("alert")).textContent,
      ).toContain(message);

      expect(
        mocks.uploadApplicationCoverLetter,
      ).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["empty", 0],
    ["oversized", 5 * 1024 * 1024 + 1],
  ])("rejects an %s PDF", async (_description, size) => {
    const user = userEvent.setup();

    renderForm();

    await waitForResumes();

    const file = new File(
      [new Uint8Array(size)],
      "letter.pdf",
      { type: "application/pdf" },
    );

    await user.upload(
      screen.getByLabelText(/cover letter \(optional\)/i),
      file,
    );

    expect(
      (await screen.findByRole("alert")).textContent,
    ).toContain("The PDF must be smaller than 5 MB.");

    expect(
      mocks.uploadApplicationCoverLetter,
    ).not.toHaveBeenCalled();
  });

  it("accepts a PDF at the maximum permitted size", async () => {
    const user = userEvent.setup();

    renderForm();

    await waitForResumes();

    const file = new File(
      [new Uint8Array(5 * 1024 * 1024)],
      "letter.pdf",
      { type: "application/pdf" },
    );

    await user.upload(
      screen.getByLabelText(/cover letter \(optional\)/i),
      file,
    );

    expect(
      screen.getByText("Selected: letter.pdf"),
    ).toBeTruthy();

    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("blocks confirmation when the cover letter is invalid", async () => {
    const user = userEvent.setup({
      applyAccept: false,
    });

    renderForm();

    await fillRequiredFields(user);

    await user.upload(
      screen.getByLabelText(/cover letter \(optional\)/i),
      new File(["content"], "letter.txt", {
        type: "text/plain",
      }),
    );

    await user.click(
      screen.getByRole("button", {
        name: "Continue to confirmation",
      }),
    );

    expect(
      screen.getByText(
        "Please choose a valid PDF cover letter or remove the file.",
      ),
    ).toBeTruthy();

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.submitJobApplication).not.toHaveBeenCalled();
  });

  it("attaches a valid cover letter after successful submission", async () => {
    const user = userEvent.setup();

    renderForm();

    await waitForResumes();

    const file = new File(
      ["PDF content"],
      "letter.pdf",
      { type: "application/pdf" },
    );

    await user.upload(
      screen.getByLabelText(/cover letter \(optional\)/i),
      file,
    );

    await openConfirmation(user);
    await confirmApplication(user);

    expect(
      await screen.findByText(
        "Cover letter attached successfully.",
      ),
    ).toBeTruthy();

    expect(
      mocks.uploadApplicationCoverLetter,
    ).toHaveBeenCalledOnce();

    const formData = mocks.uploadApplicationCoverLetter
      .mock.calls[0][0] as FormData;

    expect(formData.get("applicationId")).toBe(
      APPLICATION_ID,
    );

    expect((formData.get("file") as File).name).toBe(
      "letter.pdf",
    );
  });

  it("retries a failed cover letter upload without resubmitting the application", async () => {
    const user = userEvent.setup();

    mocks.uploadApplicationCoverLetter
      .mockResolvedValueOnce({
        ok: false,
        reason: "database_error",
      })
      .mockResolvedValueOnce({
        ok: true,
      });

    renderForm();

    await waitForResumes();

    await user.upload(
      screen.getByLabelText(/cover letter \(optional\)/i),
      new File(["PDF content"], "letter.pdf", {
        type: "application/pdf",
      }),
    );

    await openConfirmation(user);
    await confirmApplication(user);

    expect(
      await screen.findByText(
        "Application submitted successfully!",
      ),
    ).toBeTruthy();

    expect(
      (await screen.findByRole("alert")).textContent,
    ).toContain(
      "Cover letter upload failed. Please try again.",
    );

    await user.click(
      screen.getByRole("button", {
        name: "Retry cover letter upload",
      }),
    );

    expect(
      await screen.findByText(
        "Cover letter attached successfully.",
      ),
    ).toBeTruthy();

    expect(mocks.submitJobApplication).toHaveBeenCalledOnce();

    expect(
      mocks.uploadApplicationCoverLetter,
    ).toHaveBeenCalledTimes(2);
  });

  it("treats an already attached cover letter as successful", async () => {
    const user = userEvent.setup();

    mocks.uploadApplicationCoverLetter.mockResolvedValue({
      ok: false,
      reason: "already_attached",
    });

    renderForm();

    await waitForResumes();

    await user.upload(
      screen.getByLabelText(/cover letter \(optional\)/i),
      new File(["PDF content"], "letter.pdf", {
        type: "application/pdf",
      }),
    );

    await openConfirmation(user);
    await confirmApplication(user);

    expect(
      await screen.findByText(
        "Cover letter attached successfully.",
      ),
    ).toBeTruthy();

    expect(
      screen.queryByRole("button", {
        name: "Retry cover letter upload",
      }),
    ).toBeNull();
  });
});

// ==================================================
// 5. Profile import
// ==================================================

describe("JobApplicationForm profile import", () => {
  it("imports saved profile information while preserving the entered phone number", async () => {
    const user = userEvent.setup();

    mocks.getApplicationProfileImport.mockResolvedValue({
      success: true,
      personal: {
        firstName: "Alex",
        lastName: "Smith",
        email: "alex@example.com",
        phone: "0000000000",
      },
      education: [
        {
          school: "Example University",
          degree: "Bachelor's",
          field: "Software Engineering",
          start: "2024-09",
          end: "2028-05",
        },
      ],
      experience: [
        {
          title: "Software Developer",
          employer: "Example Company",
          start: "2025-05",
          end: "2025-08",
          description: "Developed software.",
        },
      ],
      skills: ["TypeScript"],
      languages: ["English"],
    });

    renderForm();

    await waitForResumes();

    await user.type(
      screen.getByLabelText(/phone number/i),
      "5145551234",
    );

    await user.click(
      screen.getByRole("button", {
        name: "Fill from profile",
      }),
    );

    expect(
      await screen.findByText(/profile imported/i),
    ).toBeTruthy();

    expect(
      (screen.getByLabelText(/first name/i) as HTMLInputElement)
        .value,
    ).toBe("Alex");

    expect(
      (screen.getByLabelText(/phone number/i) as HTMLInputElement)
        .value,
    ).toBe("5145551234");

    expect(
      screen.getByDisplayValue("Example University"),
    ).toBeTruthy();

    expect(
      screen.getByDisplayValue("Software Developer"),
    ).toBeTruthy();

    expect(
      screen.getByRole("button", {
        name: "Remove TypeScript",
      }),
    ).toBeTruthy();

    expect(
      screen.getByRole("button", {
        name: "Remove English",
      }),
    ).toBeTruthy();
  });

  it("displays a profile import failure", async () => {
    const user = userEvent.setup();

    mocks.getApplicationProfileImport.mockResolvedValue({
      success: false,
      error: "Profile unavailable.",
    });

    renderForm();

    await waitForResumes();

    await user.click(
      screen.getByRole("button", {
        name: "Fill from profile",
      }),
    );

    expect(
      await screen.findByText("Profile unavailable."),
    ).toBeTruthy();
  });

  it("handles unexpected profile import errors", async () => {
    const user = userEvent.setup();

    mocks.getApplicationProfileImport.mockRejectedValue(
      new Error("Network failure"),
    );

    renderForm();

    await waitForResumes();

    await user.click(
      screen.getByRole("button", {
        name: "Fill from profile",
      }),
    );

    expect(
      await screen.findByText(
        "Unable to import your profile. Please try again.",
      ),
    ).toBeTruthy();
  });
});

// ==================================================
// 6. Dynamic form fields
// ==================================================

describe("JobApplicationForm dynamic fields", () => {
  it("adds and removes education entries", async () => {
    const user = userEvent.setup();

    renderForm();

    await waitForResumes();

    await user.click(
      screen.getByRole("button", {
        name: "Add education",
      }),
    );

    expect(screen.getByText("Education 1")).toBeTruthy();

    await user.click(
      screen.getByRole("button", {
        name: "Remove education 1",
      }),
    );

    expect(screen.queryByText("Education 1")).toBeNull();
  });

  it("shows a custom degree field when Other is selected", async () => {
    const user = userEvent.setup();

    renderForm();

    await waitForResumes();

    await user.click(
      screen.getByRole("button", {
        name: "Add education",
      }),
    );

    await user.selectOptions(
      screen.getByLabelText("Degree / Diploma"),
      "Other",
    );

    expect(
      screen.getByLabelText("Specify degree"),
    ).toBeTruthy();

    await user.selectOptions(
      screen.getByLabelText("Degree / Diploma"),
      "Bachelor's",
    );

    expect(
      screen.queryByLabelText("Specify degree"),
    ).toBeNull();
  });

  it("adds and removes work experience entries", async () => {
    const user = userEvent.setup();

    renderForm();

    await waitForResumes();

    await user.click(
      screen.getByRole("button", {
        name: "Add experience",
      }),
    );

    expect(screen.getByText("Experience 1")).toBeTruthy();

    await user.click(
      screen.getByRole("button", {
        name: "Remove experience 1",
      }),
    );

    expect(screen.queryByText("Experience 1")).toBeNull();
  });

  it.each([
    ["e.g. Python", "Python", "python"],
    ["e.g. French", "French", "french"],
  ])(
    "prevents case-insensitive duplicate tags in %s",
    async (placeholder, value, duplicate) => {
      const user = userEvent.setup();

      renderForm();

      await waitForResumes();

      const input = screen.getByPlaceholderText(placeholder);

      await user.type(input, `${value}{Enter}`);
      await user.type(input, `${duplicate}{Enter}`);

      expect(
        screen.getAllByRole("button", {
          name: new RegExp(`^Remove ${value}$`, "i"),
        }),
      ).toHaveLength(1);

      await user.click(
        screen.getByRole("button", {
          name: `Remove ${value}`,
        }),
      );

      expect(
        screen.queryByRole("button", {
          name: `Remove ${value}`,
        }),
      ).toBeNull();
    },
  );

  it("ignores empty and whitespace-only skill entries", async () => {
    const user = userEvent.setup();

    renderForm();

    await waitForResumes();

    const input = screen.getByPlaceholderText("e.g. Python");

    await user.type(input, "{Enter}");
    await user.type(input, "   {Enter}");

    expect(
      screen.queryByRole("button", {
        name: /^Remove/,
      }),
    ).toBeNull();

    expect(mocks.submitJobApplication).not.toHaveBeenCalled();
  });
});