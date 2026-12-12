import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";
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

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; role?: string; error?: string }>;
}) {
  const { next, role: requestedRole, error } = await searchParams;
  const role = isUserRole(requestedRole) ? requestedRole : roleFromNext(next) ?? "client";

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Choose your account type, then sign in to manage your MileStack projects."
    >
      <LoginForm role={role} next={next ?? ""} urlError={error} />
    </AuthShell>
  );
}
