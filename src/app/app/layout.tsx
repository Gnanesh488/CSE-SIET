import { redirect } from "next/navigation";
import { getSession } from "@/server/auth/runtime";
import SessionBoundary from "./session-boundary";

// Each page and API continues to check its own authorization. This layout
// also removes stale content from already open workspace tabs.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  return <SessionBoundary key={session.csrf} csrf={session.csrf} expires={session.expires}>
    {children}
  </SessionBoundary>;
}
