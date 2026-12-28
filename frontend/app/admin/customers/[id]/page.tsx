import AdminApp from "../../../../components/admin/AdminApp";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AdminApp screen="customer-details" id={id} />;
}
