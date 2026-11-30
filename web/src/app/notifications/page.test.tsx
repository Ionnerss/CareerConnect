// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { CareerNotification } from "@/components/notifications/notification-types";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  getNotifications: vi.fn(),
  setReadStatus: vi.fn(),
  dismissNotifications: vi.fn(),
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      getUser: mocks.getUser,
    },
  }),
}));

vi.mock("@/lib/notifications/notification-service", () => ({
  notificationService: {
    getNotifications: mocks.getNotifications,
    setReadStatus: mocks.setReadStatus,
  },
  dismissNotifications: mocks.dismissNotifications,
}));

vi.mock("@/components/dashboard/dashboard-header", () => ({
  NOTIFICATIONS_CHANGED_EVENT: "careerconnect:notifications-changed",
}));

import NotificationsPage from "./page";

function notification(
  overrides: Partial<CareerNotification> = {},
): CareerNotification {
  return {
    id: "n-1",
    category: "applications",
    title: "Application Status Updated",
    message: "Software Dev: Your application is now in progress.",
    organization: "CareerConnect",
    timestamp: "2026-11-13T12:00:00Z",
    read: false,
    href: "/application-status?application=app-1#application-app-1",
    actionLabel: "View application",
    ...overrides,
  };
}

const notifications = [
  notification({ id: "n-1" }),
  notification({
    id: "n-2",
    category: "interviews",
    title: "Interview invitation",
    message: "You are invited to an interview.",
    href: "/interviews#interview-int-1",
    actionLabel: "View interview",
  }),
];

function createApplicationNotifications(count: number): CareerNotification[] {
  return Array.from({ length: count }, (_, index) =>
    notification({
      id: `app-${index + 1}`,
      title: `Application notification ${index + 1}`,
      message: `Application message ${index + 1}`,
      href: `/application-status?application=app-${index + 1}`,
      read: index % 2 === 1,
    }),
  );
}

function getApplicationSection() {
  return screen.getByRole("region", { name: "Application updates" });
}

function getInterviewSection() {
  return screen.getByRole("region", { name: "Interview invitations" });
}

function clickFilter(
  section: HTMLElement,
  filter: "all" | "unread" | "read",
) {
  const heading = within(section)
    .getByRole("heading", { level: 2 })
    .textContent?.trim();

  if (!heading) {
    throw new Error("Notification section heading was not found.");
  }

  const filterGroup = within(section).getByRole("group", {
    name: `${heading} filter`,
  });

  const filterButton = within(filterGroup).getByRole("button", {
    name: new RegExp(`^${filter}\\s*\\(`, "i"),
  });

  fireEvent.click(filterButton);
}

function preventNavigation(event: MouseEvent) {
  event.preventDefault();
}

async function renderLoadedPage(data = notifications) {
  mocks.getNotifications.mockResolvedValue(data);

  render(<NotificationsPage />);

  await screen.findByRole("heading", { name: "Stay in the loop." });

  await waitFor(() => {
    expect(mocks.getNotifications).toHaveBeenCalled();
  });
}

beforeEach(() => {
  vi.clearAllMocks();

  localStorage.clear();

  mocks.getUser.mockResolvedValue({
    data: { user: { id: "user-1" } },
    error: null,
  });

  mocks.getNotifications.mockResolvedValue(notifications);
  mocks.setReadStatus.mockResolvedValue(undefined);
  mocks.dismissNotifications.mockResolvedValue(undefined);

  document.addEventListener("click", preventNavigation);
});

afterEach(() => {
  document.removeEventListener("click", preventNavigation);
  cleanup();
  vi.restoreAllMocks();
});

describe("NotificationsPage", () => {
  describe("loading and authentication", () => {
    it("loads and displays notifications", async () => {
      await renderLoadedPage();

      expect(
        await screen.findByText("Application Status Updated"),
      ).toBeDefined();

      expect(screen.getByText("Interview invitation")).toBeDefined();

      expect(mocks.getNotifications).toHaveBeenCalledWith("user-1");

      expect(screen.queryByRole("status")).toBeNull();
    });

    it("displays a loading indicator while notifications are loading", async () => {
      let resolveNotifications!: (value: CareerNotification[]) => void;

      mocks.getNotifications.mockReturnValue(
        new Promise((resolve) => {
          resolveNotifications = resolve;
        }),
      );

      render(<NotificationsPage />);

      expect(screen.getByRole("status").textContent).toContain(
        "Loading notifications",
      );

      resolveNotifications(notifications);

      expect(
        await screen.findByText("Application Status Updated"),
      ).toBeDefined();

      await waitFor(() => {
        expect(screen.queryByRole("status")).toBeNull();
      });
    });

    it("displays an error when the user is not authenticated", async () => {
      mocks.getUser.mockResolvedValue({
        data: { user: null },
        error: null,
      });

      render(<NotificationsPage />);

      expect(await screen.findByRole("alert")).toBeDefined();

      expect(screen.getByRole("alert").textContent).toContain(
        "Unable to load notifications",
      );

      expect(mocks.getNotifications).not.toHaveBeenCalled();
    });

    it("displays an error when authentication fails", async () => {
      mocks.getUser.mockResolvedValue({
        data: { user: null },
        error: new Error("Authentication failed"),
      });

      render(<NotificationsPage />);

      expect(await screen.findByRole("alert")).toBeDefined();

      expect(mocks.getNotifications).not.toHaveBeenCalled();
    });

    it("displays an error when loading notifications fails", async () => {
      vi.spyOn(console, "error").mockImplementation(() => { });

      mocks.getNotifications.mockRejectedValue(
        new Error("Database unavailable"),
      );

      render(<NotificationsPage />);

      expect(await screen.findByRole("alert")).toBeDefined();

      expect(screen.getByRole("alert").textContent).toContain(
        "Unable to load notifications",
      );
    });

    it("synchronizes previously dismissed notifications from local storage", async () => {
      localStorage.setItem(
        "careerconnect:dismissed-notifications:user-1",
        JSON.stringify(["old-notification-1", "old-notification-2"]),
      );

      await renderLoadedPage();

      expect(mocks.dismissNotifications).toHaveBeenCalledWith([
        "old-notification-1",
        "old-notification-2",
      ]);

      expect(
        localStorage.getItem(
          "careerconnect:dismissed-notifications:user-1",
        ),
      ).toBeNull();
    });

    it("handles invalid dismissed notification data in local storage", async () => {
      localStorage.setItem(
        "careerconnect:dismissed-notifications:user-1",
        "invalid-json",
      );

      await renderLoadedPage();

      expect(mocks.dismissNotifications).not.toHaveBeenCalled();

      expect(mocks.getNotifications).toHaveBeenCalledWith("user-1");
    });
  });

  describe("notification links and opening", () => {

    it("marks a notification as read when its title is clicked", async () => {
      const items = [notification({ id: "n-1" })];

      await renderLoadedPage(items);

      fireEvent.click(
        screen.getByRole("link", {
          name: "Application Status Updated",
        }),
      );

      expect(mocks.setReadStatus).toHaveBeenCalledWith("n-1", true);
    });

    it("links each notification to its application or interview", async () => {
      await renderLoadedPage();

      for (const name of [
        "Application Status Updated",
        "View application",
      ]) {
        expect(
          (await screen.findByRole("link", { name })).getAttribute("href"),
        ).toBe(
          "/application-status?application=app-1#application-app-1",
        );
      }

      for (const name of ["Interview invitation", "View interview"]) {
        expect(
          screen.getByRole("link", { name }).getAttribute("href"),
        ).toBe("/interviews#interview-int-1");
      }
    });

    it("marks an unread notification as read when it is opened", async () => {
      const changed = vi.fn();

      window.addEventListener(
        "careerconnect:notifications-changed",
        changed,
      );

      try {
        await renderLoadedPage();

        fireEvent.click(
          screen.getByRole("link", { name: "View interview" }),
        );

        expect(mocks.setReadStatus).toHaveBeenCalledWith("n-2", true);

        expect(
          await screen.findByRole("button", {
            name: "Mark Interview invitation as unread",
          }),
        ).toBeDefined();

        await waitFor(() => {
          expect(changed).toHaveBeenCalled();
        });
      } finally {
        window.removeEventListener(
          "careerconnect:notifications-changed",
          changed,
        );
      }
    });

    it("does not save again when an already read notification is opened", async () => {
      await renderLoadedPage([
        notification({ id: "n-1", read: true }),
      ]);

      fireEvent.click(
        screen.getByRole("link", { name: "View application" }),
      );

      expect(mocks.setReadStatus).not.toHaveBeenCalled();
    });

    it("keeps working when saving the read status fails", async () => {
      mocks.setReadStatus.mockRejectedValue(new Error("offline"));

      await renderLoadedPage([
        notification({ id: "n-1" }),
      ]);

      fireEvent.click(
        screen.getByRole("link", { name: "View application" }),
      );

      expect(mocks.setReadStatus).toHaveBeenCalledWith("n-1", true);

      expect(screen.queryByRole("alert")).toBeNull();
    });
  });

  describe("individual read and unread actions", () => {
    it("marks an unread notification as read", async () => {
      await renderLoadedPage([
        notification({ id: "n-1", read: false }),
      ]);

      fireEvent.click(
        screen.getByRole("button", {
          name: "Mark Application Status Updated as read",
        }),
      );

      expect(mocks.setReadStatus).toHaveBeenCalledWith("n-1", true);

      expect(
        await screen.findByRole("button", {
          name: "Mark Application Status Updated as unread",
        }),
      ).toBeDefined();
    });

    it("marks a read notification as unread", async () => {
      await renderLoadedPage([
        notification({ id: "n-1", read: true }),
      ]);

      fireEvent.click(
        screen.getByRole("button", {
          name: "Mark Application Status Updated as unread",
        }),
      );

      expect(mocks.setReadStatus).toHaveBeenCalledWith("n-1", false);

      expect(
        await screen.findByRole("button", {
          name: "Mark Application Status Updated as read",
        }),
      ).toBeDefined();
    });

    it("displays an error when updating read status fails", async () => {
      mocks.setReadStatus.mockRejectedValue(new Error("Update failed"));

      await renderLoadedPage([
        notification({ id: "n-1" }),
      ]);

      fireEvent.click(
        screen.getByRole("button", {
          name: "Mark Application Status Updated as read",
        }),
      );

      expect(await screen.findByRole("alert")).toBeDefined();

      expect(screen.getByRole("alert").textContent).toContain(
        "Unable to update notification status",
      );
    });
  });

  describe("bulk read actions", () => {

    it("displays an error when refreshing notifications after bulk updates fails", async () => {
      const items = [
        notification({ id: "n-1", read: false }),
      ];

      mocks.getNotifications
        .mockResolvedValueOnce(items)
        .mockRejectedValueOnce(new Error("Refresh failed"));

      await renderLoadedPage(items);

      fireEvent.click(
        within(getApplicationSection()).getByRole("button", {
          name: "Mark all as read",
        }),
      );

      expect(
        await screen.findByText(
          "Unable to refresh notification status. Please reload the page.",
        ),
      ).toBeDefined();
    });


    it("marks all unread notifications in a category as read", async () => {
      const applicationNotifications = [
        notification({ id: "n-1", read: false }),
        notification({
          id: "n-2",
          title: "Second application",
          read: false,
        }),
      ];

      mocks.getNotifications
        .mockResolvedValueOnce(applicationNotifications)
        .mockResolvedValueOnce(
          applicationNotifications.map((item) => ({
            ...item,
            read: true,
          })),
        );

      await renderLoadedPage(applicationNotifications);

      const section = getApplicationSection();

      fireEvent.click(
        within(section).getByRole("button", {
          name: "Mark all as read",
        }),
      );

      await waitFor(() => {
        expect(mocks.setReadStatus).toHaveBeenCalledTimes(2);
      });

      expect(mocks.setReadStatus).toHaveBeenCalledWith("n-1", true);
      expect(mocks.setReadStatus).toHaveBeenCalledWith("n-2", true);

      await waitFor(() => {
        expect(mocks.getNotifications).toHaveBeenCalledTimes(2);
      });
    });

    it("displays an error when some bulk read updates fail", async () => {
      mocks.setReadStatus
        .mockRejectedValueOnce(new Error("Update failed"))
        .mockResolvedValueOnce(undefined);

      const applicationNotifications = [
        notification({ id: "n-1", read: false }),
        notification({
          id: "n-2",
          title: "Second application",
          read: false,
        }),
      ];

      await renderLoadedPage(applicationNotifications);

      fireEvent.click(
        within(getApplicationSection()).getByRole("button", {
          name: "Mark all as read",
        }),
      );

      expect(await screen.findByRole("alert")).toBeDefined();

      expect(screen.getByRole("alert").textContent).toContain(
        "Some notifications could not be updated",
      );
    });

    it("does not attempt bulk updates when there are no unread notifications", async () => {
      await renderLoadedPage([
        notification({ id: "n-1", read: true }),
      ]);

      const button = within(getApplicationSection()).getByRole("button", {
        name: "Mark all as read",
      });

      expect(button).toHaveProperty("disabled", true);

      expect(mocks.setReadStatus).not.toHaveBeenCalled();
    });
  });

  describe("dismissal", () => {
    it("closes the confirmation dialog when clicking the backdrop", async () => {
      await renderLoadedPage();

      fireEvent.click(
        within(getApplicationSection()).getByRole("button", {
          name: "Clear all",
        }),
      );

      const dialog = screen.getByRole("alertdialog");

      fireEvent.mouseDown(dialog.parentElement!);

      expect(screen.queryByRole("alertdialog")).toBeNull();
    });

    it("keeps the confirmation dialog open when clicking inside it", async () => {
      await renderLoadedPage();

      fireEvent.click(
        within(getApplicationSection()).getByRole("button", {
          name: "Clear all",
        }),
      );

      const dialog = screen.getByRole("alertdialog");

      fireEvent.mouseDown(dialog);

      expect(screen.getByRole("alertdialog")).toBeDefined();
    });

    it("opens the dialog using showModal and closes it on cleanup", async () => {
      const showModal = vi.fn(function (this: HTMLDialogElement) {
        this.setAttribute("open", "");
      });

      const close = vi.fn(function (this: HTMLDialogElement) {
        this.removeAttribute("open");
      });

      const originalShowModal = Object.getOwnPropertyDescriptor(
        HTMLDialogElement.prototype,
        "showModal",
      );

      const originalClose = Object.getOwnPropertyDescriptor(
        HTMLDialogElement.prototype,
        "close",
      );

      Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
        configurable: true,
        value: showModal,
      });

      Object.defineProperty(HTMLDialogElement.prototype, "close", {
        configurable: true,
        value: close,
      });

      try {
        const { unmount } = render(<NotificationsPage />);

        await screen.findByRole("heading", { name: "Stay in the loop." });

        fireEvent.click(
          within(getApplicationSection()).getByRole("button", {
            name: "Clear all",
          }),
        );

        expect(showModal).toHaveBeenCalledTimes(1);

        unmount();

        expect(close).toHaveBeenCalledTimes(1);
      } finally {
        if (originalShowModal) {
          Object.defineProperty(
            HTMLDialogElement.prototype,
            "showModal",
            originalShowModal,
          );
        } else {
          delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>)
            .showModal;
        }

        if (originalClose) {
          Object.defineProperty(
            HTMLDialogElement.prototype,
            "close",
            originalClose,
          );
        } else {
          delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>)
            .close;
        }
      }
    });

    it("opens the dialog using the open attribute when showModal is unavailable", async () => {
      const originalShowModal = Object.getOwnPropertyDescriptor(
        HTMLDialogElement.prototype,
        "showModal",
      );

      Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
        configurable: true,
        value: undefined,
      });

      try {
        await renderLoadedPage();

        fireEvent.click(
          within(getApplicationSection()).getByRole("button", {
            name: "Clear all",
          }),
        );

        expect(
          screen.getByRole("alertdialog").hasAttribute("open"),
        ).toBe(true);
      } finally {
        if (originalShowModal) {
          Object.defineProperty(
            HTMLDialogElement.prototype,
            "showModal",
            originalShowModal,
          );
        } else {
          delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>)
            .showModal;
        }
      }
    });

    it("closes the dialog when the cancel event is triggered", async () => {
      await renderLoadedPage();

      fireEvent.click(
        within(getApplicationSection()).getByRole("button", {
          name: "Clear all",
        }),
      );

      const dialog = screen.getByRole("alertdialog");

      fireEvent(
        dialog,
        new Event("cancel", {
          bubbles: true,
          cancelable: true,
        }),
      );

      expect(screen.queryByRole("alertdialog")).toBeNull();
    });

    it("dismisses an individual notification", async () => {
      const changed = vi.fn();

      window.addEventListener(
        "careerconnect:notifications-changed",
        changed,
      );

      try {
        await renderLoadedPage();

        fireEvent.click(
          screen.getByRole("button", {
            name: "Dismiss Application Status Updated",
          }),
        );

        expect(mocks.dismissNotifications).toHaveBeenCalledWith(["n-1"]);

        await waitFor(() => {
          expect(
            screen.queryByText("Application Status Updated"),
          ).toBeNull();
        });

        await waitFor(() => {
          expect(changed).toHaveBeenCalled();
        });
      } finally {
        window.removeEventListener(
          "careerconnect:notifications-changed",
          changed,
        );
      }
    });

    it("displays an error when dismissing a notification fails", async () => {
      vi.spyOn(console, "error").mockImplementation(() => { });

      mocks.dismissNotifications.mockRejectedValue(
        new Error("Dismissal failed"),
      );

      await renderLoadedPage();

      fireEvent.click(
        screen.getByRole("button", {
          name: "Dismiss Application Status Updated",
        }),
      );

      expect(await screen.findByRole("alert")).toBeDefined();

      expect(screen.getByRole("alert").textContent).toContain(
        "Unable to dismiss notifications",
      );
    });

    it("opens the clear confirmation dialog", async () => {
      await renderLoadedPage();

      fireEvent.click(
        within(getApplicationSection()).getByRole("button", {
          name: "Clear all",
        }),
      );

      expect(screen.getByRole("alertdialog")).toBeDefined();

      expect(
        screen.getByRole("heading", {
          name: "Clear application updates?",
        }),
      ).toBeDefined();
    });

    it("cancels clearing notifications", async () => {
      await renderLoadedPage();

      fireEvent.click(
        within(getApplicationSection()).getByRole("button", {
          name: "Clear all",
        }),
      );

      fireEvent.click(
        screen.getByRole("button", { name: "Cancel" }),
      );

      expect(screen.queryByRole("alertdialog")).toBeNull();

      expect(mocks.dismissNotifications).not.toHaveBeenCalled();
    });

    it("closes the confirmation dialog using its close button", async () => {
      await renderLoadedPage();

      fireEvent.click(
        within(getApplicationSection()).getByRole("button", {
          name: "Clear all",
        }),
      );

      fireEvent.click(
        screen.getByRole("button", { name: "Close confirmation" }),
      );

      expect(screen.queryByRole("alertdialog")).toBeNull();
    });

    it("clears all notifications in the selected category", async () => {
      const applicationNotifications = [
        notification({ id: "n-1" }),
        notification({
          id: "n-2",
          title: "Second application",
        }),
        notification({
          id: "n-3",
          category: "interviews",
          title: "Interview invitation",
        }),
      ];

      await renderLoadedPage(applicationNotifications);

      fireEvent.click(
        within(getApplicationSection()).getByRole("button", {
          name: "Clear all",
        }),
      );

      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", {
          name: "Clear all",
        }),
      );

      expect(mocks.dismissNotifications).toHaveBeenCalledWith([
        "n-1",
        "n-2",
      ]);

      await waitFor(() => {
        expect(
          screen.queryByText("Application Status Updated"),
        ).toBeNull();

        expect(
          screen.queryByText("Second application"),
        ).toBeNull();
      });

      expect(screen.getByText("Interview invitation")).toBeDefined();

      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
  });

  describe("filters and empty states", () => {
    it("filters notifications by unread status", async () => {
      await renderLoadedPage([
        notification({ id: "n-1", read: false }),
        notification({
          id: "n-2",
          title: "Already read application",
          read: true,
        }),
      ]);

      const section = getApplicationSection();

      clickFilter(section, "unread");

      expect(
        within(section).getByText("Application Status Updated"),
      ).toBeDefined();

      expect(
        within(section).queryByText("Already read application"),
      ).toBeNull();
    });

    it("filters notifications by read status", async () => {
      await renderLoadedPage([
        notification({ id: "n-1", read: false }),
        notification({
          id: "n-2",
          title: "Already read application",
          read: true,
        }),
      ]);

      const section = getApplicationSection();

      clickFilter(section, "read");

      expect(
        within(section).getByText("Already read application"),
      ).toBeDefined();

      expect(
        within(section).queryByText("Application Status Updated"),
      ).toBeNull();
    });

    it("displays the empty state when a category has no notifications", async () => {
      await renderLoadedPage([
        notification({ id: "n-1" }),
      ]);

      const section = getInterviewSection();

      expect(
        within(section).getByText("All caught up"),
      ).toBeDefined();

      expect(
        within(section).getByText(
          "New notifications will appear here.",
        ),
      ).toBeDefined();
    });

    it("displays the unread-specific empty state", async () => {
      await renderLoadedPage([
        notification({ id: "n-1", read: true }),
      ]);

      const section = getApplicationSection();

      clickFilter(section, "unread");

      expect(
        within(section).getByText(
          "No unread notifications in this category.",
        ),
      ).toBeDefined();
    });

    it("displays the read-specific empty state", async () => {
      await renderLoadedPage([
        notification({ id: "n-1", read: false }),
      ]);

      const section = getApplicationSection();

      clickFilter(section, "read");

      expect(
        within(section).getByText(
          "You haven't read any notifications here yet.",
        ),
      ).toBeDefined();
    });
  });

  describe("pagination", () => {
    it("displays pagination when there are more than three notifications", async () => {
      await renderLoadedPage(createApplicationNotifications(5));

      const section = getApplicationSection();

      expect(
        within(section).getByRole("navigation", {
          name: "Application updates pagination",
        }),
      ).toBeDefined();

      expect(within(section).getByText("Page 1 of 2")).toBeDefined();
    });

    it("moves to the next page", async () => {
      await renderLoadedPage(createApplicationNotifications(5));

      const section = getApplicationSection();

      fireEvent.click(
        within(section).getByRole("button", {
          name: "Next Application updates page",
        }),
      );

      expect(within(section).getByText("Page 2 of 2")).toBeDefined();

      expect(
        within(section).getByText("Application notification 4"),
      ).toBeDefined();

      expect(
        within(section).queryByText("Application notification 1"),
      ).toBeNull();
    });

    it("moves back to the previous page", async () => {
      await renderLoadedPage(createApplicationNotifications(5));

      const section = getApplicationSection();

      fireEvent.click(
        within(section).getByRole("button", {
          name: "Next Application updates page",
        }),
      );

      fireEvent.click(
        within(section).getByRole("button", {
          name: "Previous Application updates page",
        }),
      );

      expect(within(section).getByText("Page 1 of 2")).toBeDefined();

      expect(
        within(section).getByText("Application notification 1"),
      ).toBeDefined();
    });

    it("disables pagination buttons at the appropriate boundaries", async () => {
      await renderLoadedPage(createApplicationNotifications(5));

      const section = getApplicationSection();

      expect(
        within(section).getByRole("button", {
          name: "Previous Application updates page",
        }),
      ).toHaveProperty("disabled", true);

      fireEvent.click(
        within(section).getByRole("button", {
          name: "Next Application updates page",
        }),
      );

      expect(
        within(section).getByRole("button", {
          name: "Next Application updates page",
        }),
      ).toHaveProperty("disabled", true);
    });

    it("resets pagination when changing filters", async () => {
      await renderLoadedPage(createApplicationNotifications(5));

      const section = getApplicationSection();

      fireEvent.click(
        within(section).getByRole("button", {
          name: "Next Application updates page",
        }),
      );

      expect(within(section).getByText("Page 2 of 2")).toBeDefined();


      clickFilter(section, "unread");

      expect(
        within(section).getByText("Application notification 1"),
      ).toBeDefined();

      expect(
        within(section).getByText("Application notification 3"),
      ).toBeDefined();

      expect(
        within(section).getByText("Application notification 5"),
      ).toBeDefined();

      expect(
        within(section).queryByText("Application notification 4"),
      ).toBeNull();
    });
  });

  describe("notification rendering", () => {
    it("displays application status when provided", async () => {
      await renderLoadedPage([
        notification({
          status: "In Progress",
        }),
      ]);

      expect(screen.getByText("In Progress")).toBeDefined();
    });

    it("displays interview deadline information", async () => {
      await renderLoadedPage([
        notification({
          category: "interviews",
          title: "Upcoming interview",
          deadline: "2026-12-01T15:30:00Z",
          href: "/interviews",
          actionLabel: "View interview",
        }),
      ]);

      expect(screen.getByText("Upcoming interview")).toBeDefined();

      expect(screen.getByText(/Interview ·/)).toBeDefined();
    });

    it("displays deadline reminder information", async () => {
      await renderLoadedPage([
        notification({
          id: "deadline-1",
          category: "deadlines",
          title: "Application deadline approaching",
          deadline: "2026-12-01T15:30:00Z",
          href: "/jobs",
          actionLabel: "View job",
        }),
      ]);

      expect(
        screen.getByText("Application deadline approaching"),
      ).toBeDefined();

      expect(screen.getByText(/Due ·/)).toBeDefined();
    });

    it("displays the notification category counts", async () => {
      await renderLoadedPage([
        notification({ id: "n-1", read: false }),
        notification({
          id: "n-2",
          category: "interviews",
          title: "Interview invitation",
          read: false,
        }),
        notification({
          id: "n-3",
          category: "deadlines",
          title: "Deadline reminder",
          read: true,
        }),
      ]);

      expect(screen.getAllByText("2").length).toBeGreaterThan(0);
      expect(screen.getAllByText("1").length).toBeGreaterThan(0);
    });
  });
});
