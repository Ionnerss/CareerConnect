
 // @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import ApplicationStatusClient from "./ApplicationStatusClient";
import type { ApplicationCardData } from "@/lib/application_status/application_status_logic";

vi.mock("@/lib/application_status/change-status-real-time", () => ({
  default: () => null,
}));

const applications: ApplicationCardData[] = [
  {
    id: "app-1",
    status: "In Progress",
    created_at: "2026-11-01T15:00:00Z",
    job: {
      title: "Software Developer",
      firm_name: "Acme",
      location: "Montreal",
      recruiter_name: "Recruiter A",
    },
  },
  {
    id: "app-2",
    status: "Interview",
    created_at: "2026-11-02T15:00:00Z",
    job: {
      title: "Frontend Developer",
      firm_name: "TechCorp",
      location: "Montreal",
      recruiter_name: "Recruiter B",
    },
  },
  {
    id: "app-3",
    status: "Accepted",
    created_at: "2026-11-03T15:00:00Z",
    job: {
      title: "Backend Engineer",
      firm_name: "Acme",
      location: "Toronto",
      recruiter_name: "Recruiter C",
    },
  },
  {
    id: "app-4",
    status: "Rejected",
    created_at: "2026-11-04T15:00:00Z",
    job: {
      title: "Data Analyst",
      firm_name: "DataCorp",
      location: "Montreal",
      recruiter_name: "Recruiter D",
    },
  },
  {
    id: "app-5",
    status: "In Progress",
    created_at: "2026-11-05T15:00:00Z",
    job: {
      title: "QA Engineer",
      firm_name: "QualityCorp",
      location: "Montreal",
      recruiter_name: "Recruiter E",
    },
  },
];

function selectStatus(status: string) {
  fireEvent.click(screen.getByRole("button", { name: status }));
}

function searchApplications(query: string) {
  fireEvent.change(
    screen.getByRole("textbox", { name: "Search applications" }),
    { target: { value: query } }
  );
}

function expectVisibleApplications(titles: string[]) {
  for (const application of applications) {
    const title = application.job!.title;

    if (titles.includes(title)) {
      expect(screen.getByText(title)).toBeDefined();
    } else {
      expect(screen.queryByText(title)).toBeNull();
    }
  }
}

function getStatusCount(label: string) {
  return screen
    .getAllByText(label)
    .find((element) => element.tagName === "DT")
    ?.nextElementSibling?.textContent;
}

afterEach(() => {
  cleanup();
});

describe("ApplicationStatusClient navigation", () => {
  it("provides access to analytics without a redundant interviews shortcut", () => {
    render(<ApplicationStatusClient applications={[]} />);

    expect(
      screen.queryByRole("link", { name: "Interviews" })
    ).toBeNull();

    expect(
      screen.getByRole("link", { name: "View analytics" }).getAttribute("href")
    ).toBe("/application-status/analytics");
  });
});

describe("ApplicationStatusClient status filtering", () => {
  it("displays all applications by default", () => {
    render(<ApplicationStatusClient applications={applications} />);

    expectVisibleApplications([
      "Software Developer",
      "Frontend Developer",
      "Backend Engineer",
      "Data Analyst",
      "QA Engineer",
    ]);

    expect(
      screen.getByRole("button", { name: "All" }).getAttribute("aria-pressed")
    ).toBe("true");
  });

  it.each([
    ["In Progress", ["Software Developer", "QA Engineer"]],
    ["Interviews", ["Frontend Developer"]],
    ["Offers", ["Backend Engineer"]],
    ["Rejected", ["Data Analyst"]],
  ] as const)("filters applications by %s", (status, titles) => {
    render(<ApplicationStatusClient applications={applications} />);

    selectStatus(status);

    expectVisibleApplications([...titles]);

    expect(
      screen.getByRole("button", { name: status }).getAttribute("aria-pressed")
    ).toBe("true");
  });

  it("restores all applications when the All filter is selected", () => {
    render(<ApplicationStatusClient applications={applications} />);

    selectStatus("Rejected");
    selectStatus("All");

    expectVisibleApplications([
      "Software Developer",
      "Frontend Developer",
      "Backend Engineer",
      "Data Analyst",
      "QA Engineer",
    ]);
  });
});

describe("ApplicationStatusClient search filtering", () => {
  it("searches applications by job title", () => {
    render(<ApplicationStatusClient applications={applications} />);

    searchApplications("Developer");

    expectVisibleApplications([
      "Software Developer",
      "Frontend Developer",
    ]);
  });

  it("searches applications by company name", () => {
    render(<ApplicationStatusClient applications={applications} />);

    searchApplications("Acme");

    expectVisibleApplications([
      "Software Developer",
      "Backend Engineer",
    ]);
  });

  it("performs case-insensitive searches", () => {
    render(<ApplicationStatusClient applications={applications} />);

    searchApplications("sOfTwArE");

    expectVisibleApplications(["Software Developer"]);
  });

  it("ignores leading and trailing search whitespace", () => {
    render(<ApplicationStatusClient applications={applications} />);

    searchApplications("   Acme   ");

    expectVisibleApplications([
      "Software Developer",
      "Backend Engineer",
    ]);
  });

  it("restores all applications when the search is cleared", () => {
    render(<ApplicationStatusClient applications={applications} />);

    searchApplications("Software");
    searchApplications("");

    expectVisibleApplications([
      "Software Developer",
      "Frontend Developer",
      "Backend Engineer",
      "Data Analyst",
      "QA Engineer",
    ]);
  });

  it("displays an empty state when no applications match", () => {
    render(<ApplicationStatusClient applications={applications} />);

    searchApplications("Nonexistent job");

    expectVisibleApplications([]);

    expect(
      screen.getByText("No applications match your filters.")
    ).toBeDefined();
  });

  it("combines status and search filters", () => {
    render(<ApplicationStatusClient applications={applications} />);

    selectStatus("In Progress");
    searchApplications("Acme");

    expectVisibleApplications(["Software Developer"]);
  });

  it("displays an empty state when combined filters have no matches", () => {
    render(<ApplicationStatusClient applications={applications} />);

    selectStatus("Rejected");
    searchApplications("Acme");

    expectVisibleApplications([]);

    expect(
      screen.getByText("No applications match your filters.")
    ).toBeDefined();
  });
});

describe("ApplicationStatusClient status counts", () => {
  it("calculates the correct application status counts", () => {
    render(<ApplicationStatusClient applications={applications} />);

    expect(getStatusCount("Total Applications")).toBe("5");
    expect(getStatusCount("In Progress")).toBe("2");
    expect(getStatusCount("Interviews")).toBe("1");
    expect(getStatusCount("Offers")).toBe("1");
    expect(getStatusCount("Rejected")).toBe("1");
  });

  it("preserves overall status counts when filters are applied", () => {
    render(<ApplicationStatusClient applications={applications} />);

    selectStatus("In Progress");
    searchApplications("Acme");

    expectVisibleApplications(["Software Developer"]);

    expect(getStatusCount("Total Applications")).toBe("5");
    expect(getStatusCount("In Progress")).toBe("2");
    expect(getStatusCount("Interviews")).toBe("1");
    expect(getStatusCount("Offers")).toBe("1");
    expect(getStatusCount("Rejected")).toBe("1");
  });

  it("displays zero counts when there are no applications", () => {
    render(<ApplicationStatusClient applications={[]} />);

    expect(getStatusCount("Total Applications")).toBe("0");
    expect(getStatusCount("In Progress")).toBe("0");
    expect(getStatusCount("Interviews")).toBe("0");
    expect(getStatusCount("Offers")).toBe("0");
    expect(getStatusCount("Rejected")).toBe("0");

    expect(
      screen.getByText("No applications match your filters.")
    ).toBeDefined();
  });

  it("handles applications with an unknown status", () => {
    render(
      <ApplicationStatusClient
        applications={[
          ...applications,
          {
            ...applications[0],
            id: "app-6",
            status: null,
            job: {
              title: "Pending Application",
              firm_name: "UnknownCorp",
              location: "Montreal",
              recruiter_name: "Recruiter F",
            },
          },
        ]}
      />
    );

    expect(getStatusCount("Total Applications")).toBe("6");
    expect(getStatusCount("In Progress")).toBe("2");
    expect(getStatusCount("Interviews")).toBe("1");
    expect(getStatusCount("Offers")).toBe("1");
    expect(getStatusCount("Rejected")).toBe("1");
  });
});
