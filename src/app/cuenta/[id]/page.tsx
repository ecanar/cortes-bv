import { AccountTableView } from "@/components/AccountTableView";

export default async function AccountPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <AccountTableView accountId={id} />;
}
