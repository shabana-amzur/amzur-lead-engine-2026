import AgentChat from '@/components/AgentChat';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      {children}
      {/* "Ask an agent" on every dashboard page (user, 2026-12-28). */}
      <AgentChat />
    </>
  );
}
