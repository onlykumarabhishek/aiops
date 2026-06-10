import { describe, it, expect } from "vitest";

// Test the Terraform HCL generator functions by importing from the route
// We test the logic in isolation without HTTP overhead

const VALID_AWS_VPC = {
  provider: "aws" as const,
  resourceType: "vpc" as const,
  name: "expleo-prod",
  region: "ap-south-1",
  env: "production" as const,
  config: { cidr: "10.0.0.0/16" },
};

const VALID_AZURE_VNET = {
  provider: "azure" as const,
  resourceType: "vnet" as const,
  name: "az-network",
  region: "East US",
  env: "staging" as const,
  config: {},
};

const VALID_GCP_VPC = {
  provider: "gcp" as const,
  resourceType: "gce" as const,
  name: "gcp-compute",
  region: "asia-south1",
  env: "development" as const,
  config: {},
};

describe("IaC Generate — Zod schema validation", () => {
  it("accepts valid AWS VPC config", async () => {
    const { IacGenerateSchema } = await import("../lib/validate");
    const result = IacGenerateSchema.safeParse(VALID_AWS_VPC);
    expect(result.success).toBe(true);
  });

  it("accepts valid Azure VNet config", async () => {
    const { IacGenerateSchema } = await import("../lib/validate");
    const result = IacGenerateSchema.safeParse(VALID_AZURE_VNET);
    expect(result.success).toBe(true);
  });

  it("accepts valid GCP config", async () => {
    const { IacGenerateSchema } = await import("../lib/validate");
    const result = IacGenerateSchema.safeParse(VALID_GCP_VPC);
    expect(result.success).toBe(true);
  });

  it("rejects name with special characters", async () => {
    const { IacGenerateSchema } = await import("../lib/validate");
    const result = IacGenerateSchema.safeParse({ ...VALID_AWS_VPC, name: "bad name!@#" });
    expect(result.success).toBe(false);
  });

  it("rejects name that is too short", async () => {
    const { IacGenerateSchema } = await import("../lib/validate");
    const result = IacGenerateSchema.safeParse({ ...VALID_AWS_VPC, name: "a" });
    expect(result.success).toBe(false);
  });

  it("rejects invalid provider", async () => {
    const { IacGenerateSchema } = await import("../lib/validate");
    const result = IacGenerateSchema.safeParse({ ...VALID_AWS_VPC, provider: "digitalocean" });
    expect(result.success).toBe(false);
  });

  it("rejects invalid environment", async () => {
    const { IacGenerateSchema } = await import("../lib/validate");
    const result = IacGenerateSchema.safeParse({ ...VALID_AWS_VPC, env: "prod" });
    expect(result.success).toBe(false);
  });
});

describe("IaC Generate — Alert schema validation", () => {
  it("accepts valid Slack alert", async () => {
    const { AlertSendSchema } = await import("../lib/validate");
    const result = AlertSendSchema.safeParse({
      slackWebhookUrl: "https://hooks.slack.com/services/T123/B456/xyz",
      alert: {
        title: "Test Alert",
        message: "This is a test",
        severity: "info",
      },
    });
    expect(result.success).toBe(true);
  });

  it("rejects alert without title", async () => {
    const { AlertSendSchema } = await import("../lib/validate");
    const result = AlertSendSchema.safeParse({
      slackWebhookUrl: "https://hooks.slack.com/services/T123/B456/xyz",
      alert: { message: "no title", severity: "info" },
    });
    expect(result.success).toBe(false);
  });

  it("rejects invalid severity", async () => {
    const { AlertSendSchema } = await import("../lib/validate");
    const result = AlertSendSchema.safeParse({
      slackWebhookUrl: "https://hooks.slack.com/services/T123/B456/xyz",
      alert: { title: "test", message: "test", severity: "urgent" },
    });
    expect(result.success).toBe(false);
  });
});
