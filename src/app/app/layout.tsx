import { AppShell } from "@/components/app-shell";
import { NetworkProvider } from "@/components/network-mode";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <NetworkProvider>
      <AppShell>{children}</AppShell>
    </NetworkProvider>
  );
}
