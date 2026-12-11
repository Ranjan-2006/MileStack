import { cookies } from "next/headers";

import type { Persona, Role } from "@/lib/spec/types";

/**
 * Demo session.
 *
 * The hackathon build has no auth provider wired, so the signed-in persona is
 * a cookie. Swap this module for the Supabase Auth lookup when the real
 * profiles table is live — every page and action reads the actor from here.
 */

export const DEMO_PEOPLE: Record<Role, Persona> = {
  client: {
    id: "user_priya",
    name: "Priya Nair",
    email: "priya@northwind.studio",
    role: "client",
  },
  freelancer: {
    id: "user_arjun",
    name: "Arjun Rao",
    email: "arjun@rao.dev",
    role: "freelancer",
  },
};

export const ROLE_COOKIE = "ms_demo_role";

export async function getDemoRole(): Promise<Role> {
  const value = (await cookies()).get(ROLE_COOKIE)?.value;
  return value === "freelancer" ? "freelancer" : "client";
}

export async function getCurrentPersona(): Promise<Persona> {
  return DEMO_PEOPLE[await getDemoRole()];
}

export function personaById(id: string): Persona | null {
  const person = Object.values(DEMO_PEOPLE).find((p) => p.id === id);
  return person ?? null;
}
