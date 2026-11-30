import { LocalWorkspace } from "../../../components/projects/LocalWorkspace";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LocalWorkspace key={id} id={id} />;
}
