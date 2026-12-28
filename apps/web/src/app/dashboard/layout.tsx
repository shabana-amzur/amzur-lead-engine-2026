// The "Ask an agent" chat (components/AgentChat.tsx) is hidden for now (user,
// 2026-12-28): they want answers in the dashboard itself, not prompts to copy
// into Claude. Add <AgentChat /> back here once there is a Claude API budget.
export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
