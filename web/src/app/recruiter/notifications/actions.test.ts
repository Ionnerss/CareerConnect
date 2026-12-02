import { beforeEach, describe, expect, it, vi } from "vitest";

import { markAllNotificationsReadAction, setNotificationReadAction } from "./actions";

const mocks = vi.hoisted(() => ({
  setNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/recruiter/notifications", () => ({
  setNotificationRead: mocks.setNotificationRead,
  markAllNotificationsRead: mocks.markAllNotificationsRead,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

const NOTIFICATION_ID = "44444444-4444-4444-8444-444444444444";
const failure = { success: false, error: "Unable to update this notification." };

beforeEach(() => {
  vi.resetAllMocks();
});

describe("setNotificationReadAction", () => {
  it.each([true, false])(
    "passes read=%s to setNotificationRead and refreshes on success",
    async (read) => {
      mocks.setNotificationRead.mockResolvedValue({ success: true });

      const result = await setNotificationReadAction(NOTIFICATION_ID, read);

      expect(mocks.setNotificationRead).toHaveBeenCalledWith(NOTIFICATION_ID, read);
      expect(result).toEqual({ success: true });
      expect(mocks.revalidatePath).toHaveBeenCalledWith("/recruiter/notifications");
    },
  );

  it("returns the error and refreshes nothing when the update fails", async () => {
    mocks.setNotificationRead.mockResolvedValue(failure);

    const result = await setNotificationReadAction(NOTIFICATION_ID, true);

    expect(result).toEqual(failure);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("markAllNotificationsReadAction", () => {
  it("marks all notifications as read and refreshes on success", async () => {
    mocks.markAllNotificationsRead.mockResolvedValue({ success: true });

    const result = await markAllNotificationsReadAction();

    expect(mocks.markAllNotificationsRead).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ success: true });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/recruiter/notifications");
  });

  it("returns the error and refreshes nothing when it fails", async () => {
    mocks.markAllNotificationsRead.mockResolvedValue(failure);

    const result = await markAllNotificationsReadAction();

    expect(result).toEqual(failure);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
