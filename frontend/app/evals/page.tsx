import type { Metadata } from "next";
import { EvalsView } from "@/components/evals/EvalsView";

export const metadata: Metadata = { title: "Eval Benchmarks" };

export default function EvalsPage() {
  return <EvalsView />;
}
