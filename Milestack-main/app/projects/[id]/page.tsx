import { notFound } from "next/navigation";

import { EscrowSummary } from "@/components/projects/escrow-summary";
import { MilestoneTimeline } from "@/components/projects/milestone-timeline";
import { getCurrentPersona } from "@/lib/spec/session";
import { getProjectDetail } from "@/lib/spec/store";

export const dynamic = "force-dynamic";

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const detail = getProjectDetail(id);
  if (!detail) notFound();

  const persona = await getCurrentPersona();

  return (
    <main className="container max-w-5xl space-y-8 py-10">
      <EscrowSummary detail={detail} persona={persona} />
      <MilestoneTimeline detail={detail} persona={persona} />
    </main>
  );
}
