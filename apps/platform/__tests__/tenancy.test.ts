import { describe, it, expect } from "vitest";
import { getTenant, tenantWhere, tenantData, isOrgAdmin, belongsToTenant } from "@/lib/tenancy";

const orgUser = { user: { id: "u1", org: "Expleo", role: "developer" } };
const soloUser = { user: { id: "u2", org: "", role: "viewer" } };
const adminUser = { user: { id: "u3", org: "Expleo", role: "admin" } };

describe("getTenant", () => {
  it("extracts identity with safe defaults", () => {
    expect(getTenant(orgUser)).toEqual({ userId: "u1", orgId: "Expleo", role: "developer" });
    expect(getTenant(null)).toEqual({ userId: "", orgId: "", role: "viewer" });
  });
});

describe("tenantWhere", () => {
  it("scopes to org OR self when the caller has an org (never hides own rows)", () => {
    expect(tenantWhere(orgUser)).toEqual({ OR: [{ orgId: "Expleo" }, { userId: "u1" }] });
  });
  it("falls back to user-only scope when no org (legacy behaviour preserved)", () => {
    expect(tenantWhere(soloUser)).toEqual({ userId: "u2" });
  });
  it("ANDs extra conditions with the tenant scope", () => {
    expect(tenantWhere(orgUser, { status: "open" })).toEqual({ OR: [{ orgId: "Expleo" }, { userId: "u1" }], status: "open" });
    expect(tenantWhere(soloUser, { id: "x" })).toEqual({ userId: "u2", id: "x" });
  });
});

describe("tenantData", () => {
  it("stamps userId and orgId onto writes", () => {
    expect(tenantData(orgUser, { name: "prod" })).toEqual({ name: "prod", userId: "u1", orgId: "Expleo" });
  });
});

describe("isOrgAdmin / belongsToTenant", () => {
  it("identifies admins", () => {
    expect(isOrgAdmin(adminUser)).toBe(true);
    expect(isOrgAdmin(orgUser)).toBe(false);
  });
  it("authorizes same-org or owned resources only", () => {
    expect(belongsToTenant(orgUser, { orgId: "Expleo", userId: "someone-else" })).toBe(true);  // same org
    expect(belongsToTenant(orgUser, { orgId: "OtherCo", userId: "u1" })).toBe(true);            // own row
    expect(belongsToTenant(orgUser, { orgId: "OtherCo", userId: "x" })).toBe(false);            // different org, not owner
    expect(belongsToTenant(soloUser, { orgId: "", userId: "u2" })).toBe(true);
    expect(belongsToTenant(orgUser, null)).toBe(false);
  });
});
