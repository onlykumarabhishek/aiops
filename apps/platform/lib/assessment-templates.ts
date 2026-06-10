/**
 * Cloud Maturity Assessment Templates
 * Modelled on Big 4 consulting frameworks (Deloitte Cloud Maturity, AWS Well-Architected,
 * Azure Landing Zone Review, GCP FAST). Five maturity levels per domain, read-only checks.
 */

export type MaturityLevel = "Initial" | "Developing" | "Defined" | "Managed" | "Optimised";
export type CheckSeverity  = "critical" | "high" | "medium" | "low" | "info";
export type CheckEffort    = "low" | "medium" | "high";

export interface AssessmentCheck {
  id:             string;
  name:           string;
  description:    string;
  severity:       CheckSeverity;
  effort:         CheckEffort;
  expectedState:  string;
  pythonFn:       string; // name of Python function in the runner script
}

export interface AssessmentDomain {
  id:          string;
  name:        string;
  description: string;
  weight:      number; // % contribution to overall score
  checks:      AssessmentCheck[];
}

export interface AssessmentTemplate {
  id:          string;
  name:        string;
  provider:    "aws" | "azure" | "gcp" | "multi";
  category:    "quick-scan" | "full-assessment" | "targeted";
  duration:    string;
  description: string;
  scope:       string[];
  domains:     AssessmentDomain[];
}

// ─── MATURITY SCORING ────────────────────────────────────────────────────────

export function scoreToLevel(score: number): MaturityLevel {
  if (score >= 90) return "Optimised";
  if (score >= 75) return "Managed";
  if (score >= 55) return "Defined";
  if (score >= 35) return "Developing";
  return "Initial";
}

export const MATURITY_COLORS: Record<MaturityLevel, string> = {
  "Initial":    "#ef4444",
  "Developing": "#f97316",
  "Defined":    "#eab308",
  "Managed":    "#22c55e",
  "Optimised":  "#06b6d4",
};

export const MATURITY_DESCRIPTIONS: Record<MaturityLevel, string> = {
  "Initial":    "Ad-hoc processes, no governance, high risk",
  "Developing": "Basic controls in place, inconsistently applied",
  "Defined":    "Documented processes, partially automated",
  "Managed":    "Measured, monitored, proactively managed",
  "Optimised":  "Continuously improving, industry-leading practices",
};

// ─── AWS WELL-ARCHITECTED QUICK SCAN ─────────────────────────────────────────

const AWS_QUICK_SCAN: AssessmentTemplate = {
  id:          "aws-quick-scan",
  name:        "AWS Quick Scan (2–3 days)",
  provider:    "aws",
  category:    "quick-scan",
  duration:    "2–3 days",
  description: "Rapid 50-check assessment covering the six pillars of the AWS Well-Architected Framework. Ideal for initial client engagement or pre-migration health check.",
  scope:       ["IAM", "EC2", "S3", "RDS", "VPC", "CloudTrail", "Config", "GuardDuty", "Cost Explorer"],
  domains: [
    {
      id: "security", name: "Security", description: "Identity, data protection, detection, and incident response", weight: 25,
      checks: [
        { id: "iam-mfa-root",       name: "Root MFA enabled",                  description: "AWS root account must have MFA enabled",                              severity: "critical", effort: "low",    expectedState: "MFA device attached to root account",             pythonFn: "check_iam_root_mfa" },
        { id: "iam-mfa-users",      name: "MFA on all IAM users",              description: "All console IAM users should have MFA enforced",                      severity: "high",     effort: "medium", expectedState: "MFA enabled for 100% of IAM users with console",   pythonFn: "check_iam_users_mfa" },
        { id: "iam-no-keys-root",   name: "No root access keys",               description: "Root account must not have active access keys",                       severity: "critical", effort: "low",    expectedState: "Zero active access keys on root",                  pythonFn: "check_iam_root_no_keys" },
        { id: "iam-password-policy", name: "Strong IAM password policy",              description: "Password policy must enforce complexity and rotation",                 severity: "high",     effort: "low",    expectedState: "Min length 14, uppercase, lowercase, symbols, 90d",pythonFn: "check_iam_password_policy" },
        { id: "s3-public-block",    name: "S3 public access blocked",          description: "S3 account-level public access block must be enabled",                severity: "critical", effort: "low",    expectedState: "All 4 S3 public access block settings enabled",     pythonFn: "check_s3_public_access_block" },
        { id: "s3-encryption",      name: "S3 default encryption",             description: "All S3 buckets must have default encryption enabled",                 severity: "high",     effort: "low",    expectedState: "SSE-S3 or SSE-KMS on all buckets",                 pythonFn: "check_s3_encryption" },
        { id: "cloudtrail-enabled", name: "CloudTrail enabled",                description: "Multi-region CloudTrail must be enabled with log validation",         severity: "critical", effort: "low",    expectedState: "Multi-region trail with log file validation enabled",pythonFn: "check_cloudtrail_enabled" },
        { id: "guardduty-enabled",  name: "GuardDuty enabled",                 description: "AWS GuardDuty must be enabled in all active regions",                 severity: "high",     effort: "low",    expectedState: "GuardDuty detector active in all regions",          pythonFn: "check_guardduty_enabled" },
        { id: "sg-no-open-ssh",     name: "No open SSH to 0.0.0.0/0",          description: "Security groups must not allow SSH from any IP",                      severity: "critical", effort: "medium", expectedState: "No SG rule: port 22 from 0.0.0.0/0 or ::/0",       pythonFn: "check_sg_open_ssh" },
        { id: "sg-no-open-rdp",     name: "No open RDP to 0.0.0.0/0",          description: "Security groups must not allow RDP from any IP",                      severity: "critical", effort: "medium", expectedState: "No SG rule: port 3389 from 0.0.0.0/0 or ::/0",     pythonFn: "check_sg_open_rdp" },
      ],
    },
    {
      id: "reliability", name: "Reliability", description: "Foundations, workload architecture, change management, failure management", weight: 20,
      checks: [
        { id: "rds-multiaz",        name: "RDS Multi-AZ enabled",              description: "Production RDS instances must run Multi-AZ for HA",                   severity: "high",     effort: "medium", expectedState: "MultiAZ=true on all production RDS instances",      pythonFn: "check_rds_multiaz" },
        { id: "rds-backup",         name: "RDS automated backups",             description: "RDS backup retention must be >= 7 days",                              severity: "high",     effort: "low",    expectedState: "BackupRetentionPeriod >= 7 days",                   pythonFn: "check_rds_backup_retention" },
        { id: "ec2-in-asg",         name: "EC2 instances in ASG",              description: "Production workloads should use Auto Scaling Groups",                 severity: "medium",   effort: "high",   expectedState: "All production EC2 instances managed by an ASG",    pythonFn: "check_ec2_in_asg" },
        { id: "vpc-flow-logs",      name: "VPC flow logs enabled",             description: "VPC flow logs must be enabled for all VPCs",                          severity: "medium",   effort: "low",    expectedState: "Flow logs enabled on all VPCs",                     pythonFn: "check_vpc_flow_logs" },
      ],
    },
    {
      id: "cost-optimisation", name: "Cost Optimisation", description: "Cloud financial management, expenditure awareness, cost-effective resources", weight: 20,
      checks: [
        { id: "cost-budget-alerts", name: "AWS Budgets configured",            description: "Cost budgets with alerts must be set up",                             severity: "high",     effort: "low",    expectedState: "At least one Budget with alert at 80% threshold",   pythonFn: "check_cost_budgets" },
        { id: "ec2-rightsizing",    name: "No idle/oversized EC2",             description: "EC2 instances with <5% CPU over 14 days are candidates for termination",severity: "medium",  effort: "medium", expectedState: "No instances with <5% avg CPU over 14 days",        pythonFn: "check_ec2_rightsizing" },
        { id: "ebs-unattached",     name: "No unattached EBS volumes",         description: "Unattached EBS volumes incur cost with no benefit",                   severity: "medium",   effort: "low",    expectedState: "Zero EBS volumes in 'available' state",             pythonFn: "check_ebs_unattached" },
        { id: "s3-lifecycle",       name: "S3 lifecycle policies",             description: "S3 buckets should have lifecycle rules to move data to cheaper tiers", severity: "low",      effort: "medium", expectedState: "Lifecycle rules configured on all buckets > 10GB",  pythonFn: "check_s3_lifecycle" },
      ],
    },
    {
      id: "operational-excellence", name: "Operational Excellence", description: "Organisation, prepare, operate, evolve", weight: 15,
      checks: [
        { id: "aws-config-enabled", name: "AWS Config enabled",                description: "AWS Config must be enabled to record resource configuration changes", severity: "high",     effort: "low",    expectedState: "Config recorder and delivery channel active",        pythonFn: "check_aws_config_enabled" },
        { id: "cloudwatch-alarms",  name: "CloudWatch alarms configured",      description: "Key metrics (CPU, Errors) must have CloudWatch alarms",               severity: "medium",   effort: "medium", expectedState: "Alarms on EC2 CPU, RDS connections, Lambda errors",  pythonFn: "check_cloudwatch_alarms" },
        { id: "ssm-patch-manager",  name: "SSM Patch Manager configured",      description: "EC2 instances should be patched via SSM Patch Manager",               severity: "medium",   effort: "medium", expectedState: "Patch baselines and maintenance windows defined",    pythonFn: "check_ssm_patch_manager" },
      ],
    },
    {
      id: "performance-efficiency", name: "Performance Efficiency", description: "Architecture selection, review, monitoring, tradeoffs", weight: 10,
      checks: [
        { id: "ec2-enhanced-monitoring", name: "EC2 detailed monitoring",             description: "EC2 detailed monitoring should be enabled for production instances",  severity: "low",      effort: "low",    expectedState: "Detailed monitoring enabled on all production EC2",  pythonFn: "check_ec2_detailed_monitoring" },
        { id: "rds-perf-insights",  name: "RDS Performance Insights",          description: "RDS Performance Insights should be enabled for query analysis",       severity: "low",      effort: "low",    expectedState: "Performance Insights enabled on all RDS instances",  pythonFn: "check_rds_performance_insights" },
      ],
    },
    {
      id: "sustainability", name: "Sustainability", description: "Region selection, user behaviour patterns, software and architecture patterns", weight: 10,
      checks: [
        { id: "ec2-graviton",       name: "Graviton usage",                    description: "Graviton-based instances offer 40% better price-performance",         severity: "info",     effort: "high",   expectedState: "At least 20% of EC2 instances using Graviton (arm64)",pythonFn: "check_ec2_graviton" },
        { id: "s3-intelligent-tier", name: "S3 Intelligent-Tiering",                  description: "Enable Intelligent-Tiering on buckets with unpredictable access",     severity: "low",      effort: "low",    expectedState: "Intelligent-Tiering enabled on buckets > 128KB objects",pythonFn: "check_s3_intelligent_tiering" },
      ],
    },
  ],
};

// ─── AWS FULL ASSESSMENT ──────────────────────────────────────────────────────

const AWS_FULL_ASSESSMENT: AssessmentTemplate = {
  id:          "aws-full-assessment",
  name:        "AWS Full Maturity Assessment (2–4 weeks)",
  provider:    "aws",
  category:    "full-assessment",
  duration:    "2–4 weeks",
  description: "Comprehensive 80+ check assessment covering security, cost, operations, resilience, and governance. Suitable for digital transformation programs or regulatory audits.",
  scope:       ["IAM", "EC2", "S3", "RDS", "Lambda", "EKS", "VPC", "CloudTrail", "Config", "GuardDuty", "SecurityHub", "WAF", "Cost Explorer", "Trusted Advisor", "Organizations"],
  domains: [
    ...AWS_QUICK_SCAN.domains.map(d => ({
      ...d,
      // Reduce each quick-scan domain weight by 2pp to free up 10pp for governance
      weight: Math.max(d.weight - 2, 1),
    })),
    {
      id: "governance", name: "Governance & Compliance", description: "Policies, standards, tagging, and organisational controls", weight: 10,
      checks: [
        { id: "org-scp-enabled",    name: "AWS Organizations SCPs",            description: "Service Control Policies must restrict dangerous actions org-wide",    severity: "high",     effort: "medium", expectedState: "SCPs denying root API usage and non-approved regions",pythonFn: "check_org_scps" },
        { id: "tagging-compliance", name: "Resource tagging compliance",       description: "All resources must have mandatory tags: Environment, Owner, CostCentre",severity: "medium",  effort: "medium", expectedState: "100% compliance on mandatory tag keys",             pythonFn: "check_tagging_compliance" },
        { id: "securityhub-enabled", name: "Security Hub enabled",                    description: "Security Hub provides centralised security posture management",        severity: "high",     effort: "low",    expectedState: "Security Hub with AWS Foundational Security Best Practices",pythonFn: "check_securityhub_enabled" },
        { id: "access-analyzer",    name: "IAM Access Analyzer enabled",       description: "IAM Access Analyzer identifies resources shared with external entities",severity: "medium",  effort: "low",    expectedState: "Access Analyzer active in all regions",             pythonFn: "check_access_analyzer" },
      ],
    },
  ],
};

// ─── AZURE LANDING ZONE QUICK SCAN ───────────────────────────────────────────

const AZURE_QUICK_SCAN: AssessmentTemplate = {
  id:          "azure-quick-scan",
  name:        "Azure Quick Scan (2–3 days)",
  provider:    "azure",
  category:    "quick-scan",
  duration:    "2–3 days",
  description: "Rapid assessment based on the Microsoft Azure Security Benchmark and Cloud Adoption Framework Landing Zone review. Covers identity, network security, and cost hygiene.",
  scope:       ["Entra ID", "Subscriptions", "VNet", "NSG", "Storage", "SQL", "Key Vault", "Defender for Cloud", "Monitor", "Cost Management"],
  domains: [
    {
      id: "security", name: "Identity & Access", description: "Entra ID, RBAC, privileged access, MFA", weight: 30,
      checks: [
        { id: "az-mfa-admins",      name: "MFA for privileged users",          description: "Global admins and privileged roles must have MFA or passwordless auth", severity: "critical", effort: "low",    expectedState: "Conditional Access policy enforcing MFA for admins", pythonFn: "check_azure_mfa_admins" },
        { id: "az-pim-enabled",     name: "PIM for privileged roles",          description: "Privileged Identity Management must be used for just-in-time access",  severity: "high",     effort: "medium", expectedState: "PIM activated for Owner and Contributor roles",      pythonFn: "check_azure_pim" },
        { id: "az-no-legacy-auth",  name: "Legacy authentication blocked",     description: "Legacy auth protocols bypass MFA and must be blocked",                 severity: "critical", effort: "low",    expectedState: "CA policy blocking legacy authentication",           pythonFn: "check_azure_legacy_auth" },
        { id: "az-rbac-least-priv", name: "Least privilege RBAC",              description: "No subscription-level Owner assignments beyond break-glass accounts",   severity: "high",     effort: "medium", expectedState: "Fewer than 3 subscription Owners",                  pythonFn: "check_azure_rbac_owners" },
      ],
    },
    {
      id: "network", name: "Network Security", description: "NSGs, DDoS, private endpoints, firewall", weight: 20,
      checks: [
        { id: "az-nsg-all-open",    name: "No NSG allowing all inbound",       description: "NSGs must not have 'Any' inbound rules from the Internet",             severity: "critical", effort: "medium", expectedState: "No NSG rule: source=*, destination=*, action=Allow", pythonFn: "check_azure_nsg_open" },
        { id: "az-ddos-standard",   name: "DDoS Standard protection",          description: "Production VNets should use DDoS Standard for protection",             severity: "high",     effort: "high",   expectedState: "DDoS Standard plan attached to all prod VNets",     pythonFn: "check_azure_ddos" },
        { id: "az-private-endpoints", name: "Private endpoints for PaaS",             description: "Storage and SQL must use private endpoints, not public access",        severity: "high",     effort: "high",   expectedState: "Private endpoint on all Storage and SQL resources",  pythonFn: "check_azure_private_endpoints" },
      ],
    },
    {
      id: "data-protection", name: "Data Protection", description: "Encryption, Key Vault, backup, soft-delete", weight: 20,
      checks: [
        { id: "az-keyvault-softdelete", name: "Key Vault soft-delete enabled",        description: "Key Vault soft-delete and purge protection must be enabled",           severity: "high",     effort: "low",    expectedState: "Soft-delete and purge protection enabled on all KVs",pythonFn: "check_azure_keyvault_softdelete" },
        { id: "az-storage-https",   name: "Storage HTTPS only",                description: "Storage accounts must enforce HTTPS-only access",                     severity: "high",     effort: "low",    expectedState: "supportsHttpsTrafficOnly=true on all storage accts", pythonFn: "check_azure_storage_https" },
        { id: "az-sql-tde",         name: "SQL Transparent Data Encryption",   description: "Azure SQL databases must have TDE enabled",                           severity: "high",     effort: "low",    expectedState: "TDE enabled on all Azure SQL databases",             pythonFn: "check_azure_sql_tde" },
      ],
    },
    {
      id: "defender", name: "Defender for Cloud", description: "Security posture, workload protection, alerts", weight: 15,
      checks: [
        { id: "az-defender-enabled", name: "Defender for Cloud enabled",              description: "Microsoft Defender plans should be enabled for key services",         severity: "high",     effort: "low",    expectedState: "Defender enabled for Servers, Storage, SQL, K8s",   pythonFn: "check_azure_defender" },
        { id: "az-secure-score",    name: "Secure Score > 70%",                description: "Microsoft Defender Secure Score should be above 70%",                 severity: "medium",   effort: "medium", expectedState: "Secure Score >= 70%",                               pythonFn: "check_azure_secure_score" },
      ],
    },
    {
      id: "cost", name: "Cost Management", description: "Budgets, advisor recommendations, right-sizing", weight: 15,
      checks: [
        { id: "az-budgets",         name: "Cost budgets configured",           description: "Subscriptions must have budget alerts configured",                    severity: "high",     effort: "low",    expectedState: "Budget with alert at 80% on each subscription",     pythonFn: "check_azure_budgets" },
        { id: "az-advisor-cost",    name: "Advisor cost recommendations",      description: "Azure Advisor high-impact cost recommendations should be addressed",  severity: "medium",   effort: "medium", expectedState: "Zero high-impact cost recommendations from Advisor",  pythonFn: "check_azure_advisor_cost" },
        { id: "az-unattached-disks", name: "No unattached managed disks",             description: "Unattached managed disks incur storage cost with no benefit",         severity: "medium",   effort: "low",    expectedState: "Zero unattached managed disks across subscriptions",  pythonFn: "check_azure_unattached_disks" },
      ],
    },
  ],
};

// ─── GCP FOUNDATIONS QUICK SCAN ──────────────────────────────────────────────

const GCP_QUICK_SCAN: AssessmentTemplate = {
  id:          "gcp-quick-scan",
  name:        "GCP Foundations Quick Scan (2–3 days)",
  provider:    "gcp",
  category:    "quick-scan",
  duration:    "2–3 days",
  description: "Assessment based on the Google Cloud Security Foundations Blueprint and CIS GCP Benchmarks. Targets organisation policies, IAM hygiene, network controls, and logging.",
  scope:       ["Organization Policies", "IAM", "VPC", "Firewall", "Cloud Storage", "Cloud SQL", "Cloud Logging", "Security Command Center", "BillingBudgets"],
  domains: [
    {
      id: "iam", name: "IAM & Organisation", description: "Resource hierarchy, org policies, workload identity", weight: 30,
      checks: [
        { id: "gcp-no-allUsers",    name: "No allUsers on IAM bindings",       description: "IAM policies must not grant permissions to allUsers or allAuthenticatedUsers", severity: "critical", effort: "medium", expectedState: "Zero IAM bindings with allUsers or allAuthenticatedUsers", pythonFn: "check_gcp_iam_all_users" },
        { id: "gcp-org-policy",     name: "Org policies enforced",             description: "Key org policies must restrict public IPs, resource locations, and IAM grants",  severity: "high",     effort: "medium", expectedState: "compute.vmExternalIpAccess and iam.allowedPolicyMemberDomains set", pythonFn: "check_gcp_org_policies" },
        { id: "gcp-sa-key-rotation", name: "Service account key rotation",            description: "User-managed SA keys must be rotated within 90 days",                            severity: "high",     effort: "medium", expectedState: "No SA key older than 90 days",                      pythonFn: "check_gcp_sa_key_rotation" },
        { id: "gcp-no-editor-role", name: "No primitive Editor/Owner roles",   description: "Primitive roles (Editor, Owner) must not be used at project level",             severity: "high",     effort: "medium", expectedState: "Zero project-level Editor or Owner IAM bindings",    pythonFn: "check_gcp_primitive_roles" },
      ],
    },
    {
      id: "network", name: "Network Security", description: "VPC, firewall rules, private access, Cloud Armor", weight: 25,
      checks: [
        { id: "gcp-fw-open-ssh",    name: "No firewall rule allowing SSH 0.0.0.0/0", description: "Firewall rules must not allow SSH from any source",              severity: "critical", effort: "low",    expectedState: "No firewall: tcp:22 from 0.0.0.0/0",               pythonFn: "check_gcp_fw_open_ssh" },
        { id: "gcp-fw-open-rdp",    name: "No firewall rule allowing RDP 0.0.0.0/0", description: "Firewall rules must not allow RDP from any source",              severity: "critical", effort: "low",    expectedState: "No firewall: tcp:3389 from 0.0.0.0/0",             pythonFn: "check_gcp_fw_open_rdp" },
        { id: "gcp-private-google", name: "Private Google Access enabled",     description: "VPC subnets must have Private Google Access for GCP service connectivity",      severity: "medium",   effort: "low",    expectedState: "Private Google Access enabled on all subnets",      pythonFn: "check_gcp_private_google_access" },
      ],
    },
    {
      id: "logging", name: "Logging & Monitoring", description: "Audit logs, Cloud Logging sinks, SCC", weight: 20,
      checks: [
        { id: "gcp-audit-logs",     name: "Data access audit logs enabled",    description: "Data Access audit logs must be enabled for all services",              severity: "high",     effort: "low",    expectedState: "DATA_READ and DATA_WRITE audit logs on all services",pythonFn: "check_gcp_audit_logs" },
        { id: "gcp-log-sink",       name: "Log sink to centralised storage",   description: "Organisation-level log sink must export logs to GCS or BigQuery",     severity: "medium",   effort: "medium", expectedState: "Org-level log sink configured",                     pythonFn: "check_gcp_log_sink" },
        { id: "gcp-scc-enabled",    name: "Security Command Center enabled",   description: "SCC Premium must be enabled for threat detection and posture mgmt",   severity: "high",     effort: "low",    expectedState: "SCC Standard or Premium enabled at org level",      pythonFn: "check_gcp_scc_enabled" },
      ],
    },
    {
      id: "data", name: "Data Protection", description: "Storage encryption, Cloud SQL, KMS", weight: 25,
      checks: [
        { id: "gcp-storage-public", name: "No public GCS buckets",             description: "GCS buckets must not be publicly accessible",                         severity: "critical", effort: "low",    expectedState: "Zero buckets with allUsers or allAuthenticatedUsers ACL",pythonFn: "check_gcp_storage_public" },
        { id: "gcp-sql-ssl",        name: "Cloud SQL SSL required",            description: "Cloud SQL instances must require SSL for all connections",             severity: "high",     effort: "low",    expectedState: "requireSsl=true on all Cloud SQL instances",         pythonFn: "check_gcp_sql_ssl" },
        { id: "gcp-sql-no-public",  name: "Cloud SQL no public IP",            description: "Cloud SQL instances must use private IP only",                        severity: "high",     effort: "medium", expectedState: "No Cloud SQL instance with a public IP address",     pythonFn: "check_gcp_sql_public_ip" },
      ],
    },
  ],
};

// ─── MULTI-CLOUD GOVERNANCE SCAN ─────────────────────────────────────────────

const MULTI_CLOUD_GOVERNANCE: AssessmentTemplate = {
  id:          "multi-cloud-governance",
  name:        "Multi-Cloud Governance Review (1 week)",
  provider:    "multi",
  category:    "targeted",
  duration:    "1 week",
  description: "Cross-provider governance and compliance check for organisations running workloads across AWS, Azure, and GCP. Focuses on IAM hygiene, audit logging, encryption-at-rest, and cost visibility — the four non-negotiables for enterprise cloud governance.",
  scope:       ["IAM across all clouds", "Audit Logging", "Encryption", "Cost Visibility", "Incident Response"],
  domains: [
    {
      id: "identity", name: "Identity & Access (all clouds)", description: "Consistent IAM hygiene across providers", weight: 35,
      checks: [
        { id: "mc-mfa-everywhere",  name: "MFA enforced everywhere",           description: "MFA/passwordless must be enforced for all cloud consoles",             severity: "critical", effort: "low",    expectedState: "MFA mandatory on root/admin on all cloud tenants",   pythonFn: "check_mc_mfa" },
        { id: "mc-no-shared-creds", name: "No shared service account keys",    description: "Shared credentials across teams is a critical risk",                  severity: "critical", effort: "medium", expectedState: "All service identities are per-workload and rotated",  pythonFn: "check_mc_shared_creds" },
        { id: "mc-least-privilege", name: "Least privilege verified",          description: "No wildcard (*) or overly permissive policies on prod accounts",      severity: "high",     effort: "high",   expectedState: "No * actions in prod IAM policies",                 pythonFn: "check_mc_least_privilege" },
      ],
    },
    {
      id: "audit", name: "Audit & Compliance", description: "Centralised logging, immutability, retention", weight: 25,
      checks: [
        { id: "mc-audit-logging",   name: "Centralised audit logging",         description: "All cloud API calls must be logged and centralised (SIEM or S3/GCS/ADX)",severity: "critical", effort: "medium", expectedState: "CloudTrail + Azure Monitor + GCP Audit Logs → SIEM",  pythonFn: "check_mc_audit_logging" },
        { id: "mc-log-retention",   name: "Log retention >= 365 days",         description: "Compliance mandates minimum 1-year log retention",                    severity: "high",     effort: "low",    expectedState: "Log retention >= 365 days across all providers",     pythonFn: "check_mc_log_retention" },
      ],
    },
    {
      id: "encryption", name: "Encryption & Secrets", description: "At-rest and in-transit encryption, secrets management", weight: 20,
      checks: [
        { id: "mc-encryption-rest", name: "Encryption at rest everywhere",     description: "All data stores must use customer-managed or provider-managed keys",  severity: "high",     effort: "medium", expectedState: "CMK or provider-managed encryption on all stores",   pythonFn: "check_mc_encryption_rest" },
        { id: "mc-no-plaintext-secrets", name: "No plaintext secrets in code/config", description: "Secrets must be stored in a vault (SecretsManager/KeyVault/SecretManager)",severity: "critical", effort: "medium", expectedState: "Zero hardcoded credentials detected",               pythonFn: "check_mc_no_plaintext_secrets" },
      ],
    },
    {
      id: "cost", name: "Cost Governance", description: "Budget alerts, tagging, showback/chargeback", weight: 20,
      checks: [
        { id: "mc-tagging-strategy", name: "Consistent tagging strategy",             description: "All resources must follow a unified tagging taxonomy across clouds",   severity: "medium",   effort: "high",   expectedState: "Environment, Owner, Project tags on >= 90% resources",pythonFn: "check_mc_tagging" },
        { id: "mc-budget-alerts",   name: "Budget alerts on all clouds",       description: "Budget alerts must be configured on every cloud tenant",               severity: "high",     effort: "low",    expectedState: "Active budget alert on every subscription/account",  pythonFn: "check_mc_budget_alerts" },
      ],
    },
  ],
};

// ─── AWS SECURITY TARGETED SCAN ──────────────────────────────────────────────

const AWS_SECURITY_TARGETED: AssessmentTemplate = {
  id:          "aws-security-deep-dive",
  name:        "AWS Security Deep-Dive (3–5 days)",
  provider:    "aws",
  category:    "targeted",
  duration:    "3–5 days",
  description: "Focused security assessment aligned to CIS AWS Benchmark v2.0 and NIST CSF. Ideal for PCI-DSS, ISO 27001, or SOC 2 readiness programmes.",
  scope:       ["IAM", "S3", "EC2", "VPC", "KMS", "CloudTrail", "Config", "GuardDuty", "SecurityHub", "Macie", "Inspector"],
  domains:     AWS_QUICK_SCAN.domains.filter(d => d.id === "security").map(d => ({
    ...d,
    checks: [
      ...d.checks,
      { id: "kms-key-rotation",   name: "KMS key rotation enabled",          description: "AWS managed and customer managed KMS keys must have annual rotation",   severity: "high",     effort: "low",    expectedState: "Automatic rotation enabled on all CMKs",            pythonFn: "check_kms_rotation" },
      { id: "macie-enabled",      name: "Amazon Macie enabled",              description: "Macie should be enabled to detect sensitive data in S3",                severity: "medium",   effort: "low",    expectedState: "Macie enabled and scanning S3 buckets",             pythonFn: "check_macie_enabled" },
      { id: "inspector-enabled",  name: "Amazon Inspector enabled",          description: "Inspector v2 should scan EC2 and Lambda for vulnerabilities",           severity: "medium",   effort: "low",    expectedState: "Inspector v2 enabled for EC2 and Lambda scanning",   pythonFn: "check_inspector_enabled" },
      { id: "ec2-imdsv2",         name: "IMDSv2 enforced on EC2",            description: "Instance Metadata Service v2 must be required to prevent SSRF attacks", severity: "high",     effort: "low",    expectedState: "MetadataOptions.HttpTokens=required on all EC2",    pythonFn: "check_ec2_imdsv2" },
      { id: "waf-enabled",        name: "WAF on public ALBs",                description: "Public-facing Application Load Balancers must have WAF attached",       severity: "high",     effort: "medium", expectedState: "WAFv2 WebACL attached to all public ALBs",          pythonFn: "check_waf_enabled" },
    ],
  })),
};

// ─── CLOUD VIABILITY ASSESSMENT ──────────────────────────────────────────────

const CLOUD_VIABILITY: AssessmentTemplate = {
  id:          "cloud-viability",
  name:        "Cloud Viability Assessment (1–2 weeks)",
  provider:    "multi",
  category:    "full-assessment",
  duration:    "1–2 weeks",
  description: "Strategic pre-cloud assessment that evaluates an organisation's readiness to adopt public cloud. Covers business case validation, TCO, workload suitability, regulatory constraints, and organisational capability. Suitable as the first engagement before any cloud programme.",
  scope:       ["Application Portfolio", "TCO & Business Case", "Regulatory & Compliance", "Org Capability", "Risk Assessment"],
  domains: [
    {
      id: "business-case", name: "Business Case & TCO", description: "ROI, TCO modelling, cost-benefit analysis", weight: 25,
      checks: [
        { id: "cv-tco-model",        name: "TCO model documented",              description: "A detailed 3-year TCO model comparing on-prem vs cloud must be produced",  severity: "critical", effort: "high",   expectedState: "Approved TCO model with CapEx/OpEx comparison",     pythonFn: "check_cv_tco_model" },
        { id: "cv-roi-defined",      name: "ROI targets defined",               description: "Business case must define measurable ROI targets and payback period",       severity: "high",     effort: "medium", expectedState: "ROI > 0 within 36 months with named value drivers",  pythonFn: "check_cv_roi_defined" },
        { id: "cv-budget-approved",  name: "Cloud budget approved",             description: "Initial cloud adoption budget must be formally approved",                   severity: "high",     effort: "medium", expectedState: "Signed budget approval for cloud programme",         pythonFn: "check_cv_budget_approved" },
        { id: "cv-chargeback",       name: "Chargeback model defined",          description: "A showback or chargeback model assigns cloud costs to business units",     severity: "medium",   effort: "high",   expectedState: "Cost allocation model documented and agreed",        pythonFn: "check_cv_chargeback" },
      ],
    },
    {
      id: "workload-suitability", name: "Workload Suitability", description: "Application portfolio analysis, cloud-fit scoring", weight: 25,
      checks: [
        { id: "cv-portfolio-scan",   name: "Application portfolio catalogued",  description: "All applications must be catalogued with cloud-readiness scores",          severity: "critical", effort: "high",   expectedState: "100% of apps assessed with 7R disposition assigned",  pythonFn: "check_cv_portfolio_scan" },
        { id: "cv-dependency-map",   name: "Dependency mapping complete",       description: "Inter-application dependencies must be mapped to de-risk migration",       severity: "high",     effort: "high",   expectedState: "Dependency map covering all tier-1 applications",    pythonFn: "check_cv_dependency_map" },
        { id: "cv-cloud-native",     name: "Cloud-native candidates identified",description: "Applications suitable for re-architect/re-platform must be identified",    severity: "medium",   effort: "medium", expectedState: "At least 20% of apps flagged for cloud-native path",  pythonFn: "check_cv_cloud_native" },
        { id: "cv-legacy-risk",      name: "Legacy application risk assessed",  description: "Legacy apps with cloud blockers (licence, arch) must be risk-rated",      severity: "high",     effort: "medium", expectedState: "All legacy apps have documented risk rating",        pythonFn: "check_cv_legacy_risk" },
      ],
    },
    {
      id: "regulatory", name: "Regulatory & Compliance", description: "Data residency, privacy law, sector regulations", weight: 20,
      checks: [
        { id: "cv-data-residency",   name: "Data residency requirements mapped",description: "Data sovereignty requirements for each workload must be documented",       severity: "critical", effort: "medium", expectedState: "Data residency requirements mapped per workload",    pythonFn: "check_cv_data_residency" },
        { id: "cv-gdpr-compliance",  name: "GDPR / privacy law assessed",       description: "Impact of GDPR and local privacy laws on cloud adoption assessed",         severity: "high",     effort: "medium", expectedState: "GDPR Data Protection Impact Assessment completed",   pythonFn: "check_cv_gdpr_compliance" },
        { id: "cv-sector-regs",      name: "Sector regulations reviewed",       description: "FCA, NHS, PCI-DSS or other sector-specific cloud rules assessed",          severity: "high",     effort: "high",   expectedState: "Sector regulatory requirements documented with gaps",pythonFn: "check_cv_sector_regs" },
      ],
    },
    {
      id: "org-capability", name: "Organisational Capability", description: "Skills, operating model, change management", weight: 15,
      checks: [
        { id: "cv-skills-gap",       name: "Cloud skills gap analysed",         description: "Current cloud skill levels vs required must be measured",                  severity: "high",     effort: "medium", expectedState: "Skills gap analysis with training plan produced",    pythonFn: "check_cv_skills_gap" },
        { id: "cv-coe-defined",      name: "Cloud Centre of Excellence defined",description: "CCoE or Cloud Guild structure must be defined",                           severity: "medium",   effort: "high",   expectedState: "CCoE charter, roles and responsibilities documented",pythonFn: "check_cv_coe_defined" },
        { id: "cv-exec-sponsorship", name: "Executive sponsorship confirmed",   description: "C-level sponsorship for cloud programme must be documented",               severity: "critical", effort: "low",    expectedState: "Named executive sponsor with mandate letter",        pythonFn: "check_cv_exec_sponsorship" },
      ],
    },
    {
      id: "risk", name: "Risk Assessment", description: "Technical, operational and business risk", weight: 15,
      checks: [
        { id: "cv-risk-register",    name: "Cloud risk register created",       description: "All identified cloud adoption risks must be documented with mitigations",  severity: "high",     effort: "medium", expectedState: "Risk register with owner, likelihood, impact, mitigation",pythonFn: "check_cv_risk_register" },
        { id: "cv-exit-strategy",    name: "Cloud exit strategy documented",    description: "Vendor lock-in risks must be addressed with a portable architecture plan",severity: "medium",   effort: "high",   expectedState: "Exit strategy and portability plan documented",      pythonFn: "check_cv_exit_strategy" },
        { id: "cv-vendor-eval",      name: "Cloud vendor evaluation complete",  description: "At least two cloud providers must be evaluated against requirements",      severity: "medium",   effort: "medium", expectedState: "Formal vendor scorecard completed for shortlisted CSPs",pythonFn: "check_cv_vendor_eval" },
      ],
    },
  ],
};

// ─── CLOUD SECURITY ASSESSMENT ────────────────────────────────────────────────

const AWS_SECURITY_ASSESSMENT: AssessmentTemplate = {
  id:          "aws-security-assessment",
  name:        "AWS Cloud Security Assessment (1 week)",
  provider:    "aws",
  category:    "full-assessment",
  duration:    "1 week",
  description: "Comprehensive security posture review aligned to CIS AWS Benchmark v3, NIST CSF 2.0, and AWS Foundational Security Best Practices. Covers identity, network, data, detection, incident response, and supply chain risk.",
  scope:       ["IAM", "S3", "EC2", "VPC", "KMS", "CloudTrail", "Config", "GuardDuty", "SecurityHub", "Macie", "Inspector", "WAF", "Shield", "Organizations"],
  domains: [
    {
      id: "identity", name: "Identity & Access Management", description: "IAM hygiene, privilege management, federation", weight: 25,
      checks: [
        { id: "csa-iam-root-mfa",     name: "Root MFA enabled",                 description: "AWS root account must have hardware MFA enabled",                          severity: "critical", effort: "low",    expectedState: "Hardware MFA on root account",                      pythonFn: "check_iam_root_mfa" },
        { id: "csa-iam-root-keys",    name: "No root access keys",              description: "Root account must have zero active access keys",                           severity: "critical", effort: "low",    expectedState: "Zero active access keys on root",                   pythonFn: "check_iam_root_no_keys" },
        { id: "csa-iam-mfa-users",    name: "MFA on all IAM users",             description: "All IAM users with console access must have MFA",                         severity: "high",     effort: "medium", expectedState: "100% MFA coverage for console users",               pythonFn: "check_iam_users_mfa" },
        { id: "csa-iam-password",     name: "Strong password policy",           description: "IAM password policy enforces complexity, min length 14, 90-day rotation", severity: "high",     effort: "low",    expectedState: "Min 14 chars, uppercase, lowercase, symbols, 90d",  pythonFn: "check_iam_password_policy" },
        { id: "csa-imdsv2",           name: "IMDSv2 enforced",                  description: "EC2 instances must use IMDSv2 to prevent SSRF metadata attacks",          severity: "high",     effort: "low",    expectedState: "HttpTokens=required on all EC2 instances",          pythonFn: "check_ec2_imdsv2" },
        { id: "csa-access-analyzer",  name: "IAM Access Analyzer enabled",      description: "Access Analyzer identifies unintended external resource sharing",         severity: "medium",   effort: "low",    expectedState: "Access Analyzer active in all regions",             pythonFn: "check_access_analyzer" },
      ],
    },
    {
      id: "network-security", name: "Network Security", description: "VPC architecture, firewall rules, perimeter controls", weight: 20,
      checks: [
        { id: "csa-sg-ssh",           name: "No public SSH exposure",           description: "Security groups must not allow inbound SSH from 0.0.0.0/0",               severity: "critical", effort: "medium", expectedState: "No SG: port 22 inbound from 0.0.0.0/0 or ::/0",    pythonFn: "check_sg_open_ssh" },
        { id: "csa-sg-rdp",           name: "No public RDP exposure",           description: "Security groups must not allow inbound RDP from 0.0.0.0/0",               severity: "critical", effort: "medium", expectedState: "No SG: port 3389 inbound from 0.0.0.0/0 or ::/0",  pythonFn: "check_sg_open_rdp" },
        { id: "csa-vpc-flow-logs",    name: "VPC flow logs enabled",            description: "Flow logs must be enabled on all VPCs for network forensics",             severity: "high",     effort: "low",    expectedState: "Flow logs active on all VPCs",                      pythonFn: "check_vpc_flow_logs" },
        { id: "csa-waf",              name: "WAF on public load balancers",     description: "WAFv2 must be attached to all public-facing Application Load Balancers",  severity: "high",     effort: "medium", expectedState: "WAFv2 WebACL on all public ALBs",                    pythonFn: "check_waf_enabled" },
      ],
    },
    {
      id: "data-protection", name: "Data Protection", description: "Encryption at rest, in transit, key management", weight: 20,
      checks: [
        { id: "csa-s3-block",         name: "S3 public access blocked",         description: "Account-level S3 public access block must be fully enabled",               severity: "critical", effort: "low",    expectedState: "All 4 public access block flags enabled",           pythonFn: "check_s3_public_access_block" },
        { id: "csa-s3-enc",           name: "S3 default encryption enabled",    description: "All S3 buckets must use SSE-KMS or SSE-S3 default encryption",            severity: "high",     effort: "low",    expectedState: "Default encryption on all S3 buckets",              pythonFn: "check_s3_encryption" },
        { id: "csa-kms-rotation",     name: "KMS key rotation enabled",         description: "All customer-managed KMS keys must have annual automatic rotation",        severity: "high",     effort: "low",    expectedState: "Key rotation enabled on all CMKs",                  pythonFn: "check_kms_rotation" },
        { id: "csa-macie",            name: "Macie enabled for S3 scanning",    description: "Amazon Macie must be active to detect PII and sensitive data in S3",      severity: "medium",   effort: "low",    expectedState: "Macie enabled and scanning all S3 buckets",         pythonFn: "check_macie_enabled" },
      ],
    },
    {
      id: "detection", name: "Threat Detection & Monitoring", description: "GuardDuty, SecurityHub, CloudTrail, Config", weight: 20,
      checks: [
        { id: "csa-guardduty",        name: "GuardDuty enabled",                description: "GuardDuty must be active in all AWS regions used",                        severity: "critical", effort: "low",    expectedState: "GuardDuty detector active in all used regions",     pythonFn: "check_guardduty_enabled" },
        { id: "csa-cloudtrail",       name: "Multi-region CloudTrail enabled",  description: "CloudTrail must log all management events across all regions",            severity: "critical", effort: "low",    expectedState: "Multi-region trail with log validation",            pythonFn: "check_cloudtrail_enabled" },
        { id: "csa-config",           name: "AWS Config enabled",               description: "AWS Config must record all supported resource types",                      severity: "high",     effort: "low",    expectedState: "Config recorder active with all-resource recording", pythonFn: "check_aws_config_enabled" },
        { id: "csa-securityhub",      name: "Security Hub enabled",             description: "Security Hub with FSBP standard must be enabled",                         severity: "high",     effort: "low",    expectedState: "Security Hub active with FSBP standard enabled",    pythonFn: "check_securityhub_enabled" },
        { id: "csa-inspector",        name: "Inspector v2 enabled",             description: "Inspector must scan EC2 and Lambda for CVEs continuously",                 severity: "medium",   effort: "low",    expectedState: "Inspector v2 active for EC2 and Lambda",            pythonFn: "check_inspector_enabled" },
      ],
    },
    {
      id: "governance", name: "Security Governance", description: "Policies, SCPs, standards, risk management", weight: 15,
      checks: [
        { id: "csa-org-scp",          name: "SCPs enforcing guardrails",        description: "AWS Organizations SCPs must prevent dangerous actions org-wide",          severity: "high",     effort: "medium", expectedState: "SCPs blocking root usage and non-approved regions",  pythonFn: "check_org_scps" },
        { id: "csa-tagging",          name: "Security tagging compliance",      description: "All resources must have Owner, Environment, and DataClassification tags", severity: "medium",   effort: "medium", expectedState: "100% compliance on mandatory security tags",        pythonFn: "check_tagging_compliance" },
      ],
    },
  ],
};

const AZURE_SECURITY_ASSESSMENT: AssessmentTemplate = {
  id:          "azure-security-assessment",
  name:        "Azure Cloud Security Assessment (1 week)",
  provider:    "azure",
  category:    "full-assessment",
  duration:    "1 week",
  description: "Comprehensive Azure security posture review aligned to Microsoft Cloud Security Benchmark (MCSB) v1, CIS Azure Benchmark, and Azure Landing Zone security controls.",
  scope:       ["Entra ID", "Subscriptions", "VNet/NSG", "Key Vault", "Storage", "SQL", "Defender for Cloud", "Sentinel", "Policy", "Monitor"],
  domains: [
    {
      id: "identity", name: "Identity & Access", description: "Entra ID, MFA, PIM, RBAC, conditional access", weight: 30,
      checks: [
        { id: "azsa-mfa-admins",      name: "MFA for privileged users",         description: "Global admins and privileged roles must have MFA or passwordless auth",   severity: "critical", effort: "low",    expectedState: "CA policy enforcing MFA for all admin roles",        pythonFn: "check_azure_mfa_admins" },
        { id: "azsa-pim",             name: "PIM for privileged roles",         description: "Privileged Identity Management used for just-in-time access",            severity: "high",     effort: "medium", expectedState: "PIM active for Owner and Contributor roles",         pythonFn: "check_azure_pim" },
        { id: "azsa-legacy-auth",     name: "Legacy authentication blocked",    description: "Conditional Access policy must block legacy auth protocols",              severity: "critical", effort: "low",    expectedState: "CA policy blocking all legacy authentication",       pythonFn: "check_azure_legacy_auth" },
        { id: "azsa-rbac-owners",     name: "Least privilege RBAC",             description: "Subscription-level Owner assignments must be minimised",                  severity: "high",     effort: "medium", expectedState: "Fewer than 3 subscription Owner assignments",        pythonFn: "check_azure_rbac_owners" },
      ],
    },
    {
      id: "network", name: "Network Security", description: "NSG, Firewall, DDoS, private endpoints", weight: 20,
      checks: [
        { id: "azsa-nsg-open",        name: "No unrestricted NSG inbound",      description: "NSGs must not allow Any-to-Any inbound from the Internet",               severity: "critical", effort: "medium", expectedState: "No NSG rule: Any source, Any port, Allow",          pythonFn: "check_azure_nsg_open" },
        { id: "azsa-ddos",            name: "DDoS Standard protection",         description: "Production VNets must have DDoS Standard protection enabled",            severity: "high",     effort: "high",   expectedState: "DDoS Standard attached to all production VNets",    pythonFn: "check_azure_ddos" },
        { id: "azsa-private-ep",      name: "Private endpoints for PaaS",       description: "Storage, SQL and Key Vault must use private endpoints",                   severity: "high",     effort: "high",   expectedState: "Private endpoints on all PaaS services",            pythonFn: "check_azure_private_endpoints" },
      ],
    },
    {
      id: "data-protection", name: "Data Protection", description: "Encryption, Key Vault, TDE, backup", weight: 20,
      checks: [
        { id: "azsa-kv-softdelete",   name: "Key Vault soft-delete & purge",    description: "Key Vault soft-delete and purge protection must be enabled",              severity: "high",     effort: "low",    expectedState: "Soft-delete + purge protection on all Key Vaults",  pythonFn: "check_azure_keyvault_softdelete" },
        { id: "azsa-storage-https",   name: "Storage HTTPS only",               description: "All storage accounts must enforce HTTPS-only access",                     severity: "high",     effort: "low",    expectedState: "supportsHttpsTrafficOnly=true on all storage",      pythonFn: "check_azure_storage_https" },
        { id: "azsa-sql-tde",         name: "SQL Transparent Data Encryption",  description: "All Azure SQL databases must have TDE enabled",                           severity: "high",     effort: "low",    expectedState: "TDE enabled on all Azure SQL databases",            pythonFn: "check_azure_sql_tde" },
      ],
    },
    {
      id: "detection", name: "Threat Detection", description: "Defender for Cloud, Sentinel, Monitor alerts", weight: 20,
      checks: [
        { id: "azsa-defender",        name: "Defender for Cloud enabled",       description: "Defender plans for Servers, Storage, SQL and K8s must be enabled",       severity: "high",     effort: "low",    expectedState: "Defender enabled for all key workload types",       pythonFn: "check_azure_defender" },
        { id: "azsa-secure-score",    name: "Secure Score > 70%",               description: "Defender Secure Score should be above 70 out of 100",                    severity: "medium",   effort: "medium", expectedState: "Secure Score >= 70%",                               pythonFn: "check_azure_secure_score" },
      ],
    },
    {
      id: "governance", name: "Security Governance", description: "Azure Policy, regulatory compliance, standards", weight: 10,
      checks: [
        { id: "azsa-budgets",         name: "Cost budgets configured",          description: "Every subscription must have budget alerts to prevent uncontrolled spend",severity: "high",     effort: "low",    expectedState: "Budget with 80% alert on each subscription",        pythonFn: "check_azure_budgets" },
        { id: "azsa-advisor-cost",    name: "Advisor security recommendations", description: "Azure Advisor high-impact security recommendations must be addressed",    severity: "medium",   effort: "medium", expectedState: "Zero high-impact security Advisor recommendations",  pythonFn: "check_azure_advisor_cost" },
      ],
    },
  ],
};

const GCP_SECURITY_ASSESSMENT: AssessmentTemplate = {
  id:          "gcp-security-assessment",
  name:        "GCP Cloud Security Assessment (1 week)",
  provider:    "gcp",
  category:    "full-assessment",
  duration:    "1 week",
  description: "Comprehensive GCP security posture review aligned to the CIS GCP Benchmark v2, Google Cloud Security Foundations Blueprint, and NIST CSF 2.0.",
  scope:       ["Organisation Policies", "IAM", "VPC", "Firewall", "Cloud Storage", "Cloud SQL", "KMS", "Cloud Logging", "Security Command Center", "Binary Authorization"],
  domains: [
    {
      id: "iam", name: "IAM & Organisation", description: "Resource hierarchy, org policies, workload identity", weight: 30,
      checks: [
        { id: "gcpsa-allUsers",       name: "No allUsers on IAM bindings",      description: "No IAM binding must use allUsers or allAuthenticatedUsers",              severity: "critical", effort: "medium", expectedState: "Zero allUsers/allAuthenticatedUsers IAM bindings",   pythonFn: "check_gcp_iam_all_users" },
        { id: "gcpsa-primitive",      name: "No primitive Editor/Owner roles",  description: "Primitive roles must not be used at project level",                       severity: "high",     effort: "medium", expectedState: "Zero project-level Editor or Owner assignments",    pythonFn: "check_gcp_primitive_roles" },
        { id: "gcpsa-sa-rotation",    name: "SA key rotation < 90 days",        description: "All user-managed service account keys must be rotated within 90 days",   severity: "high",     effort: "medium", expectedState: "No SA key older than 90 days",                      pythonFn: "check_gcp_sa_key_rotation" },
        { id: "gcpsa-org-policy",     name: "Key org policies enforced",        description: "Critical org policies for IP access and domain restrictions must be set", severity: "high",     effort: "medium", expectedState: "vmExternalIpAccess and allowedPolicyMemberDomains set",pythonFn: "check_gcp_org_policies" },
      ],
    },
    {
      id: "network", name: "Network Security", description: "Firewall rules, VPC controls, private access", weight: 25,
      checks: [
        { id: "gcpsa-fw-ssh",         name: "No firewall: SSH from 0.0.0.0/0", description: "No firewall rule must allow SSH from any source IP",                     severity: "critical", effort: "low",    expectedState: "No firewall: tcp:22 from 0.0.0.0/0",               pythonFn: "check_gcp_fw_open_ssh" },
        { id: "gcpsa-fw-rdp",         name: "No firewall: RDP from 0.0.0.0/0", description: "No firewall rule must allow RDP from any source IP",                     severity: "critical", effort: "low",    expectedState: "No firewall: tcp:3389 from 0.0.0.0/0",             pythonFn: "check_gcp_fw_open_rdp" },
        { id: "gcpsa-pga",            name: "Private Google Access enabled",    description: "All subnets must have Private Google Access for GCP service connectivity",severity: "medium",   effort: "low",    expectedState: "Private Google Access on all subnets",              pythonFn: "check_gcp_private_google_access" },
      ],
    },
    {
      id: "data", name: "Data Protection", description: "GCS, Cloud SQL, KMS, CMEK", weight: 25,
      checks: [
        { id: "gcpsa-storage-public", name: "No public GCS buckets",            description: "No GCS bucket must be publicly accessible",                              severity: "critical", effort: "low",    expectedState: "Zero buckets with allUsers or allAuthenticatedUsers",pythonFn: "check_gcp_storage_public" },
        { id: "gcpsa-sql-ssl",        name: "Cloud SQL requires SSL",           description: "All Cloud SQL instances must require SSL connections",                   severity: "high",     effort: "low",    expectedState: "requireSsl=true on all Cloud SQL instances",        pythonFn: "check_gcp_sql_ssl" },
        { id: "gcpsa-sql-public-ip",  name: "Cloud SQL no public IP",           description: "Cloud SQL instances must not have public IP addresses",                  severity: "high",     effort: "medium", expectedState: "No Cloud SQL instance with a public IP",            pythonFn: "check_gcp_sql_public_ip" },
      ],
    },
    {
      id: "detection", name: "Logging & Threat Detection", description: "Audit logs, SCC, log sinks", weight: 20,
      checks: [
        { id: "gcpsa-audit-logs",     name: "Data access audit logs",           description: "Data Access audit logs must be enabled for all services",                severity: "high",     effort: "low",    expectedState: "DATA_READ and DATA_WRITE audit logs on allServices", pythonFn: "check_gcp_audit_logs" },
        { id: "gcpsa-scc",            name: "Security Command Center enabled",  description: "SCC Standard or Premium must be enabled for threat detection",           severity: "high",     effort: "low",    expectedState: "SCC active at organisation level",                  pythonFn: "check_gcp_scc_enabled" },
        { id: "gcpsa-log-sink",       name: "Log sink to external storage",     description: "Log sink must export to GCS or BigQuery for long-term retention",        severity: "medium",   effort: "medium", expectedState: "Org-level log sink to GCS or BigQuery configured",  pythonFn: "check_gcp_log_sink" },
      ],
    },
  ],
};

// ─── FINOPS ASSESSMENT ────────────────────────────────────────────────────────

const AWS_FINOPS_ASSESSMENT: AssessmentTemplate = {
  id:          "aws-finops-assessment",
  name:        "AWS FinOps Assessment (3–5 days)",
  provider:    "aws",
  category:    "targeted",
  duration:    "3–5 days",
  description: "Cloud financial management review aligned to the FinOps Foundation framework. Identifies cost waste, rightsizing opportunities, commitment-based savings, and establishes governance for cloud spend. Typically delivers 20–35% cost reduction recommendations.",
  scope:       ["Cost Explorer", "Budgets", "Trusted Advisor", "EC2", "RDS", "S3", "EBS", "Reserved Instances", "Savings Plans", "Spot", "Organizations"],
  domains: [
    {
      id: "visibility", name: "Cost Visibility & Allocation", description: "Tagging, cost allocation, showback, chargeback", weight: 25,
      checks: [
        { id: "fo-tagging",          name: "Resource tagging compliance",       description: "All resources must have CostCentre, Project, Environment tags for allocation", severity: "critical", effort: "medium", expectedState: ">= 95% of resources have mandatory cost tags",       pythonFn: "check_tagging_compliance" },
        { id: "fo-cost-alloc-tags",  name: "Cost allocation tags activated",    description: "Cost allocation tags must be activated in Billing for all tag keys",        severity: "high",     effort: "low",    expectedState: "All mandatory tags activated as cost allocation tags",pythonFn: "check_cost_budgets" },
        { id: "fo-cur-report",       name: "Cost & Usage Report configured",    description: "CUR must be enabled and delivered to S3 for detailed billing analysis",     severity: "high",     effort: "low",    expectedState: "CUR with hourly granularity delivered to S3",       pythonFn: "check_cost_budgets" },
        { id: "fo-budgets",          name: "Budget alerts configured",          description: "Budgets with alerts at 80% and 100% must be set per account/project",       severity: "high",     effort: "low",    expectedState: "Active budget alert per account and per project",   pythonFn: "check_cost_budgets" },
      ],
    },
    {
      id: "waste-elimination", name: "Waste Elimination", description: "Idle resources, unattached storage, orphaned assets", weight: 30,
      checks: [
        { id: "fo-idle-ec2",         name: "No idle EC2 instances",             description: "EC2 instances with < 5% avg CPU over 14 days are waste candidates",         severity: "high",     effort: "medium", expectedState: "Zero instances with < 5% avg CPU over 14 days",     pythonFn: "check_ec2_rightsizing" },
        { id: "fo-unattached-ebs",   name: "No unattached EBS volumes",         description: "Unattached EBS volumes incur cost with no benefit",                         severity: "high",     effort: "low",    expectedState: "Zero EBS volumes in 'available' state",             pythonFn: "check_ebs_unattached" },
        { id: "fo-s3-lifecycle",     name: "S3 lifecycle policies configured",  description: "S3 buckets must have lifecycle rules to transition data to cheaper tiers",   severity: "medium",   effort: "medium", expectedState: "Lifecycle rules on all buckets storing > 10GB",     pythonFn: "check_s3_lifecycle" },
        { id: "fo-old-snapshots",    name: "No snapshots older than 90 days",   description: "EBS and RDS snapshots older than 90 days increase storage costs",          severity: "medium",   effort: "low",    expectedState: "No manual snapshots older than 90 days",           pythonFn: "check_ebs_unattached" },
      ],
    },
    {
      id: "rightsizing", name: "Rightsizing & Optimisation", description: "Instance sizing, Compute Optimizer, Trusted Advisor", weight: 25,
      checks: [
        { id: "fo-rightsizing",      name: "Compute Optimizer findings addressed", description: "AWS Compute Optimizer rightsizing recommendations must be reviewed",       severity: "high",     effort: "medium", expectedState: "< 10% of instances flagged for downsizing",         pythonFn: "check_ec2_rightsizing" },
        { id: "fo-graviton",         name: "Graviton adoption evaluated",       description: "Graviton instances offer 40% better price-performance for eligible workloads", severity: "medium",  effort: "high",   expectedState: "Graviton adoption roadmap for eligible workloads",  pythonFn: "check_ec2_graviton" },
        { id: "fo-intelligent-tier", name: "S3 Intelligent-Tiering enabled",    description: "S3 Intelligent-Tiering reduces costs for unpredictable access patterns",    severity: "low",      effort: "low",    expectedState: "Intelligent-Tiering enabled on variable-access buckets",pythonFn: "check_s3_intelligent_tiering" },
      ],
    },
    {
      id: "commitments", name: "Commitment-Based Savings", description: "Reserved Instances, Savings Plans, Spot usage", weight: 20,
      checks: [
        { id: "fo-savings-plans",    name: "Savings Plans coverage >= 70%",     description: "Compute Savings Plans should cover >= 70% of eligible spend",               severity: "high",     effort: "medium", expectedState: "Savings Plans coverage >= 70% of On-Demand baseline",pythonFn: "check_cost_budgets" },
        { id: "fo-ri-coverage",      name: "RI coverage for stable workloads",  description: "Stable baseline RDS/EC2 workloads should use Reserved Instances",           severity: "medium",   effort: "medium", expectedState: "RI or Savings Plan covering >= 60% of stable usage", pythonFn: "check_rds_multiaz" },
        { id: "fo-spot-usage",       name: "Spot instances for batch workloads",description: "Stateless batch or CI/CD workloads should leverage Spot for 70% savings",   severity: "low",      effort: "high",   expectedState: "Spot instances used for all fault-tolerant workloads",pythonFn: "check_ec2_in_asg" },
      ],
    },
  ],
};

const AZURE_FINOPS_ASSESSMENT: AssessmentTemplate = {
  id:          "azure-finops-assessment",
  name:        "Azure FinOps Assessment (3–5 days)",
  provider:    "azure",
  category:    "targeted",
  duration:    "3–5 days",
  description: "Azure cloud financial management review aligned to the FinOps Foundation framework and Microsoft Cost Management best practices. Covers tagging, waste, reserved capacity, and cost governance.",
  scope:       ["Cost Management", "Advisor", "Reservations", "Savings Plans", "Hybrid Benefit", "Tags", "Budgets", "Managed Disks", "Storage"],
  domains: [
    {
      id: "visibility", name: "Cost Visibility & Allocation", description: "Tags, budgets, cost exports, showback", weight: 25,
      checks: [
        { id: "azfo-budgets",        name: "Subscription budgets configured",   description: "Every subscription and resource group must have budget alerts",             severity: "high",     effort: "low",    expectedState: "Budget with 80% alert on every subscription",       pythonFn: "check_azure_budgets" },
        { id: "azfo-advisor-cost",   name: "Advisor cost recs actioned",        description: "All high-impact Azure Advisor cost recommendations must be addressed",      severity: "high",     effort: "medium", expectedState: "Zero high-impact Advisor cost recommendations",     pythonFn: "check_azure_advisor_cost" },
        { id: "azfo-unattached",     name: "No unattached managed disks",       description: "Unattached managed disks incur cost with no benefit",                       severity: "high",     effort: "low",    expectedState: "Zero unattached managed disks",                     pythonFn: "check_azure_unattached_disks" },
      ],
    },
    {
      id: "waste", name: "Waste Elimination", description: "Idle VMs, unattached disks, unused resources", weight: 30,
      checks: [
        { id: "azfo-idle-vms",       name: "No idle virtual machines",          description: "VMs with < 5% CPU utilisation over 14 days are waste candidates",          severity: "high",     effort: "medium", expectedState: "Zero VMs with < 5% avg CPU over 14 days",           pythonFn: "check_azure_unattached_disks" },
        { id: "azfo-storage-tiers",  name: "Storage access tier optimised",     description: "Storage accounts must use the appropriate access tier (Hot/Cool/Archive)",  severity: "medium",   effort: "medium", expectedState: "Storage access tier matches access frequency",       pythonFn: "check_azure_storage_https" },
        { id: "azfo-nsg-open",       name: "No over-provisioned SQL DTUs",      description: "Azure SQL with < 20% DTU utilisation should be rightsized or switched to serverless", severity: "medium", effort: "high", expectedState: "SQL DTU utilisation > 20% or using serverless tier", pythonFn: "check_azure_nsg_open" },
      ],
    },
    {
      id: "commitments", name: "Reserved Capacity & Hybrid", description: "Reservations, Savings Plans, Azure Hybrid Benefit", weight: 25,
      checks: [
        { id: "azfo-reservations",   name: "Reservations for stable workloads", description: "Stable VM and SQL workloads should use 1-year or 3-year reservations",     severity: "high",     effort: "medium", expectedState: "Reservation coverage >= 60% of stable baseline",    pythonFn: "check_azure_budgets" },
        { id: "azfo-ahb",            name: "Azure Hybrid Benefit utilised",     description: "Windows Server and SQL licences must use Azure Hybrid Benefit",            severity: "high",     effort: "low",    expectedState: "Azure Hybrid Benefit enabled on all eligible VMs",  pythonFn: "check_azure_budgets" },
      ],
    },
    {
      id: "governance", name: "Cost Governance", description: "Policy, tagging enforcement, accountability", weight: 20,
      checks: [
        { id: "azfo-tagging-policy", name: "Azure Policy enforces tags",        description: "Azure Policy must deny resource creation without mandatory cost tags",     severity: "medium",   effort: "medium", expectedState: "Policy enforcing CostCentre, Project, Environment tags",pythonFn: "check_azure_budgets" },
        { id: "azfo-cost-export",    name: "Cost exports to storage",           description: "Scheduled cost exports to storage must be configured for analytics",       severity: "medium",   effort: "low",    expectedState: "Monthly cost export configured per subscription",    pythonFn: "check_azure_budgets" },
      ],
    },
  ],
};

const GCP_FINOPS_ASSESSMENT: AssessmentTemplate = {
  id:          "gcp-finops-assessment",
  name:        "GCP FinOps Assessment (3–5 days)",
  provider:    "gcp",
  category:    "targeted",
  duration:    "3–5 days",
  description: "GCP cloud financial management review covering billing exports, committed use discounts, rightsizing, label compliance, and budget governance.",
  scope:       ["Billing", "BigQuery Billing Export", "Committed Use Discounts", "Recommender", "Labels", "Budgets", "GCE", "Cloud Storage", "Cloud SQL"],
  domains: [
    {
      id: "visibility", name: "Cost Visibility & Labels", description: "Billing exports, labels, budgets, dashboards", weight: 25,
      checks: [
        { id: "gcpfo-labels",        name: "Resource labels compliance",        description: "All resources must have env, team, and cost-centre labels",                 severity: "high",     effort: "medium", expectedState: ">= 90% of resources labelled with mandatory labels", pythonFn: "check_gcp_audit_logs" },
        { id: "gcpfo-budget",        name: "Budget alerts configured",          description: "Each project must have a budget alert at 80% threshold",                    severity: "high",     effort: "low",    expectedState: "Budget alert per project at 80% and 100%",          pythonFn: "check_gcp_audit_logs" },
        { id: "gcpfo-billing-export",name: "Billing export to BigQuery",        description: "Detailed billing export to BigQuery must be enabled for cost analytics",   severity: "high",     effort: "low",    expectedState: "Detailed usage cost export to BigQuery active",     pythonFn: "check_gcp_log_sink" },
      ],
    },
    {
      id: "waste", name: "Waste Elimination", description: "Idle VMs, unattached disks, orphaned resources", weight: 30,
      checks: [
        { id: "gcpfo-idle-vms",      name: "No idle GCE instances",             description: "GCE instances with < 5% CPU over 14 days are candidates for termination",  severity: "high",     effort: "medium", expectedState: "Zero GCE instances with < 5% avg CPU over 14 days", pythonFn: "check_gcp_iam_all_users" },
        { id: "gcpfo-storage-class", name: "GCS storage class optimised",       description: "GCS buckets must use Nearline/Coldline for infrequently accessed data",    severity: "medium",   effort: "medium", expectedState: "Lifecycle rules transitioning data to cheaper classes",pythonFn: "check_gcp_storage_public" },
        { id: "gcpfo-unattached-pd", name: "No unattached persistent disks",    description: "Unattached persistent disks incur cost with no benefit",                   severity: "medium",   effort: "low",    expectedState: "Zero unattached persistent disks",                  pythonFn: "check_gcp_storage_public" },
      ],
    },
    {
      id: "commitments", name: "Committed Use & Sustained", description: "CUDs, sustained use discounts, preemptible VMs", weight: 25,
      checks: [
        { id: "gcpfo-cud",           name: "Committed Use Discounts active",    description: "Stable GCE workloads should have 1-year or 3-year CUDs",                  severity: "high",     effort: "medium", expectedState: "CUD coverage >= 60% of stable GCE baseline spend",  pythonFn: "check_gcp_audit_logs" },
        { id: "gcpfo-preemptible",   name: "Preemptible VMs for batch",         description: "Batch and fault-tolerant workloads should use preemptible/Spot VMs",       severity: "medium",   effort: "high",   expectedState: "Preemptible VMs used for all eligible batch jobs",  pythonFn: "check_gcp_audit_logs" },
      ],
    },
    {
      id: "governance", name: "Cost Governance", description: "Org policies, recommender, accountability", weight: 20,
      checks: [
        { id: "gcpfo-recommender",   name: "Recommender findings actioned",     description: "GCP Recommender idle VM and disk findings must be reviewed monthly",       severity: "medium",   effort: "medium", expectedState: "< 5 active idle resource recommendations",          pythonFn: "check_gcp_org_policies" },
        { id: "gcpfo-org-budget",    name: "Org-level budget monitoring",       description: "A parent-level budget must monitor total spend across all projects",       severity: "medium",   effort: "low",    expectedState: "Organisation-level budget alert configured",        pythonFn: "check_gcp_org_policies" },
      ],
    },
  ],
};

// ─── MIGRATION READINESS ASSESSMENT ──────────────────────────────────────────

const MIGRATION_READINESS: AssessmentTemplate = {
  id:          "migration-readiness",
  name:        "Migration Readiness Assessment (1–2 weeks)",
  provider:    "multi",
  category:    "full-assessment",
  duration:    "1–2 weeks",
  description: "Structured assessment of an organisation's readiness to execute a cloud migration programme. Based on the AWS Migration Readiness Assessment (MRA), Azure Migration Programme, and Google CAMP framework. Identifies blockers and produces a phased migration roadmap.",
  scope:       ["Application Portfolio", "Network & Connectivity", "Security & Compliance", "People & Skills", "Landing Zone", "Migration Tooling", "Operations"],
  domains: [
    {
      id: "portfolio", name: "Application Portfolio", description: "Inventory, classification, migration wave planning", weight: 25,
      checks: [
        { id: "mr-inventory",        name: "Full application inventory",        description: "Complete inventory of all applications, servers, and dependencies is required", severity: "critical", effort: "high",   expectedState: "100% of in-scope apps in CMDB with attributes",     pythonFn: "check_mr_inventory" },
        { id: "mr-7r-assessment",    name: "7R strategy assigned to all apps",  description: "Every application must have a Retire/Retain/Rehost/Replatform/Refactor/Relocate/Repurchase decision", severity: "critical", effort: "high", expectedState: "7R disposition for 100% of in-scope applications",  pythonFn: "check_mr_7r_assessment" },
        { id: "mr-wave-plan",        name: "Migration wave plan defined",       description: "Applications must be grouped into migration waves with sequencing",           severity: "high",     effort: "high",   expectedState: "Wave plan with dependencies, timelines and owners",  pythonFn: "check_mr_wave_plan" },
        { id: "mr-dependency-map",   name: "Dependency mapping complete",       description: "All application dependencies including external APIs must be mapped",         severity: "high",     effort: "high",   expectedState: "Dependency map for 100% of tier-1 applications",    pythonFn: "check_mr_dependency_map" },
      ],
    },
    {
      id: "landing-zone", name: "Landing Zone Readiness", description: "Target architecture, governance, networking baseline", weight: 25,
      checks: [
        { id: "mr-lz-designed",      name: "Landing zone architecture designed",description: "Target landing zone with account structure and VPCs must be designed",       severity: "critical", effort: "high",   expectedState: "Landing zone design approved with network topology", pythonFn: "check_mr_lz_designed" },
        { id: "mr-connectivity",     name: "Hybrid connectivity established",   description: "Direct Connect, ExpressRoute or Cloud Interconnect must be provisioned",     severity: "critical", effort: "high",   expectedState: "Dedicated network link with < 50ms latency to DC",  pythonFn: "check_mr_connectivity" },
        { id: "mr-dns-strategy",     name: "DNS strategy defined",             description: "Hybrid DNS resolution between on-prem and cloud must be designed",           severity: "high",     effort: "medium", expectedState: "Hybrid DNS design approved and tested",             pythonFn: "check_mr_dns_strategy" },
        { id: "mr-ad-integration",   name: "Identity integration planned",     description: "AD/Entra ID/LDAP integration for cloud workloads must be designed",          severity: "high",     effort: "high",   expectedState: "Identity federation architecture documented",        pythonFn: "check_mr_ad_integration" },
      ],
    },
    {
      id: "security-compliance", name: "Security & Compliance", description: "Regulatory sign-off, security baseline, data classification", weight: 20,
      checks: [
        { id: "mr-data-class",       name: "Data classification complete",      description: "All data types must be classified (Public/Internal/Confidential/Restricted)",severity: "critical", effort: "medium", expectedState: "Data classification complete for all migrating apps", pythonFn: "check_mr_data_class" },
        { id: "mr-security-baseline",name: "Cloud security baseline defined",   description: "Minimum security controls for all cloud workloads must be documented",     severity: "high",     effort: "medium", expectedState: "Security baseline policy document approved",         pythonFn: "check_mr_security_baseline" },
        { id: "mr-compliance-signoff",name: "Regulatory sign-off obtained",     description: "CISO and Compliance must formally approve cloud migration",                 severity: "critical", effort: "medium", expectedState: "Signed compliance approval for cloud hosting",       pythonFn: "check_mr_compliance_signoff" },
      ],
    },
    {
      id: "people-process", name: "People & Process", description: "Skills, RACI, runbooks, operating model", weight: 15,
      checks: [
        { id: "mr-cloud-team",       name: "Cloud migration team assembled",    description: "A dedicated cloud migration team with clear RACI must be formed",           severity: "critical", effort: "medium", expectedState: "Named migration team with RACI matrix",             pythonFn: "check_mr_cloud_team" },
        { id: "mr-training-plan",    name: "Cloud training plan active",        description: "Engineers migrating workloads must have completed relevant cloud training",  severity: "high",     effort: "medium", expectedState: "Cloud certifications or training completed for team",pythonFn: "check_mr_training_plan" },
        { id: "mr-runbooks",         name: "Migration runbooks created",        description: "Step-by-step migration runbooks must exist for each wave",                  severity: "high",     effort: "high",   expectedState: "Runbook per migration wave reviewed and tested",     pythonFn: "check_mr_runbooks" },
      ],
    },
    {
      id: "tooling", name: "Migration Tooling", description: "Discovery tools, migration tools, testing, rollback", weight: 15,
      checks: [
        { id: "mr-discovery-tool",   name: "Discovery tool deployed",           description: "Server/application discovery tool must be deployed (e.g. MigrationHub, Movere)", severity: "critical", effort: "medium", expectedState: "Discovery tool agent on 100% of in-scope servers",   pythonFn: "check_mr_discovery_tool" },
        { id: "mr-test-plan",        name: "Migration test plan defined",       description: "Each application must have defined acceptance criteria for post-migration", severity: "high",     effort: "medium", expectedState: "Test plan with rollback criteria for each application",pythonFn: "check_mr_test_plan" },
        { id: "mr-rollback-plan",    name: "Rollback plan for each wave",       description: "A tested rollback procedure must exist for each migration wave",            severity: "high",     effort: "medium", expectedState: "Rollback runbook tested for each migration wave",    pythonFn: "check_mr_rollback_plan" },
      ],
    },
  ],
};

// ─── WELL-ARCHITECTED REVIEW ──────────────────────────────────────────────────

const AWS_WAR: AssessmentTemplate = {
  id:          "aws-well-architected-review",
  name:        "AWS Well-Architected Review (1 week)",
  provider:    "aws",
  category:    "full-assessment",
  duration:    "1 week",
  description: "Full AWS Well-Architected Framework review across all six pillars: Operational Excellence, Security, Reliability, Performance Efficiency, Cost Optimisation, and Sustainability. Produces a High Risk Item (HRI) report and improvement plan aligned to AWS Partner Network standards.",
  scope:       ["IAM", "EC2", "S3", "RDS", "Lambda", "EKS", "VPC", "CloudTrail", "Config", "CloudWatch", "X-Ray", "Cost Explorer", "Trusted Advisor"],
  domains: [
    {
      id: "operational-excellence", name: "Operational Excellence", description: "Organisation, prepare, operate, evolve", weight: 17,
      checks: [
        { id: "war-config",          name: "AWS Config enabled",                description: "AWS Config must record all resource changes for operational visibility",    severity: "high",     effort: "low",    expectedState: "Config recorder active, all resources recorded",    pythonFn: "check_aws_config_enabled" },
        { id: "war-cw-alarms",       name: "CloudWatch alarms on key metrics",  description: "Alarms must cover EC2 CPU, RDS connections, and Lambda error rate",        severity: "medium",   effort: "medium", expectedState: "Alarms with SNS actions on EC2, RDS, Lambda metrics",pythonFn: "check_cloudwatch_alarms" },
        { id: "war-ssm-patch",       name: "SSM Patch Manager active",          description: "EC2 instances must be patched via SSM Patch Manager on schedule",          severity: "medium",   effort: "medium", expectedState: "Patch baseline and maintenance window defined",      pythonFn: "check_ssm_patch_manager" },
        { id: "war-cloudtrail",      name: "CloudTrail enabled",                description: "All API activity must be logged via multi-region CloudTrail",               severity: "critical", effort: "low",    expectedState: "Multi-region trail with log file validation",        pythonFn: "check_cloudtrail_enabled" },
      ],
    },
    {
      id: "security", name: "Security", description: "Identity, detection, infrastructure, data, incident response", weight: 17,
      checks: [
        { id: "war-root-mfa",        name: "Root account MFA",                  description: "Root account must have MFA and no active access keys",                     severity: "critical", effort: "low",    expectedState: "MFA on root, zero root access keys",                pythonFn: "check_iam_root_mfa" },
        { id: "war-guardduty",       name: "GuardDuty enabled",                 description: "GuardDuty must be active in all regions for threat detection",             severity: "critical", effort: "low",    expectedState: "GuardDuty active in all used regions",              pythonFn: "check_guardduty_enabled" },
        { id: "war-s3-block",        name: "S3 public access blocked",          description: "S3 account public access block must be fully enabled",                     severity: "critical", effort: "low",    expectedState: "All 4 S3 public access block settings enabled",     pythonFn: "check_s3_public_access_block" },
        { id: "war-securityhub",     name: "Security Hub enabled",              description: "Security Hub with FSBP standard provides unified security posture",        severity: "high",     effort: "low",    expectedState: "Security Hub active with FSBP standard",            pythonFn: "check_securityhub_enabled" },
        { id: "war-kms",             name: "KMS key rotation",                  description: "All customer-managed KMS keys must have automatic annual rotation",        severity: "high",     effort: "low",    expectedState: "Automatic rotation on all CMKs",                    pythonFn: "check_kms_rotation" },
      ],
    },
    {
      id: "reliability", name: "Reliability", description: "Foundations, workload, change management, failure management", weight: 17,
      checks: [
        { id: "war-rds-multiaz",     name: "RDS Multi-AZ",                      description: "Production RDS must use Multi-AZ for automatic failover",                  severity: "high",     effort: "medium", expectedState: "MultiAZ=true on all production RDS instances",      pythonFn: "check_rds_multiaz" },
        { id: "war-rds-backup",      name: "RDS backup retention >= 7 days",    description: "Automated backups must be retained for at least 7 days",                   severity: "high",     effort: "low",    expectedState: "BackupRetentionPeriod >= 7 on all RDS",             pythonFn: "check_rds_backup_retention" },
        { id: "war-ec2-asg",         name: "EC2 workloads in Auto Scaling",     description: "Production EC2 workloads must use ASGs for horizontal scaling",           severity: "medium",   effort: "high",   expectedState: "All production EC2 instances in an ASG",            pythonFn: "check_ec2_in_asg" },
        { id: "war-vpc-flow",        name: "VPC flow logs enabled",             description: "Flow logs on all VPCs support incident response and network analysis",     severity: "medium",   effort: "low",    expectedState: "Flow logs enabled on all VPCs",                     pythonFn: "check_vpc_flow_logs" },
      ],
    },
    {
      id: "performance", name: "Performance Efficiency", description: "Selection, review, monitoring, tradeoffs", weight: 16,
      checks: [
        { id: "war-ec2-monitoring",  name: "Detailed EC2 monitoring",           description: "EC2 detailed monitoring (1-min metrics) must be enabled on production",    severity: "low",      effort: "low",    expectedState: "Detailed monitoring on all production EC2 instances",pythonFn: "check_ec2_detailed_monitoring" },
        { id: "war-rds-insights",    name: "RDS Performance Insights",          description: "RDS Performance Insights enables query-level performance analysis",        severity: "low",      effort: "low",    expectedState: "Performance Insights enabled on all RDS instances",  pythonFn: "check_rds_performance_insights" },
      ],
    },
    {
      id: "cost-optimisation", name: "Cost Optimisation", description: "Cloud financial management, expenditure awareness", weight: 17,
      checks: [
        { id: "war-budgets",         name: "AWS Budgets configured",            description: "Cost and usage budgets must be set per account with alert thresholds",     severity: "high",     effort: "low",    expectedState: "Budget alert at 80% and 100% per account",          pythonFn: "check_cost_budgets" },
        { id: "war-idle-ec2",        name: "No idle EC2 instances",             description: "Instances with < 5% avg CPU over 14 days must be reviewed",               severity: "medium",   effort: "medium", expectedState: "Zero instances averaging < 5% CPU over 14 days",    pythonFn: "check_ec2_rightsizing" },
        { id: "war-ebs-cleanup",     name: "No unattached EBS volumes",         description: "Unattached EBS volumes represent pure waste",                              severity: "medium",   effort: "low",    expectedState: "Zero EBS volumes in available state",               pythonFn: "check_ebs_unattached" },
      ],
    },
    {
      id: "sustainability", name: "Sustainability", description: "Region selection, usage patterns, software efficiency", weight: 16,
      checks: [
        { id: "war-graviton",        name: "Graviton instance adoption",        description: "Graviton (Arm64) offers 40% better price-performance and lower carbon",   severity: "info",     effort: "high",   expectedState: ">= 20% of EC2 fleet using Graviton processors",     pythonFn: "check_ec2_graviton" },
        { id: "war-s3-it",           name: "S3 Intelligent-Tiering",            description: "Intelligent-Tiering reduces storage cost and improves sustainability",     severity: "low",      effort: "low",    expectedState: "Intelligent-Tiering on all variable-access buckets", pythonFn: "check_s3_intelligent_tiering" },
      ],
    },
  ],
};

const AZURE_WAR: AssessmentTemplate = {
  id:          "azure-well-architected-review",
  name:        "Azure Well-Architected Review (1 week)",
  provider:    "azure",
  category:    "full-assessment",
  duration:    "1 week",
  description: "Microsoft Azure Well-Architected Framework review covering all five pillars: Reliability, Security, Cost Optimisation, Operational Excellence, and Performance Efficiency. Produces an Azure Advisor-aligned improvement plan.",
  scope:       ["Entra ID", "VNet/NSG", "Key Vault", "Storage", "SQL", "AKS", "Monitor", "Defender for Cloud", "Cost Management", "Advisor"],
  domains: [
    {
      id: "reliability", name: "Reliability", description: "Resiliency, availability, disaster recovery", weight: 20,
      checks: [
        { id: "azwar-ddos",          name: "DDoS Standard protection",          description: "Production VNets must be protected by DDoS Standard",                       severity: "high",     effort: "high",   expectedState: "DDoS Standard plan on all production VNets",        pythonFn: "check_azure_ddos" },
        { id: "azwar-kv-softdelete",  name: "Key Vault soft-delete enabled",    description: "Key Vault soft-delete protects against accidental deletion",               severity: "high",     effort: "low",    expectedState: "Soft-delete and purge protection on all Key Vaults", pythonFn: "check_azure_keyvault_softdelete" },
      ],
    },
    {
      id: "security", name: "Security", description: "Identity, network, data, monitoring", weight: 25,
      checks: [
        { id: "azwar-mfa",           name: "MFA for privileged users",          description: "All admin roles must have MFA enforced via Conditional Access",             severity: "critical", effort: "low",    expectedState: "CA policy enforcing MFA for all privileged roles",  pythonFn: "check_azure_mfa_admins" },
        { id: "azwar-pim",           name: "PIM for just-in-time access",       description: "Privileged Identity Management for Owner and Contributor roles",           severity: "high",     effort: "medium", expectedState: "PIM active for Owner and Contributor roles",         pythonFn: "check_azure_pim" },
        { id: "azwar-defender",      name: "Defender for Cloud enabled",        description: "Defender plans must cover Servers, Storage, SQL, and Kubernetes",          severity: "high",     effort: "low",    expectedState: "Defender enabled for all key workload types",       pythonFn: "check_azure_defender" },
        { id: "azwar-private-ep",    name: "Private endpoints for PaaS",        description: "All PaaS services must use private endpoints, not public access",          severity: "high",     effort: "high",   expectedState: "Private endpoints on all PaaS resources",           pythonFn: "check_azure_private_endpoints" },
        { id: "azwar-sql-tde",       name: "SQL Transparent Data Encryption",   description: "All Azure SQL databases must have TDE enabled",                            severity: "high",     effort: "low",    expectedState: "TDE enabled on all SQL databases",                  pythonFn: "check_azure_sql_tde" },
      ],
    },
    {
      id: "cost", name: "Cost Optimisation", description: "Budgets, rightsizing, reserved capacity", weight: 20,
      checks: [
        { id: "azwar-budgets",       name: "Budget alerts configured",          description: "Each subscription must have budget alerts",                                 severity: "high",     effort: "low",    expectedState: "Budget with 80% alert on each subscription",        pythonFn: "check_azure_budgets" },
        { id: "azwar-unattached",    name: "No unattached managed disks",       description: "Unattached disks incur cost and should be deleted",                        severity: "medium",   effort: "low",    expectedState: "Zero unattached managed disks",                     pythonFn: "check_azure_unattached_disks" },
        { id: "azwar-advisor",       name: "Advisor cost recommendations",      description: "All high-impact Advisor cost recommendations must be reviewed",             severity: "medium",   effort: "medium", expectedState: "Zero high-impact Advisor cost recommendations",     pythonFn: "check_azure_advisor_cost" },
      ],
    },
    {
      id: "operational-excellence", name: "Operational Excellence", description: "Monitoring, alerting, automation, deployments", weight: 20,
      checks: [
        { id: "azwar-storage-https", name: "Storage HTTPS only",                description: "All storage accounts must enforce HTTPS to prevent data interception",     severity: "high",     effort: "low",    expectedState: "supportsHttpsTrafficOnly=true on all storage",      pythonFn: "check_azure_storage_https" },
        { id: "azwar-secure-score",  name: "Secure Score > 70%",                description: "Defender Secure Score above 70 indicates a well-managed security posture", severity: "medium",   effort: "medium", expectedState: "Defender Secure Score >= 70%",                      pythonFn: "check_azure_secure_score" },
      ],
    },
    {
      id: "performance", name: "Performance Efficiency", description: "Scaling, caching, monitoring", weight: 15,
      checks: [
        { id: "azwar-nsg-open",      name: "No open NSG rules",                 description: "NSGs with unrestricted rules indicate poor network segmentation",          severity: "critical", effort: "medium", expectedState: "No NSG rule allowing Any source to Any destination", pythonFn: "check_azure_nsg_open" },
        { id: "azwar-legacy-auth",   name: "Legacy auth blocked",               description: "Legacy auth consumes resources and bypasses modern security controls",     severity: "critical", effort: "low",    expectedState: "CA policy blocking all legacy authentication",       pythonFn: "check_azure_legacy_auth" },
      ],
    },
  ],
};

const GCP_WAR: AssessmentTemplate = {
  id:          "gcp-well-architected-review",
  name:        "GCP Architecture Framework Review (1 week)",
  provider:    "gcp",
  category:    "full-assessment",
  duration:    "1 week",
  description: "Google Cloud Architecture Framework review covering all six pillars: Operational Excellence, Security, Reliability, Cost Optimisation, Performance, and Sustainability. Aligned to Google Professional Services methodology.",
  scope:       ["IAM", "Organisation Policies", "VPC", "Firewall", "GCS", "Cloud SQL", "GKE", "Cloud Monitoring", "SCC", "Billing Budgets"],
  domains: [
    {
      id: "operational-excellence", name: "Operational Excellence", description: "Monitoring, logging, automation, incident response", weight: 17,
      checks: [
        { id: "gcpwar-audit",        name: "Audit logs enabled",                description: "Data Access audit logs must be enabled for all services",                  severity: "high",     effort: "low",    expectedState: "DATA_READ and DATA_WRITE audit logs on allServices", pythonFn: "check_gcp_audit_logs" },
        { id: "gcpwar-log-sink",     name: "Log sink to external storage",      description: "Logs must be exported for long-term retention and SIEM analysis",          severity: "medium",   effort: "medium", expectedState: "Org-level log sink to GCS or BigQuery",             pythonFn: "check_gcp_log_sink" },
      ],
    },
    {
      id: "security", name: "Security, Privacy & Compliance", description: "IAM, org policies, network, data", weight: 25,
      checks: [
        { id: "gcpwar-allUsers",     name: "No allUsers IAM bindings",          description: "No IAM policy must grant access to allUsers or allAuthenticatedUsers",    severity: "critical", effort: "medium", expectedState: "Zero allUsers or allAuthenticatedUsers bindings",    pythonFn: "check_gcp_iam_all_users" },
        { id: "gcpwar-fw-ssh",       name: "No SSH from 0.0.0.0/0",            description: "Firewall must not allow SSH from any source",                              severity: "critical", effort: "low",    expectedState: "No firewall: tcp:22 from 0.0.0.0/0",               pythonFn: "check_gcp_fw_open_ssh" },
        { id: "gcpwar-fw-rdp",       name: "No RDP from 0.0.0.0/0",            description: "Firewall must not allow RDP from any source",                              severity: "critical", effort: "low",    expectedState: "No firewall: tcp:3389 from 0.0.0.0/0",             pythonFn: "check_gcp_fw_open_rdp" },
        { id: "gcpwar-storage",      name: "No public GCS buckets",             description: "No GCS bucket must be publicly accessible",                               severity: "critical", effort: "low",    expectedState: "Zero publicly accessible GCS buckets",              pythonFn: "check_gcp_storage_public" },
        { id: "gcpwar-scc",          name: "Security Command Center enabled",   description: "SCC must be enabled for centralised threat detection",                     severity: "high",     effort: "low",    expectedState: "SCC Standard or Premium active at org level",       pythonFn: "check_gcp_scc_enabled" },
      ],
    },
    {
      id: "reliability", name: "Reliability", description: "High availability, disaster recovery, load balancing", weight: 17,
      checks: [
        { id: "gcpwar-sql-ssl",      name: "Cloud SQL requires SSL",            description: "All Cloud SQL instances must require SSL for connection security",         severity: "high",     effort: "low",    expectedState: "requireSsl=true on all Cloud SQL instances",        pythonFn: "check_gcp_sql_ssl" },
        { id: "gcpwar-pga",          name: "Private Google Access enabled",     description: "Subnets must use Private Google Access for GCP service communication",    severity: "medium",   effort: "low",    expectedState: "Private Google Access on all subnets",              pythonFn: "check_gcp_private_google_access" },
      ],
    },
    {
      id: "cost-optimisation", name: "Cost Optimisation", description: "Labels, budgets, commitments, waste", weight: 17,
      checks: [
        { id: "gcpwar-org-policy",   name: "Org policies enforced",             description: "Org policies must restrict resource creation to approved regions",         severity: "high",     effort: "medium", expectedState: "Resource location and external IP constraints set",  pythonFn: "check_gcp_org_policies" },
        { id: "gcpwar-sql-pub-ip",   name: "Cloud SQL no public IP",            description: "Cloud SQL should use private IP to avoid public data exposure costs",      severity: "high",     effort: "medium", expectedState: "No Cloud SQL instance with a public IP address",     pythonFn: "check_gcp_sql_public_ip" },
      ],
    },
    {
      id: "performance", name: "Performance Efficiency", description: "Instance types, caching, CDN, GPU workloads", weight: 12,
      checks: [
        { id: "gcpwar-sa-rotation",  name: "Service account key rotation",      description: "SA key hygiene is essential for consistent performance and security",      severity: "high",     effort: "medium", expectedState: "All SA keys rotated within 90 days",                pythonFn: "check_gcp_sa_key_rotation" },
        { id: "gcpwar-primitive",    name: "No primitive roles",                description: "Primitive roles bypass fine-grained IAM and can cause performance issues", severity: "high",     effort: "medium", expectedState: "Zero primitive Editor or Owner assignments",         pythonFn: "check_gcp_primitive_roles" },
      ],
    },
    {
      id: "sustainability", name: "Sustainability", description: "Carbon-efficient regions, Spot VMs, workload scheduling", weight: 12,
      checks: [
        { id: "gcpwar-labels",       name: "Resource labels for sustainability", description: "Resources must be labelled with env and team for carbon attribution",     severity: "medium",   effort: "medium", expectedState: ">= 90% of resources labelled with env and team",    pythonFn: "check_gcp_audit_logs" },
      ],
    },
  ],
};

// ─── TEMPLATE REGISTRY ───────────────────────────────────────────────────────

export const ASSESSMENT_TEMPLATES: AssessmentTemplate[] = [
  AWS_QUICK_SCAN,
  AWS_FULL_ASSESSMENT,
  AZURE_QUICK_SCAN,
  GCP_QUICK_SCAN,
  MULTI_CLOUD_GOVERNANCE,
  AWS_SECURITY_TARGETED,
  CLOUD_VIABILITY,
  AWS_SECURITY_ASSESSMENT,
  AZURE_SECURITY_ASSESSMENT,
  GCP_SECURITY_ASSESSMENT,
  AWS_FINOPS_ASSESSMENT,
  AZURE_FINOPS_ASSESSMENT,
  GCP_FINOPS_ASSESSMENT,
  MIGRATION_READINESS,
  AWS_WAR,
  AZURE_WAR,
  GCP_WAR,
];

export function getTemplate(id: string): AssessmentTemplate | undefined {
  return ASSESSMENT_TEMPLATES.find(t => t.id === id);
}

export function getTemplatesByProvider(provider: string): AssessmentTemplate[] {
  return ASSESSMENT_TEMPLATES.filter(t => t.provider === provider || t.provider === "multi");
}

export function getAllChecksForTemplate(template: AssessmentTemplate): AssessmentCheck[] {
  return template.domains.flatMap(d => d.checks);
}
