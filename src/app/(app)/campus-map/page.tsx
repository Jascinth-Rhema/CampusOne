import { requireSession } from "@/lib/session";
import { CampusMapClient } from "@/components/campus-map/campus-map-client";

export default async function CampusMapPage({
  searchParams,
}: {
  searchParams: Promise<{ block?: string; room?: string }>;
}) {
  await requireSession();
  const params = await searchParams;
  return (
    <CampusMapClient
      initialBlockId={params.block}
      initialRoomQuery={params.room}
    />
  );
}
