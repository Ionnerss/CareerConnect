
// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PaginatedJobList from "./PaginatedJobList";
import type { JobSearchResult } from "@/lib/jobs/search";

const { mockPush, mockReplace, mockSearchParams } = vi.hoisted(() => ({
  mockPush: vi.fn(),
  mockReplace: vi.fn(),
  mockSearchParams: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
  }),
  useSearchParams: mockSearchParams,
}));

beforeEach(() => {
  vi.clearAllMocks();

  mockSearchParams.mockReturnValue(
    new URLSearchParams("page=1")
  );

  Element.prototype.scrollTo = vi.fn();
});

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

function job(id: string, title: string): JobSearchResult {
  return {
    id,
    title,
    firm_name: "Example Company",
    location: "Montreal",
    description: "Job description",
    required_skills: "TypeScript",
    salary: 60000,
    status: "open",
    created_at: "2026-11-01T00:00:00Z",
  };
}

describe("PaginatedJobList posting links", () => {
  it("shows the linked job even when it is absent from the current page", () => {
    render(
      <PaginatedJobList
        jobs={[job("job-a", "Job A")]}
        linkedJob={job("job-b", "Job B")}
        query=""
        page={1}
        totalCount={7}
      />
    );

    const details = screen.getAllByRole("region", {
      name: "Job details",
    });

    expect(details).toHaveLength(2);

    for (const detail of details) {
      expect(detail.textContent).toContain("Job B");
      expect(detail.textContent).not.toContain("Job A");
    }

    const applyLinks = screen.getAllByRole("link", {
      name: "Apply for this job",
    });

    expect(applyLinks).toHaveLength(2);

    for (const link of applyLinks) {
      expect(link.getAttribute("href")).toBe("/jobs/job-b/apply");
    }
  });

  it("shows a linked job when the current search has no results", () => {
    render(
      <PaginatedJobList
        jobs={[]}
        linkedJob={job("job-b", "Job B")}
        query="unrelated search"
        page={1}
        totalCount={0}
      />
    );

    expect(
      screen.getByRole("heading", { name: "Job B" })
    ).toBeTruthy();

    expect(
      screen
        .getByRole("link", { name: "Apply for this job" })
        .getAttribute("href")
    ).toBe("/jobs/job-b/apply");
  });
});

describe("PaginatedJobList search behavior", () => {
  it("displays all jobs returned on the current page", () => {
    render(
      <PaginatedJobList
        jobs={[
          job("job-a", "Software Developer"),
          job("job-b", "Software Engineer"),
          job("job-c", "Software Tester"),
        ]}
        linkedJob={null}
        query="software"
        page={1}
        totalCount={3}
      />
    );

    expect(
      screen.getByRole("button", { name: /Software Developer/ })
    ).toBeTruthy();

    expect(
      screen.getByRole("button", { name: /Software Engineer/ })
    ).toBeTruthy();

    expect(
      screen.getByRole("button", { name: /Software Tester/ })
    ).toBeTruthy();
  });

  it("automatically selects the first job", () => {
    render(
      <PaginatedJobList
        jobs={[
          job("job-a", "Job A"),
          job("job-b", "Job B"),
        ]}
        linkedJob={null}
        query=""
        page={1}
        totalCount={2}
      />
    );

    expect(
      screen
        .getByRole("button", { name: /Job A/ })
        .getAttribute("aria-pressed")
    ).toBe("true");

    expect(
      screen
        .getByRole("button", { name: /Job B/ })
        .getAttribute("aria-pressed")
    ).toBe("false");

    const details = screen.getByRole("region", {
      name: "Job details",
    });

    expect(
      within(details).getByRole("heading", { name: "Job A" })
    ).toBeTruthy();
  });

  it("updates job details when another result is selected", async () => {
    const user = userEvent.setup();

    render(
      <PaginatedJobList
        jobs={[
          job("job-a", "Job A"),
          job("job-b", "Job B"),
        ]}
        linkedJob={null}
        query=""
        page={1}
        totalCount={2}
      />
    );

    await user.click(
      screen.getByRole("button", { name: /Job B/ })
    );

    expect(
      screen
        .getByRole("button", { name: /Job B/ })
        .getAttribute("aria-pressed")
    ).toBe("true");

    expect(
      screen
        .getByRole("button", { name: /Job A/ })
        .getAttribute("aria-pressed")
    ).toBe("false");

    const details = screen.getAllByRole("region", {
      name: "Job details",
    });

    expect(details).toHaveLength(2);

    for (const detail of details) {
      expect(
        within(detail).getByRole("heading", { name: "Job B" })
      ).toBeTruthy();

      expect(
        within(detail)
          .getByRole("link", { name: "Apply for this job" })
          .getAttribute("href")
      ).toBe("/jobs/job-b/apply");
    }
  });

  it("preserves search filters when selecting a job", async () => {
    const user = userEvent.setup();

    mockSearchParams.mockReturnValue(
      new URLSearchParams(
        "q=developer&location=Montreal&page=1"
      )
    );

    render(
      <PaginatedJobList
        jobs={[
          job("job-a", "Junior Developer"),
          job("job-b", "Senior Developer"),
        ]}
        linkedJob={null}
        query="developer"
        page={1}
        totalCount={2}
      />
    );

    await user.click(
      screen.getByRole("button", { name: /Senior Developer/ })
    );

    expect(mockReplace).toHaveBeenCalledWith(
      "/jobs?q=developer&location=Montreal&page=1&selectedJob=job-b",
      { scroll: false }
    );
  });

  it("displays an empty state for an unmatched keyword", () => {
    render(
      <PaginatedJobList
        jobs={[]}
        linkedJob={null}
        query="nonexistent"
        page={1}
        totalCount={0}
      />
    );

    expect(
      screen.getByRole("heading", {
        name: "No matching jobs found",
      })
    ).toBeTruthy();

    expect(
      screen.getByText(
        'No jobs match "nonexistent". Try another keyword or adjust your search.'
      )
    ).toBeTruthy();

    expect(
      screen.queryByRole("region", { name: "Job details" })
    ).toBeNull();
  });

  it("displays an empty state when no jobs match the filters", () => {
    render(
      <PaginatedJobList
        jobs={[]}
        linkedJob={null}
        query=""
        page={1}
        totalCount={0}
      />
    );

    expect(
      screen.getByText(
        "No jobs match your current criteria. Check back later or adjust your filters."
      )
    ).toBeTruthy();
  });

  it("displays the correct singular keyword result count", () => {
    render(
      <PaginatedJobList
        jobs={[job("job-a", "Software Developer")]}
        linkedJob={null}
        query="developer"
        page={1}
        totalCount={1}
      />
    );

    expect(
      screen.getByText('1 result for "developer"')
    ).toBeTruthy();
  });

  it("displays the correct plural keyword result count", () => {
    render(
      <PaginatedJobList
        jobs={[
          job("job-a", "Junior Developer"),
          job("job-b", "Senior Developer"),
        ]}
        linkedJob={null}
        query="developer"
        page={1}
        totalCount={2}
      />
    );

    expect(
      screen.getByText('2 results for "developer"')
    ).toBeTruthy();
  });

  it("displays the correct result range on the second page", () => {
    render(
      <PaginatedJobList
        jobs={[
          job("job-g", "Job G"),
          job("job-h", "Job H"),
        ]}
        linkedJob={null}
        query=""
        page={2}
        totalCount={8}
      />
    );

    expect(
      screen.getByText("8 jobs available")
    ).toBeTruthy();

    expect(
      screen.getByText("Showing 7–8 of 8")
    ).toBeTruthy();
  });

  it("returns to page one when the current page has no jobs", async () => {
    const user = userEvent.setup();

    mockSearchParams.mockReturnValue(
      new URLSearchParams(
        "q=developer&location=Montreal&page=3&selectedJob=job-a"
      )
    );

    render(
      <PaginatedJobList
        jobs={[]}
        linkedJob={null}
        query="developer"
        page={3}
        totalCount={7}
      />
    );

    expect(
      screen.getByRole("heading", {
        name: "No jobs on this page",
      })
    ).toBeTruthy();

    await user.click(
      screen.getByRole("button", {
        name: "Return to page 1",
      })
    );

    expect(mockPush).toHaveBeenCalledWith(
      "/jobs?q=developer&location=Montreal",
      { scroll: false }
    );

    expect(
      sessionStorage.getItem("careerconnect-scroll-to-page")
    ).toBe("1");
  });
});
