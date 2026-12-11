"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

const NON_DEMO_PREFIXES = ["/auth", "/dashboard", "/admin", "/contract"];

export function NavbarVisibility({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const hide = NON_DEMO_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  return hide ? null : children;
}
