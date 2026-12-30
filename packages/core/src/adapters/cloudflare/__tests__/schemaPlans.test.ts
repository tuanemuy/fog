import { describe, expect, it } from "vitest";
import {
  IDENTITY_DIRECTORY_PLAN,
  IDENTITY_DIRECTORY_TABLE_NAMES,
} from "../schema/identityDirectoryPlan";
import { USER_DATA_PLAN, USER_DATA_TABLE_NAMES } from "../schema/userDataPlan";

// The counts are `spec/database/index.md`'s: twenty-four User Data tables
// (the FTS5 virtual table included) and seven Identity Directory tables.
describe("schema plans", () => {
  it("declares the twenty-four User Data tables", () => {
    expect(USER_DATA_TABLE_NAMES).toHaveLength(24);
    expect(new Set(USER_DATA_TABLE_NAMES).size).toBe(24);
  });

  it("declares the seven Identity Directory tables", () => {
    expect(IDENTITY_DIRECTORY_TABLE_NAMES).toHaveLength(7);
    expect(new Set(IDENTITY_DIRECTORY_TABLE_NAMES).size).toBe(7);
  });

  it("both classes carry the shared meta and asynchronous-work tables", () => {
    for (const name of ["_meta", "jobs", "outbox_events"] as const) {
      expect(USER_DATA_TABLE_NAMES).toContain(name);
      expect(IDENTITY_DIRECTORY_TABLE_NAMES).toContain(name);
    }
  });

  it.each([
    ["User Data", USER_DATA_PLAN, [1, 2]],
    ["Identity Directory", IDENTITY_DIRECTORY_PLAN, [1]],
  ])(
    "the %s plan steps through every version up to its target",
    (_label, plan, versions) => {
      expect(plan.steps.map((step) => step.version)).toEqual(versions);
      expect(plan.targetVersion).toBe(versions.at(-1));
    },
  );
});
