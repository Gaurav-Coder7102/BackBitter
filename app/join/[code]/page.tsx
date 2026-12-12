import { JoinRoomShell } from "@/components/join-room-shell";
import type { Metadata } from "next";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <JoinRoomShell code={code.toUpperCase()} />;
}
