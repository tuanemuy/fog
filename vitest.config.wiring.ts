import { defineConfig } from "vitest/config";

// `lint/pluginWiring.test.ts` alone. It writes `.tmp.ts` fixtures into
// `packages/`, `apps/` and `infra/` and deletes them again, and the
// repository-wide scans of the unit project list those trees and read every
// file they find. Running beside them, a scan can list a fixture and then
// fail opening it. A higher `groupOrder` starts this project only after the
// unit and DOM projects have finished.
export default defineConfig({
  test: {
    name: "wiring",
    environment: "node",
    include: ["lint/pluginWiring.test.ts"],
    sequence: { groupOrder: 1 },
  },
});
