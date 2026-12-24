import type { Metadata } from "next";
import PilotPromiseTest from "./pilot-promise-test";

export const metadata: Metadata = {
  title: "The Pilot Promise Test — Doorknock",
  description:
    "A ninety-second fictional customer-pilot scoping puzzle. Make the commitment call, test the capacity, and take away a copyable pilot promise receipt.",
};

export default function Page() {
  return <PilotPromiseTest />;
}
