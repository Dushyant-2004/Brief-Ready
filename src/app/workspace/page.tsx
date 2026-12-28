import Workspace from "@/components/workspace";
export const metadata = { title: "Analysis workspace — BriefReady" };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ example?: string }>;
}) {
  const { example } = await searchParams;
  return <Workspace exampleId={example} />;
}
