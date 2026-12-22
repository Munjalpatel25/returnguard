import type { Metadata } from "next";
import { QueueView } from "@/components/queue/QueueView";

export const metadata: Metadata = { title: "Review Queue" };

export default function QueuePage() {
  return <QueueView />;
}
