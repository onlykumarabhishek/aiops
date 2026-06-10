import { describe, it, expect } from "vitest";
import { requiredRoleFor, roleSatisfies, isMutating } from "@/lib/authz-policy";

describe("roleSatisfies", () => {
  it("respects the hierarchy admin > developer > viewer", () => {
    expect(roleSatisfies("admin", "developer")).toBe(true);
    expect(roleSatisfies("developer", "viewer")).toBe(true);
    expect(roleSatisfies("developer", "admin")).toBe(false);
    expect(roleSatisfies("viewer", "developer")).toBe(false);
    expect(roleSatisfies("viewer", "viewer")).toBe(true);
  });
  it("treats unknown / missing roles as below viewer", () => {
    expect(roleSatisfies(undefined, "viewer")).toBe(false);
    expect(roleSatisfies("nonsense", "viewer")).toBe(false);
    expect(roleSatisfies(null, "viewer")).toBe(false);
  });
});

describe("isMutating", () => {
  it("classifies HTTP methods", () => {
    ["POST", "PUT", "PATCH", "DELETE", "post"].forEach(m => expect(isMutating(m)).toBe(true));
    ["GET", "HEAD", "OPTIONS"].forEach(m => expect(isMutating(m)).toBe(false));
  });
});

describe("requiredRoleFor", () => {
  it("requires admin for user, token and approval-decision routes", () => {
    expect(requiredRoleFor("GET", "/api/users")).toBe("admin");
    expect(requiredRoleFor("POST", "/api/users")).toBe("admin");
    expect(requiredRoleFor("POST", "/api/tokens")).toBe("admin");
    expect(requiredRoleFor("PATCH", "/api/approvals")).toBe("admin");
  });

  it("requires developer for sensitive mutation / action routes", () => {
    expect(requiredRoleFor("POST", "/api/iac/apply")).toBe("developer");
    expect(requiredRoleFor("POST", "/api/iac/generate")).toBe("developer");
    expect(requiredRoleFor("POST", "/api/infra/heal")).toBe("developer");
    expect(requiredRoleFor("POST", "/api/cloud/aws/actions")).toBe("developer");
    expect(requiredRoleFor("POST", "/api/cloud/azure/actions")).toBe("developer");
    expect(requiredRoleFor("POST", "/api/accounts")).toBe("developer");
    expect(requiredRoleFor("POST", "/api/scheduler")).toBe("developer");
    expect(requiredRoleFor("POST", "/api/agent/run")).toBe("developer");
    expect(requiredRoleFor("POST", "/api/alerts/send")).toBe("developer");
    expect(requiredRoleFor("PATCH", "/api/security/audit")).toBe("developer");
  });

  it("allows viewer for reads and read-style computations", () => {
    expect(requiredRoleFor("GET", "/api/accounts")).toBe("viewer");
    expect(requiredRoleFor("GET", "/api/dashboard/stats")).toBe("viewer");
    expect(requiredRoleFor("GET", "/api/inventory")).toBe("viewer");
    expect(requiredRoleFor("POST", "/api/cloud/aws/resources")).toBe("viewer"); // read via POST
    expect(requiredRoleFor("POST", "/api/cloud/aws/metrics")).toBe("viewer");
    expect(requiredRoleFor("POST", "/api/anomaly/detect")).toBe("viewer");
    expect(requiredRoleFor("POST", "/api/cost/optimize")).toBe("viewer");
    expect(requiredRoleFor("POST", "/api/security/audit")).toBe("viewer"); // POST = scan, read-only
    expect(requiredRoleFor("POST", "/api/chat")).toBe("viewer");
    expect(requiredRoleFor("GET", "/api/audit")).toBe("viewer"); // own audit trail
  });

  it("never returns below viewer (auth always required)", () => {
    const role = requiredRoleFor("GET", "/api/anything/at/all");
    expect(["viewer", "developer", "admin"]).toContain(role);
  });
});
