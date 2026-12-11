"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

function ProfileSyncNoticeInner() {
  const searchParams = useSearchParams();
  if (searchParams.get("profileSync") !== "failed") return null;

  return (
    <div className="container pt-4">
      <Alert variant="accent">
        <AlertTitle>Signed in, but profile setup needs attention</AlertTitle>
        <AlertDescription>
          Your session is active. Refresh once; if your name or role still looks
          wrong, check the server logs and your Supabase profile.
        </AlertDescription>
      </Alert>
    </div>
  );
}

export function ProfileSyncNotice() {
  return (
    <Suspense>
      <ProfileSyncNoticeInner />
    </Suspense>
  );
}
