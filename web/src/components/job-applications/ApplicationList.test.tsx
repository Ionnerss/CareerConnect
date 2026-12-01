
// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import ApplicationList, { getPageForApplication } from "./ApplicationList";
import type { ApplicationCardData } from "@/lib/application_status/application_status_logic";
import { applicationAnchorId } from "@/lib/notifications/notification-links";

const applications: ApplicationCardData[] = Array.from(
  { length: 14 },
  (_, index) => ({
    id: `app-${index + 1}`,
    status: "In Progress",
    created_at: "2026-11-01T15:00:00Z",
    job: {
      title: `Job ${index + 1}`,
      firm_name: "Acme",
      location: "Montreal",
      recruiter_name: "Matthew L",
    },
  })
);

function expectVisibleJobs(jobNumbers: number[]) {
  for (let index = 1; index <= applications.length; index++) {
    if (jobNumbers.includes(index)) {
      expect(screen.getByText(`Job ${index}`)).toBeDefined();
    } else {
      expect(screen.queryByText(`Job ${index}`)).toBeNull();
    }
  }
}

function getApplicationCard(id: string) {
  const card = document.getElementById(applicationAnchorId(id));

  if (!card) {
    throw new Error(`Application card ${id} was not found`);
  }

  return card;
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

describe("getPageForApplication", () => {
  it("finds the page (6 per page) that holds the application", () => {
    expect(getPageForApplication(applications, "app-1")).toBe(1);
    expect(getPageForApplication(applications, "app-6")).toBe(1);
    expect(getPageForApplication(applications, "app-7")).toBe(2);
    expect(getPageForApplication(applications, "app-14")).toBe(3);
  });

  it("starts on the first page when there is no id or it isn't in the list", () => {
    expect(getPageForApplication(applications, undefined)).toBe(1);
    expect(getPageForApplication(applications, "missing")).toBe(1);
  });

  it("returns the first page for an empty application list", () => {
    expect(getPageForApplication([], "app-1")).toBe(1);
  });
});

describe("ApplicationList rendering", () => {
  it("opens on the first page by default", () => {
    render(<ApplicationList applications={applications} />);

    expect(screen.getByText("Job 1")).toBeDefined();
    expect(screen.queryByText("Job 9")).toBeNull();
  });

  it("displays an empty state when there are no applications", () => {
    render(<ApplicationList applications={[]} />);

    expect(
      screen.getByText("No applications match your filters.")
    ).toBeDefined();

    expect(
      screen.queryByRole("navigation", { name: "Pagination" })
    ).toBeNull();
  });

  it("displays a maximum of six applications per page", () => {
    render(<ApplicationList applications={applications} />);

    expectVisibleJobs([1, 2, 3, 4, 5, 6]);
  });

  it("hides pagination when all applications fit on one page", () => {
    render(
      <ApplicationList applications={applications.slice(0, 6)} />
    );

    expectVisibleJobs([1, 2, 3, 4, 5, 6]);

    expect(
      screen.queryByRole("navigation", { name: "Pagination" })
    ).toBeNull();
  });

  it("renders a single application without pagination", () => {
    render(
      <ApplicationList applications={applications.slice(0, 1)} />
    );

    expectVisibleJobs([1]);

    expect(
      screen.queryByRole("navigation", { name: "Pagination" })
    ).toBeNull();
  });
});

describe("ApplicationList pagination", () => {
  it("navigates to the next page", () => {
    render(<ApplicationList applications={applications} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Next page" })
    );

    expectVisibleJobs([7, 8, 9, 10, 11, 12]);

    expect(
      screen.getByRole("button", { name: "Page 2" })
        .getAttribute("aria-current")
    ).toBe("page");
  });

  it("navigates back to the previous page", () => {
    render(<ApplicationList applications={applications} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Next page" })
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Previous page" })
    );

    expectVisibleJobs([1, 2, 3, 4, 5, 6]);
  });

  it("supports direct navigation using page numbers", () => {
    render(<ApplicationList applications={applications} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Page 2" })
    );

    expectVisibleJobs([7, 8, 9, 10, 11, 12]);

    fireEvent.click(
      screen.getByRole("button", { name: "Page 1" })
    );

    expectVisibleJobs([1, 2, 3, 4, 5, 6]);
  });

  it("displays the remaining applications on the last page", () => {
    render(<ApplicationList applications={applications} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Page 3" })
    );

    expectVisibleJobs([13, 14]);
  });

  it("disables previous navigation on the first page", () => {
    render(<ApplicationList applications={applications} />);

    const previousButton = screen.getByRole(
      "button",
      { name: "Previous page" }
    ) as HTMLButtonElement;

    expect(previousButton.disabled).toBe(true);
  });

  it("disables next navigation on the last page", () => {
    render(<ApplicationList applications={applications} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Page 3" })
    );

    const nextButton = screen.getByRole(
      "button",
      { name: "Next page" }
    ) as HTMLButtonElement;

    expect(nextButton.disabled).toBe(true);
  });

  it("adjusts the current page when the application list shrinks", () => {
    const { rerender } = render(
      <ApplicationList applications={applications} />
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Page 3" })
    );

    expectVisibleJobs([13, 14]);

    rerender(
      <ApplicationList applications={applications.slice(0, 8)} />
    );

    expectVisibleJobs([7, 8]);

    expect(
      screen.getByRole("button", { name: "Page 2" })
        .getAttribute("aria-current")
    ).toBe("page");
  });

  it("displays an empty state when filtering removes all applications", () => {
    const { rerender } = render(
      <ApplicationList applications={applications} />
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Page 3" })
    );

    rerender(<ApplicationList applications={[]} />);

    expectVisibleJobs([]);

    expect(
      screen.getByText("No applications match your filters.")
    ).toBeDefined();

    expect(
      screen.queryByRole("navigation", { name: "Pagination" })
    ).toBeNull();
  });
});

describe("ApplicationList notification highlighting", () => {
  it("opens on the page with the highlighted application", () => {
    render(
      <ApplicationList
        applications={applications}
        highlightId="app-9"
      />
    );

    expect(screen.getByText("Job 9")).toBeDefined();
    expect(screen.queryByText("Job 1")).toBeNull();
  });

  it("opens on the first page when the highlighted application does not exist", () => {
    render(
      <ApplicationList
        applications={applications}
        highlightId="missing"
      />
    );

    expectVisibleJobs([1, 2, 3, 4, 5, 6]);
  });

  it("highlights only the application selected by the notification", () => {
    render(
      <ApplicationList
        applications={applications}
        highlightId="app-9"
      />
    );

    expect(
      getApplicationCard("app-9").classList.contains("ring-2")
    ).toBe(true);

    expect(
      getApplicationCard("app-8").classList.contains("ring-2")
    ).toBe(false);
  });

  it("navigates to a different application when the notification changes", () => {
    const { rerender } = render(
      <ApplicationList
        applications={applications}
        highlightId="app-2"
      />
    );

    expectVisibleJobs([1, 2, 3, 4, 5, 6]);

    rerender(
      <ApplicationList
        applications={applications}
        highlightId="app-13"
      />
    );

    expectVisibleJobs([13, 14]);

    expect(
      getApplicationCard("app-13").classList.contains("ring-2")
    ).toBe(true);
  });

  it("removes the application highlight after four seconds", () => {
    vi.useFakeTimers();

    const cardAnchor = applicationAnchorId("app-9");

    window.history.replaceState(
      null,
      "",
      `/application-status?application=app-9#${cardAnchor}`
    );

    const { unmount } = render(
      <ApplicationList
        applications={applications}
        highlightId="app-9"
      />
    );

    const card = getApplicationCard("app-9");

    // jsdom does not implement browser scrolling.
    const scrollIntoView = vi.fn();

    Object.defineProperty(card, "scrollIntoView", {
      configurable: true,
      value: scrollIntoView,
    });

    expect(card.classList.contains("ring-2")).toBe(true);

    act(() => {
      vi.advanceTimersByTime(3999);
    });

    expect(card.classList.contains("ring-2")).toBe(true);

    act(() => {
      vi.advanceTimersByTime(1);
    });

    expect(card.classList.contains("ring-2")).toBe(false);

    expect(
      new URL(window.location.href).searchParams.get("application")
    ).toBeNull();

    expect(window.location.hash).toBe("");

    unmount();
  });
});
