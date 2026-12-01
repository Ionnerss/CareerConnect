
/**
 * @vitest-environment jsdom
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { JobDetails } from "./JobDetails";
import type { JobSearchResult } from "@/lib/jobs/search";

const sampleJob: JobSearchResult = {
  id: "job-1",
  title: "Software Developer",
  firm_name: "Acme Technologies",
  location: "Montreal",
  description: "Develop and maintain web applications.",
  required_skills: "React, TypeScript, SQL",
  salary: 75000,
  status: "open",
  created_at: "2026-10-12T12:00:00Z",
};

afterEach(() => {
  cleanup();
});

describe("JobDetails", () => {
  it("renders the job details section", () => {
    render(<JobDetails job={sampleJob} onClose={vi.fn()} />);

    expect(
      screen.getByRole("region", { name: "Job details" })
    ).toBeTruthy();
  });

  it("displays the job title and company name", () => {
    render(<JobDetails job={sampleJob} onClose={vi.fn()} />);

    expect(
      screen.getByRole("heading", { name: "Software Developer" })
    ).toBeTruthy();

    expect(
      screen.getAllByText("Acme Technologies")
    ).toHaveLength(2);
  });

  it("displays the job location and status", () => {
    render(<JobDetails job={sampleJob} onClose={vi.fn()} />);

    expect(screen.getAllByText("Montreal")).toHaveLength(2);
    expect(screen.getByText("open")).toBeTruthy();
  });

  it("formats the salary as Canadian currency", () => {
    render(<JobDetails job={sampleJob} onClose={vi.fn()} />);

    expect(screen.getByText("$75,000")).toBeTruthy();
  });

  it("displays the formatted posting date", () => {
    render(<JobDetails job={sampleJob} onClose={vi.fn()} />);

    const expectedDate = new Date(
      sampleJob.created_at
    ).toLocaleDateString("en-CA", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });

    expect(screen.getByText(expectedDate)).toBeTruthy();
  });

  it("displays the job description", () => {
    render(<JobDetails job={sampleJob} onClose={vi.fn()} />);

    expect(
      screen.getByText("Develop and maintain web applications.")
    ).toBeTruthy();
  });

  it("displays each required skill separately", () => {
    render(<JobDetails job={sampleJob} onClose={vi.fn()} />);

    expect(screen.getByText("React")).toBeTruthy();
    expect(screen.getByText("TypeScript")).toBeTruthy();
    expect(screen.getByText("SQL")).toBeTruthy();
  });

  it("trims skills and ignores empty skill entries", () => {
    render(
      <JobDetails
        job={{
          ...sampleJob,
          required_skills: " React, , TypeScript, SQL, ",
        }}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByText("React")).toBeTruthy();
    expect(screen.getByText("TypeScript")).toBeTruthy();
    expect(screen.getByText("SQL")).toBeTruthy();

    expect(
      screen.queryByText("No specific skills listed.")
    ).toBeNull();
  });

  it("displays fallback messages for missing job information", () => {
    render(
      <JobDetails
        job={{
          ...sampleJob,
          title: null,
          firm_name: null,
          location: null,
          description: null,
          required_skills: null,
          salary: null,
          status: null,
          created_at: "",
        }}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByText("Untitled position")).toBeTruthy();

    expect(
      screen.getAllByText("Company not listed")
    ).toHaveLength(2);

    expect(
      screen.getAllByText("Not specified")
    ).toHaveLength(3);

    expect(
      screen.getByText("No job description provided.")
    ).toBeTruthy();

    expect(
      screen.getByText("No specific skills listed.")
    ).toBeTruthy();

    expect(screen.queryByText("open")).toBeNull();
  });

  it("handles a whitespace-only company name", () => {
    render(
      <JobDetails
        job={{ ...sampleJob, firm_name: "   " }}
        onClose={vi.fn()}
      />
    );

    expect(
      screen.getAllByText("Company not listed")
    ).toHaveLength(2);
  });

  it("displays the uppercase company initial", () => {
    render(
      <JobDetails
        job={{ ...sampleJob, firm_name: "  acme  " }}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByText("A")).toBeTruthy();
    expect(screen.getAllByText("acme")).toHaveLength(2);
  });

  it("displays a fallback when all skill entries are empty", () => {
    render(
      <JobDetails
        job={{ ...sampleJob, required_skills: " , , " }}
        onClose={vi.fn()}
      />
    );

    expect(
      screen.getByText("No specific skills listed.")
    ).toBeTruthy();
  });

  it("displays a zero salary instead of a missing value", () => {
    render(
      <JobDetails
        job={{ ...sampleJob, salary: 0 }}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByText("$0")).toBeTruthy();
  });

  it("calls onClose when the close button is clicked", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(<JobDetails job={sampleJob} onClose={onClose} />);

    await user.click(
      screen.getByRole("button", { name: "Close job details" })
    );

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("links to the correct job application page", () => {
    render(<JobDetails job={sampleJob} onClose={vi.fn()} />);

    expect(
      screen
        .getByRole("link", { name: "Apply for this job" })
        .getAttribute("href")
    ).toBe("/jobs/job-1/apply");
  });

  it("encodes special characters in the job application URL", () => {
    render(
      <JobDetails
        job={{ ...sampleJob, id: "job/123?test" }}
        onClose={vi.fn()}
      />
    );

    expect(
      screen
        .getByRole("link", { name: "Apply for this job" })
        .getAttribute("href")
    ).toBe("/jobs/job%2F123%3Ftest/apply");
  });
});
