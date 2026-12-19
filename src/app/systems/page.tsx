import type { Metadata } from "next";
import { SystemsLabClient } from "@/components/systems/SystemsLabClient";

export const metadata: Metadata = {
  title: "System Design Lab",
  description:
    "Watch live requests move across caches, queues, workers, and databases. Adjust load and inject failures in real time.",
  openGraph: {
    title: "Interactive System Design Lab — System Sketch",
    description:
      "Watch live requests move across caches, queues, workers, and databases. Adjust load and inject failures in real time.",
  },
};

export default function SystemsPage() {
  return <SystemsLabClient />;
}
