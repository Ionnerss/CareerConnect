
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createClient } from "@/lib/supabase/client";
import {
    mapNotification,
    notificationService,
    dismissNotifications,
    subscribeToNotifications,
} from "./notification-service";

vi.mock("@/lib/supabase/client", () => ({
    createClient: vi.fn(),
}));

const mockCreateClient = vi.mocked(createClient);

type NotificationRow = Parameters<typeof mapNotification>[0];

type QueryResult = {
    data: unknown;
    error: unknown;
};

type MockFunction = ReturnType<typeof vi.fn>;

type QueryMock = {
    from: MockFunction;
    select: MockFunction;
    update: MockFunction;
    eq: MockFunction;
    is: MockFunction;
    in: MockFunction;
    order: MockFunction;
    then: (
        resolve: (value: QueryResult) => unknown,
        reject?: (reason: unknown) => unknown
    ) => Promise<unknown>;
};

type RealtimeConfig = {
    event?: string;
    schema?: string;
    table?: string;
    filter?: string;
};

const mockUser = { id: "user-123" };

function createNotificationRow(
    overrides: Record<string, unknown> = {}
) {
    return {
        id: "notification-1",
        recipient_id: "user-123",
        type: "application_update",
        title: "Application Updated",
        message: "Your application status has changed.",
        application_id: "12345678-1234-1234-1234-123456789abc",
        interview_id: null,
        job_id: "job-123",
        is_read: false,
        created_at: "2026-11-28T10:00:00.000Z",
        deadline_at: null,
        dismissed_at: null,
        ...overrides,
    };
}

function asNotificationRow(
    row: ReturnType<typeof createNotificationRow>
): NotificationRow {
    return row as NotificationRow;
}

function createSupabaseMock() {
    const result: QueryResult = {
        data: null,
        error: null,
    };

    const query = {} as QueryMock;

    query.from = vi.fn().mockReturnValue(query);
    query.select = vi.fn().mockReturnValue(query);
    query.update = vi.fn().mockReturnValue(query);
    query.eq = vi.fn().mockReturnValue(query);
    query.is = vi.fn().mockReturnValue(query);
    query.in = vi.fn().mockReturnValue(query);
    query.order = vi.fn().mockReturnValue(query);

    query.then = (
        resolve: (value: QueryResult) => unknown,
        reject?: (reason: unknown) => unknown
    ) => Promise.resolve(result).then(resolve, reject);

    const auth = {
        getUser: vi.fn().mockResolvedValue({
            data: { user: mockUser },
            error: null,
        }),
    };

    const channelCallbacks: Array<{
        event: string;
        config: RealtimeConfig;
        callback: (payload: unknown) => void;
    }> = [];

    const channel: {
        on: MockFunction;
        subscribe: MockFunction;
    } = {
        on: vi.fn(
            (
                event: string,
                config: RealtimeConfig,
                callback: (payload: unknown) => void
            ) => {
                channelCallbacks.push({ event, config, callback });
                return channel;
            }
        ),
        subscribe: vi.fn().mockReturnThis(),
    };

    const supabase = {
        auth,
        from: query.from,
        channel: vi.fn().mockReturnValue(channel),
        removeChannel: vi.fn().mockResolvedValue(undefined),
    };

    return {
        supabase,
        auth,
        query,
        result,
        channel,
        channelCallbacks,
    };
}

describe("notification-service", () => {
    let mocks: ReturnType<typeof createSupabaseMock>;

    beforeEach(() => {
        vi.clearAllMocks();
        mocks = createSupabaseMock();

        mockCreateClient.mockReturnValue(
            mocks.supabase as unknown as ReturnType<typeof createClient>
        );
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    // --------------------------------------------------
    // mapNotification
    // --------------------------------------------------

    describe("mapNotification", () => {
        it("maps an application notification correctly", () => {
            const row = createNotificationRow();

            const result = mapNotification(asNotificationRow(row));

            expect(result).toEqual({
                id: "notification-1",
                recipientId: "user-123",
                category: "applications",
                title: "Application Updated",
                message: "Your application status has changed.",
                organization: "CareerConnect",
                timestamp: "2026-11-28T10:00:00.000Z",
                read: false,
                href: `/application-status?application=${row.application_id}#application-${row.application_id}`,
                actionLabel: "View application",
                applicationId: row.application_id,
                jobId: "job-123",
            });
        });

        it("maps interview notifications to the interviews category", () => {
            const row = createNotificationRow({
                type: "interview_scheduled",
                application_id: null,
                interview_id: "12345678-1234-1234-1234-123456789abc",
            });

            const result = mapNotification(asNotificationRow(row));

            expect(result.category).toBe("interviews");
            expect(result.href).toBe(
                "/interviews#interview-12345678-1234-1234-1234-123456789abc"
            );
            expect(result.actionLabel).toBe("View interview");
            expect(result.interviewId).toBe(row.interview_id);
        });

        it("maps deadline notifications to the deadlines category", () => {
            const row = createNotificationRow({
                type: "application_deadline",
                deadline_at: "2026-12-01T00:00:00.000Z",
            });

            const result = mapNotification(asNotificationRow(row));

            expect(result.category).toBe("deadlines");
            expect(result.deadline).toBe("2026-12-01T00:00:00.000Z");
        });

        it("maps read notifications correctly", () => {
            const row = createNotificationRow({
                is_read: true,
            });

            const result = mapNotification(asNotificationRow(row));

            expect(result.read).toBe(true);
        });

        it("omits optional IDs and deadline when they are null", () => {
            const row = createNotificationRow({
                application_id: null,
                interview_id: null,
                job_id: null,
                deadline_at: null,
            });

            const result = mapNotification(asNotificationRow(row));

            expect(result.applicationId).toBeUndefined();
            expect(result.interviewId).toBeUndefined();
            expect(result.jobId).toBeUndefined();
            expect(result.deadline).toBeUndefined();
        });

        it("uses the generic application link when application ID is invalid", () => {
            const row = createNotificationRow({
                application_id: "invalid-id",
            });

            const result = mapNotification(asNotificationRow(row));

            expect(result.href).toBe("/application-status");
            expect(result.actionLabel).toBe("View applications");
        });
    });

    // --------------------------------------------------
    // getNotifications
    // --------------------------------------------------

    describe("getNotifications", () => {
        it("loads and maps notifications for the authenticated recipient", async () => {
            const rows = [
                createNotificationRow(),
                createNotificationRow({
                    id: "notification-2",
                    title: "Second notification",
                    is_read: true,
                }),
            ];

            mocks.result.data = rows;
            mocks.result.error = null;

            const result =
                await notificationService.getNotifications("user-123");

            expect(mocks.auth.getUser).toHaveBeenCalled();
            expect(mocks.query.from).toHaveBeenCalledWith("notifications");
            expect(mocks.query.select).toHaveBeenCalledWith(
                "id, recipient_id, type, title, message, application_id, interview_id, job_id, is_read, created_at, deadline_at, dismissed_at"
            );
            expect(mocks.query.eq).toHaveBeenCalledWith(
                "recipient_id",
                "user-123"
            );
            expect(mocks.query.is).toHaveBeenCalledWith(
                "dismissed_at",
                null
            );
            expect(mocks.query.order).toHaveBeenCalledWith(
                "created_at",
                { ascending: false }
            );

            expect(result).toHaveLength(2);
            expect(result[0].id).toBe("notification-1");
            expect(result[1].id).toBe("notification-2");
            expect(result[1].read).toBe(true);
        });

        it("throws when the authenticated user does not match the recipient", async () => {
            await expect(
                notificationService.getNotifications("another-user")
            ).rejects.toThrow(
                "Unable to verify notification recipient."
            );

            expect(mocks.query.from).not.toHaveBeenCalled();
        });

        it("throws when authentication returns an error", async () => {
            mocks.auth.getUser.mockResolvedValue({
                data: { user: mockUser },
                error: { message: "Auth failed" },
            });

            await expect(
                notificationService.getNotifications("user-123")
            ).rejects.toThrow(
                "Unable to verify notification recipient."
            );

            expect(mocks.query.from).not.toHaveBeenCalled();
        });

        it("throws when no authenticated user exists", async () => {
            mocks.auth.getUser.mockResolvedValue({
                data: { user: null },
                error: null,
            });

            await expect(
                notificationService.getNotifications("user-123")
            ).rejects.toThrow(
                "Unable to verify notification recipient."
            );
        });

        it("throws when the database query fails", async () => {
            const consoleSpy = vi
                .spyOn(console, "error")
                .mockImplementation(() => { });

            mocks.result.data = null;
            mocks.result.error = { message: "Database failure" };

            await expect(
                notificationService.getNotifications("user-123")
            ).rejects.toThrow("Unable to load notifications.");

            expect(consoleSpy).toHaveBeenCalledWith(
                "Unable to load notifications:",
                mocks.result.error
            );
        });
    });

    // --------------------------------------------------
    // setReadStatus
    // --------------------------------------------------

    describe("setReadStatus", () => {
        it("marks a notification as read", async () => {
            mocks.result.data = [
                {
                    id: "notification-1",
                    is_read: true,
                    read_at: "2026-11-28T10:00:00.000Z",
                },
            ];

            await notificationService.setReadStatus(
                "notification-1",
                true
            );

            expect(mocks.query.from).toHaveBeenCalledWith("notifications");
            expect(mocks.query.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    is_read: true,
                    read_at: expect.any(String),
                })
            );
            expect(mocks.query.eq).toHaveBeenCalledWith(
                "id",
                "notification-1"
            );
            expect(mocks.query.eq).toHaveBeenCalledWith(
                "recipient_id",
                "user-123"
            );
            expect(mocks.query.is).toHaveBeenCalledWith(
                "dismissed_at",
                null
            );
            expect(mocks.query.select).toHaveBeenCalledWith(
                "id, is_read, read_at"
            );
        });

        it("marks a notification as unread and clears read_at", async () => {
            mocks.result.data = [
                {
                    id: "notification-1",
                    is_read: false,
                    read_at: null,
                },
            ];

            await notificationService.setReadStatus(
                "notification-1",
                false
            );

            expect(mocks.query.update).toHaveBeenCalledWith({
                is_read: false,
                read_at: null,
            });
        });

        it("throws when the user is not authenticated", async () => {
            mocks.auth.getUser.mockResolvedValue({
                data: { user: null },
                error: null,
            });

            await expect(
                notificationService.setReadStatus(
                    "notification-1",
                    true
                )
            ).rejects.toThrow("You must be signed in.");

            expect(mocks.query.from).not.toHaveBeenCalled();
        });

        it("throws when authentication fails", async () => {
            const consoleSpy = vi
                .spyOn(console, "error")
                .mockImplementation(() => { });

            mocks.auth.getUser.mockResolvedValue({
                data: { user: null },
                error: { message: "Auth error" },
            });

            await expect(
                notificationService.setReadStatus(
                    "notification-1",
                    true
                )
            ).rejects.toThrow("You must be signed in.");

            expect(consoleSpy).toHaveBeenCalled();
        });

        it("throws when the database update fails", async () => {
            vi.spyOn(console, "error").mockImplementation(() => { });

            mocks.result.data = null;
            mocks.result.error = {
                message: "Update failed",
            };

            await expect(
                notificationService.setReadStatus(
                    "notification-1",
                    true
                )
            ).rejects.toThrow("Update failed");
        });

        it("throws when no notification was updated", async () => {
            vi.spyOn(console, "error").mockImplementation(() => { });

            mocks.result.data = [];

            await expect(
                notificationService.setReadStatus(
                    "notification-1",
                    true
                )
            ).rejects.toThrow(
                "Notification was not updated. Check your permissions."
            );
        });
    });

    // --------------------------------------------------
    // dismissNotifications
    // --------------------------------------------------

    describe("dismissNotifications", () => {
        it("does nothing when the notification ID array is empty", async () => {
            await dismissNotifications([]);

            expect(mockCreateClient).not.toHaveBeenCalled();
        });

        it("dismisses notifications for the authenticated user", async () => {
            mocks.result.data = [
                { id: "notification-1" },
                { id: "notification-2" },
            ];

            await dismissNotifications([
                "notification-1",
                "notification-2",
            ]);

            expect(mocks.query.from).toHaveBeenCalledWith("notifications");
            expect(mocks.query.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    dismissed_at: expect.any(String),
                    is_read: true,
                    read_at: expect.any(String),
                })
            );
            expect(mocks.query.in).toHaveBeenCalledWith(
                "id",
                ["notification-1", "notification-2"]
            );
            expect(mocks.query.eq).toHaveBeenCalledWith(
                "recipient_id",
                "user-123"
            );
            expect(mocks.query.is).toHaveBeenCalledWith(
                "dismissed_at",
                null
            );
            expect(mocks.query.select).toHaveBeenCalledWith("id");
        });

        it("throws when the user is not authenticated", async () => {
            mocks.auth.getUser.mockResolvedValue({
                data: { user: null },
                error: null,
            });

            await expect(
                dismissNotifications(["notification-1"])
            ).rejects.toThrow("You must be signed in.");
        });

        it("throws when authentication fails", async () => {
            mocks.auth.getUser.mockResolvedValue({
                data: { user: null },
                error: { message: "Auth failure" },
            });

            await expect(
                dismissNotifications(["notification-1"])
            ).rejects.toThrow("You must be signed in.");
        });

        it("throws when the database dismissal fails", async () => {
            mocks.result.data = null;
            mocks.result.error = {
                message: "Dismissal failed",
            };

            await expect(
                dismissNotifications(["notification-1"])
            ).rejects.toThrow("Dismissal failed");
        });

        it("warns when not all notifications were dismissed", async () => {
            const consoleSpy = vi
                .spyOn(console, "warn")
                .mockImplementation(() => { });

            mocks.result.data = [{ id: "notification-1" }];

            await dismissNotifications([
                "notification-1",
                "notification-2",
            ]);

            expect(consoleSpy).toHaveBeenCalledWith(
                "Some notifications were not dismissed:",
                ["notification-1", "notification-2"]
            );
        });
    });

    // --------------------------------------------------
    // subscribeToNotifications
    // --------------------------------------------------

    describe("subscribeToNotifications", () => {
        it("subscribes to INSERT and UPDATE notification events", () => {
            const callback = vi.fn();

            subscribeToNotifications("user-123", callback);

            expect(mocks.supabase.channel).toHaveBeenCalledWith(
                "notifications-user-123"
            );

            expect(mocks.channel.on).toHaveBeenCalledTimes(2);

            expect(mocks.channelCallbacks[0].event).toBe(
                "postgres_changes"
            );

            expect(mocks.channelCallbacks[0].config).toEqual({
                event: "INSERT",
                schema: "public",
                table: "notifications",
                filter: "recipient_id=eq.user-123",
            });

            expect(mocks.channelCallbacks[1].event).toBe(
                "postgres_changes"
            );

            expect(mocks.channelCallbacks[1].config).toEqual({
                event: "UPDATE",
                schema: "public",
                table: "notifications",
                filter: "recipient_id=eq.user-123",
            });

            expect(mocks.channel.subscribe).toHaveBeenCalled();
        });

        it("calls the callback for a valid INSERT notification", () => {
            const callback = vi.fn();

            subscribeToNotifications("user-123", callback);

            const insertHandler = mocks.channelCallbacks.find(
                (entry) => entry.config.event === "INSERT"
            )!.callback;

            const row = createNotificationRow();

            insertHandler({ new: row });

            expect(callback).toHaveBeenCalledTimes(1);
            expect(callback).toHaveBeenCalledWith(
                expect.objectContaining({
                    id: "notification-1",
                    recipientId: "user-123",
                    category: "applications",
                    title: "Application Updated",
                })
            );
        });

        it("calls the callback for a valid UPDATE notification", () => {
            const callback = vi.fn();

            subscribeToNotifications("user-123", callback);

            const updateHandler = mocks.channelCallbacks.find(
                (entry) => entry.config.event === "UPDATE"
            )!.callback;

            updateHandler({
                new: createNotificationRow({
                    is_read: true,
                }),
            });

            expect(callback).toHaveBeenCalledWith(
                expect.objectContaining({
                    id: "notification-1",
                    read: true,
                })
            );
        });

        it("ignores notifications belonging to another recipient", () => {
            const callback = vi.fn();

            subscribeToNotifications("user-123", callback);

            const insertHandler = mocks.channelCallbacks.find(
                (entry) => entry.config.event === "INSERT"
            )!.callback;

            insertHandler({
                new: createNotificationRow({
                    recipient_id: "another-user",
                }),
            });

            expect(callback).not.toHaveBeenCalled();
        });

        it("ignores dismissed notifications", () => {
            const callback = vi.fn();

            subscribeToNotifications("user-123", callback);

            const insertHandler = mocks.channelCallbacks.find(
                (entry) => entry.config.event === "INSERT"
            )!.callback;

            insertHandler({
                new: createNotificationRow({
                    dismissed_at: "2026-11-28T10:00:00.000Z",
                }),
            });

            expect(callback).not.toHaveBeenCalled();
        });

        it("unsubscribes when the cleanup function is called", () => {
            const callback = vi.fn();

            const cleanup = subscribeToNotifications(
                "user-123",
                callback
            );

            cleanup();

            expect(mocks.supabase.removeChannel).toHaveBeenCalledWith(
                mocks.channel
            );
        });
    });
});
