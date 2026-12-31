import { FenceFreddyPanel } from "../../../components/fence-freddy-panel";

export default async function FenceFreddyPage({
  searchParams,
}: {
  searchParams: Promise<{ job?: string }>;
}) {
  const { job } = await searchParams;
  const jobId = typeof job === "string" && job ? job : undefined;
  return <FenceFreddyPanel key={jobId ?? "general"} initialJobId={jobId} />;
}
