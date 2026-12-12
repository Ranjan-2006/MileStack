import Link from "next/link";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { UserRole } from "@/lib/types";

const ROLE_LABELS: Record<UserRole, string> = {
  client: "Client",
  freelancer: "Freelancer",
};

const DASHBOARDS: Record<UserRole, string> = {
  client: "/dashboard/client",
  freelancer: "/dashboard/freelancer",
};

export function RoleMismatchNotice({
  actualRole,
  requestedRole,
}: {
  actualRole: UserRole;
  requestedRole: UserRole;
}) {
  return (
    <Alert variant="accent">
      <AlertTitle>
        You&apos;re signed in as a {ROLE_LABELS[actualRole]}.
      </AlertTitle>
      <AlertDescription className="mt-2 flex flex-col items-start gap-3">
        <span>
          This account is registered as a {ROLE_LABELS[actualRole]}, not a{" "}
          {ROLE_LABELS[requestedRole]}. Your account role has not been changed.
        </span>
        <Button size="sm" asChild>
          <Link href={DASHBOARDS[actualRole]}>
            Go to {ROLE_LABELS[actualRole]} dashboard
          </Link>
        </Button>
      </AlertDescription>
    </Alert>
  );
}
