import { AuthShell } from "@/components/auth/auth-shell";
import { SignupForm } from "@/components/auth/signup-form";
import type { UserRole } from "@/lib/types";

function isUserRole(value: string | undefined): value is UserRole {
  return value === "client" || value === "freelancer";
}

function roleFromNext(next: string | undefined): UserRole | null {
  const path = next?.split(/[?#]/, 1)[0];
  if (path === "/dashboard/client" || path?.startsWith("/dashboard/client/")) return "client";
  if (path === "/dashboard/freelancer" || path?.startsWith("/dashboard/freelancer/")) {
    return "freelancer";
  }
  return null;
}

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; role?: string }>;
}) {
  const { next, role: requestedRole } = await searchParams;
  const role = isUserRole(requestedRole) ? requestedRole : roleFromNext(next) ?? "client";

  return (
    <AuthShell
      title="Create your account"
      subtitle="Choose Client or Freelancer to set up the right project workspace."
    >
      <SignupForm next={next ?? ""} role={role} />
    </AuthShell>
  );
}
