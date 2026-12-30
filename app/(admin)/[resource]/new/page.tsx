import { ModuleNewPage } from "../../../../components/module-pages";

export default async function ResourceNewPage({ params, searchParams }: { params: Promise<{ resource: string }>; searchParams: Promise<{ workOrder?: string }> }) {
  const { resource } = await params;
  const { workOrder } = await searchParams;
  return <ModuleNewPage slug={resource} workOrderId={typeof workOrder === "string" ? workOrder : undefined} />;
}
