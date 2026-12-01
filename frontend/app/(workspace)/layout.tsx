import { AppShell } from "@/components/AppShell";

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return <AppShell authEnabled={Boolean(process.env.SITE_PASSWORD)}>{children}</AppShell>;
}
