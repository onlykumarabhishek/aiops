import { describe, it, expect } from "vitest";
import { evaluatePolicy, extractResourcesFromTerraform, PlannedResource } from "@/lib/policy";

const r = (over: Partial<PlannedResource> = {}): PlannedResource => ({ type: "aws_instance", name: "web", region: "ap-south-1", tags: { Environment: "prod", Owner: "kumar" }, ...over });

describe("evaluatePolicy", () => {
  it("passes a clean resource set", () => {
    const res = evaluatePolicy([r()], { requiredTags: ["Environment", "Owner"], allowedRegions: ["ap-south-1"] });
    expect(res.decision).toBe("pass");
    expect(res.ok).toBe(true);
  });

  it("denies forbidden resource types", () => {
    const res = evaluatePolicy([r({ type: "aws_iam_user" })], { forbiddenTypes: ["aws_iam_user"] });
    expect(res.decision).toBe("deny");
    expect(res.ok).toBe(false);
    expect(res.violations[0].rule).toBe("forbidden_type");
  });

  it("denies missing required tags", () => {
    const res = evaluatePolicy([r({ tags: { Environment: "prod" } })], { requiredTags: ["Environment", "Owner"] });
    expect(res.decision).toBe("deny");
    expect(res.violations.some(v => v.rule === "required_tags")).toBe(true);
  });

  it("denies disallowed regions", () => {
    const res = evaluatePolicy([r({ region: "us-east-1" })], { allowedRegions: ["ap-south-1", "eu-west-1"] });
    expect(res.decision).toBe("deny");
  });

  it("denies public ingress", () => {
    const res = evaluatePolicy([r({ type: "aws_security_group", config: { cidr_blocks: ["0.0.0.0/0"] } })], { denyPublicIngress: true });
    expect(res.decision).toBe("deny");
    expect(res.violations.some(v => v.rule === "deny_public_ingress")).toBe(true);
  });

  it("warns (but allows) when cost ceiling exceeded", () => {
    const res = evaluatePolicy([r({ monthlyCost: 500 }), r({ name: "db", monthlyCost: 800 })], { maxMonthlyCost: 1000 });
    expect(res.decision).toBe("warn");
    expect(res.ok).toBe(true);
  });
});

describe("extractResourcesFromTerraform", () => {
  it("parses resource type, name, tags and cidr blocks", () => {
    const hcl = `
      resource "aws_security_group" "web" {
        region = "ap-south-1"
        ingress { cidr_blocks = ["0.0.0.0/0"] }
        tags = { Environment = "prod", Owner = "kumar" }
      }
      resource "aws_s3_bucket" "data" {
        tags = { Environment = "dev" }
      }`;
    const resources = extractResourcesFromTerraform(hcl);
    expect(resources.length).toBe(2);
    const sg = resources.find(x => x.name === "web")!;
    expect(sg.type).toBe("aws_security_group");
    expect(sg.tags?.Owner).toBe("kumar");
    expect((sg.config?.cidr_blocks as string[])).toContain("0.0.0.0/0");
  });

  it("feeds the extractor output into the policy engine end-to-end", () => {
    const hcl = `resource "aws_security_group" "open" { ingress { cidr_blocks = ["0.0.0.0/0"] } tags = { Environment = "prod" } }`;
    const res = evaluatePolicy(extractResourcesFromTerraform(hcl), { denyPublicIngress: true, requiredTags: ["Environment", "Owner"] });
    expect(res.decision).toBe("deny");
    // both the public-ingress and missing-Owner rules should fire
    expect(res.violations.map(v => v.rule).sort()).toEqual(["deny_public_ingress", "required_tags"]);
  });
});
