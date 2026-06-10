import { describe, it, expect } from "vitest";
import { parseTfState } from "@/lib/terraform-runner";

describe("parseTfState", () => {
  it("flattens resources + instances into normalized ResourceState[]", () => {
    const state = JSON.stringify({
      version: 4,
      resources: [
        { mode: "managed", type: "aws_instance", name: "web", instances: [{ attributes: { id: "i-123", instance_type: "t3.small" } }] },
        { mode: "managed", type: "aws_s3_bucket", name: "data", instances: [{ attributes: { arn: "arn:aws:s3:::data", bucket: "data" } }] },
      ],
    });
    const res = parseTfState(state);
    expect(res.length).toBe(2);
    expect(res[0]).toMatchObject({ id: "i-123", type: "aws_instance" });
    expect(res[1].id).toBe("arn:aws:s3:::data"); // falls back to arn when no id
    expect(res[1].attributes.bucket).toBe("data");
  });

  it("synthesizes an id when none present and handles multiple instances", () => {
    const state = JSON.stringify({ resources: [{ type: "aws_subnet", name: "s", instances: [{ attributes: { cidr: "10.0.0.0/24" } }, { attributes: { cidr: "10.0.1.0/24" } }] }] });
    const res = parseTfState(state);
    expect(res.map(r => r.id)).toEqual(["aws_subnet.s[0]", "aws_subnet.s[1]"]);
  });

  it("returns [] for empty or malformed state", () => {
    expect(parseTfState("{}")).toEqual([]);
    expect(parseTfState("not json")).toEqual([]);
    expect(parseTfState(JSON.stringify({ resources: [] }))).toEqual([]);
  });
});
