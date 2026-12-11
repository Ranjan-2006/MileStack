import Link from "next/link";
import { Lock, RotateCcw } from "lucide-react";

import { resetDemoDataAction, setDemoRoleAction } from "@/app/actions/spec";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentPersona } from "@/lib/spec/session";
import { cn } from "@/lib/utils";

function initials(name: string) {
  return name
    .split(" ")
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/**
 * Top navigation. The demo has no auth provider, so the role badge doubles as
 * a profile switch: each side of the escrow needs its own action set.
 */
export async function Navbar() {
  const persona = await getCurrentPersona();
  const isClient = persona.role === "client";

  return (
    <header className="sticky top-0 z-40 w-full border-b border-primary-foreground/10 bg-primary text-primary-foreground shadow-sm">
      <div className="container flex h-16 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-5">
          <Link href="/" className="flex shrink-0 items-center gap-2 font-semibold">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary-foreground/15">
              <Lock className="h-4 w-4" aria-hidden />
            </span>
            <span className="text-lg tracking-tight">
              MileStack<span className="hidden text-primary-foreground/60 sm:inline">.dev</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-1 text-sm md:flex">
            <Link
              href="/projects/proj_atlas"
              className="rounded-md px-3 py-2 text-primary-foreground/85 transition-colors hover:bg-primary-foreground/10 hover:text-primary-foreground"
            >
              Project
            </Link>
            <Link
              href="/projects/new"
              className="rounded-md px-3 py-2 text-primary-foreground/85 transition-colors hover:bg-primary-foreground/10 hover:text-primary-foreground"
            >
              New project
            </Link>
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <div
            role="group"
            aria-label="Demo profile"
            className="flex items-center rounded-full border border-primary-foreground/25 p-0.5"
          >
            {(["client", "freelancer"] as const).map((role) => (
              <form key={role} action={setDemoRoleAction}>
                <input type="hidden" name="role" value={role} />
                <button
                  type="submit"
                  aria-pressed={persona.role === role}
                  className={cn(
                    "rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wide transition-colors sm:px-2.5 sm:text-[11px]",
                    persona.role === role
                      ? "bg-accent text-accent-foreground"
                      : "text-primary-foreground/70 hover:text-primary-foreground"
                  )}
                >
                  {role}
                </button>
              </form>
            ))}
          </div>

          <div className="hidden items-center gap-2 sm:flex">
            <span
              aria-hidden
              className="flex h-9 w-9 items-center justify-center rounded-full bg-accent text-sm font-bold text-accent-foreground"
            >
              {initials(persona.name)}
            </span>
            <span className="text-right text-sm leading-tight">
              <span className="block font-medium">{persona.name}</span>
              <span className="block text-[11px] text-primary-foreground/70">
                {isClient ? "Client · payer" : "Freelancer · payee"}
              </span>
            </span>
          </div>

          <form action={resetDemoDataAction}>
            <button
              type="submit"
              aria-label="Reset Demo Data"
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "border-primary-foreground/35 bg-transparent px-2 text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground sm:px-3"
              )}
            >
              <RotateCcw aria-hidden />
              <span className="hidden md:inline">Reset Demo Data</span>
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
