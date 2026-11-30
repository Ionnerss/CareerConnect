// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  useRouter: vi.fn(),
  channel: vi.fn(),
  on: vi.fn(),
  subscribe: vi.fn(),
  removeChannel: vi.fn(),
  refresh: vi.fn(),
  callback: undefined as (() => void) | undefined,
}));

vi.mock("next/navigation", () => ({
  useRouter: mocks.useRouter,
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      getUser: mocks.getUser,
    },
    channel: mocks.channel,
    removeChannel: mocks.removeChannel,
  }),
}));

import ApplicationStatusRealtime from "./change-status-real-time";

describe("ApplicationStatusRealtime", () => {
 const mockChannel = {
  on: mocks.on,
  subscribe: mocks.subscribe,
};

  beforeEach(() => {
    vi.clearAllMocks();

    mocks.callback = undefined;

    mocks.useRouter.mockReturnValue({
      refresh: mocks.refresh,
    });

    mocks.getUser.mockResolvedValue({
      data: {
        user: {
          id: "user-123",
        },
      },
      error: null,
    });

    mocks.channel.mockReturnValue(mockChannel);

    mocks.on.mockImplementation(
      (_event, _filter, callback) => {
        mocks.callback = callback;
        return mockChannel;
      },
    );

    mocks.subscribe.mockReturnValue(mockChannel);

    mocks.removeChannel.mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("subscribes to application updates for the authenticated user", async () => {
    render(<ApplicationStatusRealtime />);

    await waitFor(() => {
      expect(mocks.channel).toHaveBeenCalledWith(
        "application-status-user-123",
      );
    });

    expect(mocks.on).toHaveBeenCalledWith(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "applications",
        filter: "applicant_id=eq.user-123",
      },
      expect.any(Function),
    );

    expect(mocks.subscribe).toHaveBeenCalled();
  });

  it("refreshes the router when an application update is received", async () => {
    render(<ApplicationStatusRealtime />);

    await waitFor(() => {
      expect(mocks.callback).toBeDefined();
    });

    mocks.callback?.();

    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("does not subscribe when there is no authenticated user", async () => {
    mocks.getUser.mockResolvedValue({
      data: {
        user: null,
      },
      error: null,
    });

    render(<ApplicationStatusRealtime />);

    await waitFor(() => {
      expect(mocks.getUser).toHaveBeenCalled();
    });

    expect(mocks.channel).not.toHaveBeenCalled();
    expect(mocks.on).not.toHaveBeenCalled();
    expect(mocks.subscribe).not.toHaveBeenCalled();
  });

  it("does not subscribe when authentication returns an error", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    mocks.getUser.mockResolvedValue({
      data: {
        user: null,
      },
      error: new Error("Authentication failed"),
    });

    render(<ApplicationStatusRealtime />);

    await waitFor(() => {
      expect(consoleError).toHaveBeenCalledWith(
        "Failed to subscribe to application status updates:",
        expect.any(Error),
      );
    });

    expect(mocks.channel).not.toHaveBeenCalled();
    expect(mocks.subscribe).not.toHaveBeenCalled();
  });

  it("removes the channel when the component unmounts", async () => {
    const { unmount } = render(<ApplicationStatusRealtime />);

    await waitFor(() => {
      expect(mocks.subscribe).toHaveBeenCalled();
    });

    unmount();

    expect(mocks.removeChannel).toHaveBeenCalledWith(
      mockChannel,
    );
  });

  it("does not subscribe if the component unmounts before authentication resolves", async () => {
    let resolveUser!: (value: {
      data: { user: { id: string } | null };
      error: null;
    }) => void;

    mocks.getUser.mockReturnValue(
      new Promise((resolve) => {
        resolveUser = resolve;
      }),
    );

    const { unmount } = render(
      <ApplicationStatusRealtime />,
    );

    unmount();

    resolveUser({
      data: {
        user: {
          id: "user-123",
        },
      },
      error: null,
    });

    await waitFor(() => {
      expect(mocks.getUser).toHaveBeenCalled();
    });

    expect(mocks.channel).not.toHaveBeenCalled();
    expect(mocks.subscribe).not.toHaveBeenCalled();
  });

  it("handles errors when setting up the subscription", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    mocks.channel.mockImplementation(() => {
      throw new Error("Subscription setup failed");
    });

    render(<ApplicationStatusRealtime />);

    await waitFor(() => {
      expect(consoleError).toHaveBeenCalledWith(
        "Failed to subscribe to application status updates:",
        expect.any(Error),
      );
    });
  });
});
