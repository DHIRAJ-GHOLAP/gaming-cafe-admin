import { isDemoMode, listCustomers, listSessionsByPhone, listStations, requireProfile } from "@/lib/data";
import { CustomersBoard } from "@/components/customers/customers-board";

export const dynamic = "force-dynamic";

export default async function CustomersPage() {
  const { profile } = await requireProfile();
  const [customers, stations] = await Promise.all([listCustomers(), listStations()]);
  const sessionsByPhone: Record<string, Awaited<ReturnType<typeof listSessionsByPhone>>> = {};
  for (const c of customers) {
    sessionsByPhone[c.phone] = await listSessionsByPhone(c.phone);
  }
  return (
    <CustomersBoard
      customers={customers}
      stations={stations}
      sessionsByPhone={sessionsByPhone}
      demo={isDemoMode()}
      profile={profile}
    />
  );
}
