import { requireProfile, getSettings, isDemoMode } from "@/lib/data";
import { Sidebar } from "@/components/layout/sidebar";
import { TopBar } from "@/components/layout/top-bar";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { profile } = await requireProfile();
  const settings = await getSettings();
  const demo = isDemoMode();

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <Sidebar profile={profile} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar profile={profile} cafeName={settings.cafe_name} demo={demo} />
        {!profile.is_active ? (
          <div className="border-b border-rose-500/30 bg-rose-500/10 px-6 py-2 text-xs text-rose-200">
            This staff account is deactivated. Ask the owner to reactivate it in
            Settings → Staff.
          </div>
        ) : null}
        <main className="flex-1 px-4 py-5 sm:px-6 sm:py-6">{children}</main>
      </div>
    </div>
  );
}
