
"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function ApplicationStatusRealtime() {
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | undefined;
    let active = true;

    async function subscribe() {
      try {
        const {
          data: { user },
          error,
        } = await supabase.auth.getUser();

        if (error) {
          throw error;
        }

        if (!active || !user) return;

        channel = supabase
          .channel(`application-status-${user.id}`)
          .on(
            "postgres_changes",
            {
              event: "UPDATE",
              schema: "public",
              table: "applications",
              filter: `applicant_id=eq.${user.id}`,
            },
            () => {
              router.refresh();
            }
          )
          .subscribe();
      } catch (error) {
        console.error("Failed to subscribe to application status updates:", error);
      }
    }

    void subscribe();

    return () => {
      active = false;

      if (channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [router]);

  return null;
}
