import { NextRequest, NextResponse } from "next/server";
import { validateBody, IacGenerateSchema } from "@/lib/validate";
import { rateLimitAsync, getRateLimitHeaders } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";

export interface InfraConfig {
  provider: "aws" | "azure" | "gcp";
  resourceType: "vpc" | "ec2" | "s3" | "rds" | "eks" | "vm" | "vnet" | "storage" | "aks" | "gce" | "gcs" | "gke";
  name: string;
  region: string;
  env: "production" | "staging" | "development";
  config: Record<string, string | number | boolean>;
}

function generateAWSTerraform(cfg: InfraConfig): string {
  const tags = `{ Name = "${cfg.name}", Environment = "${cfg.env}", ManagedBy = "expleo-platform" }`;
  const region = cfg.region.replace(" ", "").toLowerCase();

  const provider = `
terraform {
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 5.0" }
  }
  required_version = ">= 1.5"
}

provider "aws" {
  region = "${region}"
}
`;

  if (cfg.resourceType === "vpc") {
    const cidr = cfg.config.cidr ?? "10.0.0.0/16";
    return `${provider}
# ── VPC ──────────────────────────────────────────────────────────
resource "aws_vpc" "${cfg.name}" {
  cidr_block           = "${cidr}"
  enable_dns_hostnames = true
  enable_dns_support   = true
  tags = ${tags}
}

resource "aws_internet_gateway" "${cfg.name}_igw" {
  vpc_id = aws_vpc.${cfg.name}.id
  tags   = ${tags}
}

resource "aws_subnet" "${cfg.name}_public_a" {
  vpc_id                  = aws_vpc.${cfg.name}.id
  cidr_block              = cidrsubnet("${cidr}", 8, 0)
  availability_zone       = "${region}a"
  map_public_ip_on_launch = true
  tags = merge(${tags}, { Tier = "public" })
}

resource "aws_subnet" "${cfg.name}_private_a" {
  vpc_id            = aws_vpc.${cfg.name}.id
  cidr_block        = cidrsubnet("${cidr}", 8, 10)
  availability_zone = "${region}a"
  tags = merge(${tags}, { Tier = "private" })
}

resource "aws_route_table" "${cfg.name}_public_rt" {
  vpc_id = aws_vpc.${cfg.name}.id
  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.${cfg.name}_igw.id
  }
  tags = ${tags}
}

resource "aws_route_table_association" "${cfg.name}_public_assoc" {
  subnet_id      = aws_subnet.${cfg.name}_public_a.id
  route_table_id = aws_route_table.${cfg.name}_public_rt.id
}

# ── Security Group ────────────────────────────────────────────────
resource "aws_security_group" "${cfg.name}_sg" {
  name        = "${cfg.name}-sg"
  description = "Managed by Expleo Platform"
  vpc_id      = aws_vpc.${cfg.name}.id

  ingress {
    description = "HTTPS"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
  tags = ${tags}
}

# ── IAM Role (least-privilege for EC2 in this VPC) ────────────────
resource "aws_iam_role" "${cfg.name}_ec2_role" {
  name = "${cfg.name}-ec2-role"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action    = "sts:AssumeRole"
      Effect    = "Allow"
      Principal = { Service = "ec2.amazonaws.com" }
    }]
  })
  tags = ${tags}
}

resource "aws_iam_role_policy" "${cfg.name}_ec2_policy" {
  name = "${cfg.name}-ec2-least-privilege"
  role = aws_iam_role.${cfg.name}_ec2_role.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "AllowSSMAccess"
        Effect = "Allow"
        Action = [
          "ssm:GetParameter",
          "ssm:GetParameters",
          "ssm:GetParametersByPath"
        ]
        Resource = "arn:aws:ssm:${region}:*:parameter/${cfg.name}/*"
      },
      {
        Sid    = "AllowLogging"
        Effect = "Allow"
        Action = [
          "logs:CreateLogGroup",
          "logs:CreateLogStream",
          "logs:PutLogEvents"
        ]
        Resource = "arn:aws:logs:${region}:*:log-group:/aws/${cfg.name}/*"
      }
    ]
  })
}

resource "aws_iam_instance_profile" "${cfg.name}_profile" {
  name = "${cfg.name}-instance-profile"
  role = aws_iam_role.${cfg.name}_ec2_role.name
}

output "vpc_id"              { value = aws_vpc.${cfg.name}.id }
output "public_subnet_id"   { value = aws_subnet.${cfg.name}_public_a.id }
output "private_subnet_id"  { value = aws_subnet.${cfg.name}_private_a.id }
output "security_group_id"  { value = aws_security_group.${cfg.name}_sg.id }
output "iam_role_arn"        { value = aws_iam_role.${cfg.name}_ec2_role.arn }
`;
  }

  if (cfg.resourceType === "ec2") {
    const instanceType = cfg.config.instanceType ?? "t3.micro";
    const amiId = cfg.config.amiId ?? "data.aws_ami.amazon_linux_2.id";
    return `${provider}
data "aws_ami" "amazon_linux_2" {
  most_recent = true
  owners      = ["amazon"]
  filter {
    name   = "name"
    values = ["amzn2-ami-hvm-*-x86_64-gp2"]
  }
}

resource "aws_instance" "${cfg.name}" {
  ami                    = data.aws_ami.amazon_linux_2.id
  instance_type          = "${instanceType}"
  subnet_id              = var.subnet_id
  vpc_security_group_ids = [var.security_group_id]
  iam_instance_profile   = var.instance_profile
  monitoring             = true

  root_block_device {
    volume_size           = ${cfg.config.diskGb ?? 30}
    volume_type           = "gp3"
    encrypted             = true
    delete_on_termination = true
  }

  metadata_options {
    http_tokens   = "required"   # IMDSv2 enforced
    http_endpoint = "enabled"
  }

  tags = ${tags}
}

variable "subnet_id"         { type = string }
variable "security_group_id" { type = string }
variable "instance_profile"  { type = string }

output "instance_id"         { value = aws_instance.${cfg.name}.id }
output "private_ip"          { value = aws_instance.${cfg.name}.private_ip }
`;
  }

  if (cfg.resourceType === "rds") {
    return `${provider}
resource "aws_db_subnet_group" "${cfg.name}_subnet_group" {
  name       = "${cfg.name}-subnet-group"
  subnet_ids = var.private_subnet_ids
  tags = ${tags}
}

resource "aws_security_group" "${cfg.name}_db_sg" {
  name        = "${cfg.name}-db-sg"
  vpc_id      = var.vpc_id
  ingress {
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [var.app_security_group_id]
  }
  tags = ${tags}
}

resource "random_password" "${cfg.name}_password" {
  length  = 32
  special = true
}

resource "aws_secretsmanager_secret" "${cfg.name}_secret" {
  name = "${cfg.name}/db-password"
  tags = ${tags}
}

resource "aws_secretsmanager_secret_version" "${cfg.name}_secret_version" {
  secret_id     = aws_secretsmanager_secret.${cfg.name}_secret.id
  secret_string = random_password.${cfg.name}_password.result
}

resource "aws_db_instance" "${cfg.name}" {
  identifier             = "${cfg.name}"
  engine                 = "${cfg.config.engine ?? "postgres"}"
  engine_version         = "${cfg.config.engineVersion ?? "15.4"}"
  instance_class         = "${cfg.config.instanceClass ?? "db.t3.medium"}"
  allocated_storage      = ${cfg.config.storageGb ?? 100}
  storage_encrypted      = true
  deletion_protection    = ${cfg.env === "production" ? "true" : "false"}
  multi_az               = ${cfg.env === "production" ? "true" : "false"}
  db_subnet_group_name   = aws_db_subnet_group.${cfg.name}_subnet_group.name
  vpc_security_group_ids = [aws_security_group.${cfg.name}_db_sg.id]
  username               = "${cfg.name}_admin"
  password               = random_password.${cfg.name}_password.result
  skip_final_snapshot    = ${cfg.env !== "production" ? "true" : "false"}
  tags = ${tags}
}

variable "vpc_id"                 { type = string }
variable "private_subnet_ids"     { type = list(string) }
variable "app_security_group_id"  { type = string }

output "db_endpoint" { value = aws_db_instance.${cfg.name}.endpoint }
output "db_secret_arn" { value = aws_secretsmanager_secret.${cfg.name}_secret.arn }
`;
  }

  if (cfg.resourceType === "eks") {
    return `${provider}
resource "aws_iam_role" "${cfg.name}_cluster_role" {
  name = "${cfg.name}-eks-cluster-role"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action    = "sts:AssumeRole"
      Effect    = "Allow"
      Principal = { Service = "eks.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy_attachment" "${cfg.name}_cluster_policy" {
  role       = aws_iam_role.${cfg.name}_cluster_role.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonEKSClusterPolicy"
}

resource "aws_eks_cluster" "${cfg.name}" {
  name     = "${cfg.name}"
  role_arn = aws_iam_role.${cfg.name}_cluster_role.arn
  version  = "${cfg.config.k8sVersion ?? "1.29"}"

  vpc_config {
    subnet_ids              = var.subnet_ids
    endpoint_private_access = true
    endpoint_public_access  = ${cfg.env !== "production" ? "true" : "false"}
  }

  encryption_config {
    resources = ["secrets"]
    provider { key_arn = var.kms_key_arn }
  }

  tags = ${tags}
}

resource "aws_iam_role" "${cfg.name}_node_role" {
  name = "${cfg.name}-eks-node-role"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action    = "sts:AssumeRole"
      Effect    = "Allow"
      Principal = { Service = "ec2.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy_attachment" "${cfg.name}_node_policy" {
  for_each = toset([
    "arn:aws:iam::aws:policy/AmazonEKSWorkerNodePolicy",
    "arn:aws:iam::aws:policy/AmazonEKS_CNI_Policy",
    "arn:aws:iam::aws:policy/AmazonEC2ContainerRegistryReadOnly"
  ])
  role       = aws_iam_role.${cfg.name}_node_role.name
  policy_arn = each.value
}

resource "aws_eks_node_group" "${cfg.name}_nodes" {
  cluster_name    = aws_eks_cluster.${cfg.name}.name
  node_group_name = "${cfg.name}-managed-nodes"
  node_role_arn   = aws_iam_role.${cfg.name}_node_role.arn
  subnet_ids      = var.subnet_ids
  instance_types  = ["${cfg.config.nodeType ?? "m5.xlarge"}"]

  scaling_config {
    desired_size = ${cfg.config.desiredNodes ?? 2}
    min_size     = ${cfg.config.minNodes ?? 1}
    max_size     = ${cfg.config.maxNodes ?? 5}
  }

  update_config { max_unavailable = 1 }
  tags = ${tags}
}

variable "subnet_ids"  { type = list(string) }
variable "kms_key_arn" { type = string }

output "cluster_endpoint"    { value = aws_eks_cluster.${cfg.name}.endpoint }
output "cluster_ca"          { value = aws_eks_cluster.${cfg.name}.certificate_authority[0].data }
`;
  }

  return `# Resource type "${cfg.resourceType}" on AWS\n# Add your Terraform configuration here.`;
}

function generateAzureTerraform(cfg: InfraConfig): string {
  const tags = `{ environment = "${cfg.env}", managed_by = "expleo-platform" }`;

  const provider = `
terraform {
  required_providers {
    azurerm = { source = "hashicorp/azurerm", version = "~> 3.0" }
  }
}

provider "azurerm" {
  features {}
  subscription_id = var.subscription_id
}

variable "subscription_id" { type = string }
`;

  if (cfg.resourceType === "vnet") {
    const cidr = cfg.config.cidr ?? "10.1.0.0/16";
    return `${provider}
resource "azurerm_resource_group" "${cfg.name}_rg" {
  name     = "${cfg.name}-rg"
  location = "${cfg.region}"
  tags     = ${tags}
}

resource "azurerm_virtual_network" "${cfg.name}" {
  name                = "${cfg.name}-vnet"
  resource_group_name = azurerm_resource_group.${cfg.name}_rg.name
  location            = azurerm_resource_group.${cfg.name}_rg.location
  address_space       = ["${cidr}"]
  tags                = ${tags}
}

resource "azurerm_subnet" "${cfg.name}_public" {
  name                 = "public-subnet"
  resource_group_name  = azurerm_resource_group.${cfg.name}_rg.name
  virtual_network_name = azurerm_virtual_network.${cfg.name}.name
  address_prefixes     = [cidrsubnet("${cidr}", 8, 0)]
}

resource "azurerm_subnet" "${cfg.name}_private" {
  name                 = "private-subnet"
  resource_group_name  = azurerm_resource_group.${cfg.name}_rg.name
  virtual_network_name = azurerm_virtual_network.${cfg.name}.name
  address_prefixes     = [cidrsubnet("${cidr}", 8, 10)]
}

resource "azurerm_network_security_group" "${cfg.name}_nsg" {
  name                = "${cfg.name}-nsg"
  location            = azurerm_resource_group.${cfg.name}_rg.location
  resource_group_name = azurerm_resource_group.${cfg.name}_rg.name

  security_rule {
    name                       = "AllowHTTPS"
    priority                   = 100
    direction                  = "Inbound"
    access                     = "Allow"
    protocol                   = "Tcp"
    source_port_range          = "*"
    destination_port_range     = "443"
    source_address_prefix      = "*"
    destination_address_prefix = "*"
  }

  security_rule {
    name                       = "DenyAllInbound"
    priority                   = 4096
    direction                  = "Inbound"
    access                     = "Deny"
    protocol                   = "*"
    source_port_range          = "*"
    destination_port_range     = "*"
    source_address_prefix      = "*"
    destination_address_prefix = "*"
  }
  tags = ${tags}
}

output "vnet_id"           { value = azurerm_virtual_network.${cfg.name}.id }
output "resource_group"    { value = azurerm_resource_group.${cfg.name}_rg.name }
output "nsg_id"            { value = azurerm_network_security_group.${cfg.name}_nsg.id }
`;
  }

  if (cfg.resourceType === "vm") {
    return `${provider}
resource "azurerm_public_ip" "${cfg.name}_pip" {
  name                = "${cfg.name}-pip"
  resource_group_name = var.resource_group
  location            = "${cfg.region}"
  allocation_method   = "Static"
  sku                 = "Standard"
  tags                = ${tags}
}

resource "azurerm_network_interface" "${cfg.name}_nic" {
  name                = "${cfg.name}-nic"
  resource_group_name = var.resource_group
  location            = "${cfg.region}"
  ip_configuration {
    name                          = "internal"
    subnet_id                     = var.subnet_id
    private_ip_address_allocation = "Dynamic"
    public_ip_address_id          = azurerm_public_ip.${cfg.name}_pip.id
  }
  tags = ${tags}
}

resource "azurerm_linux_virtual_machine" "${cfg.name}" {
  name                  = "${cfg.name}-vm"
  resource_group_name   = var.resource_group
  location              = "${cfg.region}"
  size                  = "${cfg.config.vmSize ?? "Standard_D2s_v3"}"
  admin_username        = "expleo_admin"
  network_interface_ids = [azurerm_network_interface.${cfg.name}_nic.id]

  admin_ssh_key {
    username   = "expleo_admin"
    public_key = var.ssh_public_key
  }

  os_disk {
    caching              = "ReadWrite"
    storage_account_type = "Premium_LRS"
    disk_size_gb         = ${cfg.config.diskGb ?? 64}
  }

  source_image_reference {
    publisher = "Canonical"
    offer     = "0001-com-ubuntu-server-jammy"
    sku       = "22_04-lts-gen2"
    version   = "latest"
  }

  identity { type = "SystemAssigned" }
  tags = ${tags}
}

variable "resource_group"  { type = string }
variable "subnet_id"       { type = string }
variable "ssh_public_key"  { type = string }

output "vm_id"         { value = azurerm_linux_virtual_machine.${cfg.name}.id }
output "public_ip"     { value = azurerm_public_ip.${cfg.name}_pip.ip_address }
output "principal_id"  { value = azurerm_linux_virtual_machine.${cfg.name}.identity[0].principal_id }
`;
  }

  return `# Resource type "${cfg.resourceType}" on Azure\n# Add your Terraform configuration here.`;
}

function generateGCPTerraform(cfg: InfraConfig): string {
  const labels = `{ environment = "${cfg.env}", managed_by = "expleo-platform" }`;
  const region = cfg.region.toLowerCase().replace(" ", "-");

  const provider = `
terraform {
  required_providers {
    google = { source = "hashicorp/google", version = "~> 5.0" }
  }
}

provider "google" {
  project = var.project_id
  region  = "${region}"
}

variable "project_id" { type = string }
`;

  if (cfg.resourceType === "vnet" || cfg.resourceType === "gce") {
    return `${provider}
# ── VPC Network ───────────────────────────────────────────────────
resource "google_compute_network" "${cfg.name}" {
  name                    = "${cfg.name}-vpc"
  auto_create_subnetworks = false
  project                 = var.project_id
}

resource "google_compute_subnetwork" "${cfg.name}_subnet" {
  name          = "${cfg.name}-subnet"
  ip_cidr_range = "${cfg.config.cidr ?? "10.2.0.0/20"}"
  region        = "${region}"
  network       = google_compute_network.${cfg.name}.id
  project       = var.project_id

  log_config {
    aggregation_interval = "INTERVAL_5_SEC"
    flow_sampling        = 0.5
    metadata             = "INCLUDE_ALL_METADATA"
  }
}

resource "google_compute_firewall" "${cfg.name}_allow_https" {
  name    = "${cfg.name}-allow-https"
  network = google_compute_network.${cfg.name}.name
  project = var.project_id

  allow {
    protocol = "tcp"
    ports    = ["443"]
  }
  source_ranges = ["0.0.0.0/0"]
  target_tags   = ["${cfg.name}-server"]
}

resource "google_compute_firewall" "${cfg.name}_deny_all" {
  name     = "${cfg.name}-deny-all-ingress"
  network  = google_compute_network.${cfg.name}.name
  project  = var.project_id
  priority = 65534

  deny { protocol = "all" }
  direction     = "INGRESS"
  source_ranges = ["0.0.0.0/0"]
}

# ── Service Account + IAM ─────────────────────────────────────────
resource "google_service_account" "${cfg.name}_sa" {
  account_id   = "${cfg.name}-sa"
  display_name = "${cfg.name} Service Account"
  project      = var.project_id
}

resource "google_project_iam_member" "${cfg.name}_logging" {
  project = var.project_id
  role    = "roles/logging.logWriter"
  member  = "serviceAccount:\${google_service_account.${cfg.name}_sa.email}"
}

resource "google_project_iam_member" "${cfg.name}_monitoring" {
  project = var.project_id
  role    = "roles/monitoring.metricWriter"
  member  = "serviceAccount:\${google_service_account.${cfg.name}_sa.email}"
}

output "network_id"         { value = google_compute_network.${cfg.name}.id }
output "subnet_id"          { value = google_compute_subnetwork.${cfg.name}_subnet.id }
output "service_account"    { value = google_service_account.${cfg.name}_sa.email }
`;
  }

  return `# Resource type "${cfg.resourceType}" on GCP\n# Add your Terraform configuration here.`;
}

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get("x-forwarded-for") ?? "unknown";
    const rl = await rateLimitAsync(`iac-generate:${ip}`, 20, 60);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429, headers: getRateLimitHeaders(rl, 20) });
    }

    const body = await req.json();
    const { data: validatedCfg, error: validationError } = validateBody(IacGenerateSchema, body);
    if (validationError) return validationError;
    const cfg: InfraConfig = validatedCfg;

    if (!cfg.provider || !cfg.resourceType || !cfg.name) {
      return NextResponse.json({ error: "provider, resourceType, and name are required" }, { status: 400 });
    }

    let terraform = "";
    if (cfg.provider === "aws") terraform = generateAWSTerraform(cfg);
    else if (cfg.provider === "azure") terraform = generateAzureTerraform(cfg);
    else if (cfg.provider === "gcp") terraform = generateGCPTerraform(cfg);

    // Generate the least-privilege IAM policy summary
    const policies = getIAMPolicySummary(cfg);

    return NextResponse.json({ ok: true, terraform: terraform.trim(), policies });
  } catch (err: unknown) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}

function getIAMPolicySummary(cfg: InfraConfig): { resource: string; action: string; effect: string; condition?: string }[] {
  if (cfg.provider === "aws") {
    if (cfg.resourceType === "vpc" || cfg.resourceType === "ec2") {
      return [
        { resource: `arn:aws:ssm:*:*:parameter/${cfg.name}/*`, action: "ssm:GetParameter, ssm:GetParameters, ssm:GetParametersByPath", effect: "Allow" },
        { resource: `arn:aws:logs:*:*:log-group:/aws/${cfg.name}/*`, action: "logs:CreateLogGroup, logs:CreateLogStream, logs:PutLogEvents", effect: "Allow" },
        { resource: "arn:aws:ec2:*:*:instance/*", action: "ec2:DescribeInstances, ec2:DescribeTags", effect: "Allow", condition: `aws:ResourceTag/Name == ${cfg.name}` },
      ];
    }
    if (cfg.resourceType === "rds") {
      return [
        { resource: `arn:aws:secretsmanager:*:*:secret:${cfg.name}/*`, action: "secretsmanager:GetSecretValue", effect: "Allow" },
        { resource: `arn:aws:rds:*:*:db:${cfg.name}`, action: "rds:DescribeDBInstances, rds:ListTagsForResource", effect: "Allow" },
        { resource: `arn:aws:kms:*:*:key/*`, action: "kms:Decrypt, kms:GenerateDataKey", effect: "Allow", condition: "aws:ResourceTag/Environment == " + cfg.env },
      ];
    }
    if (cfg.resourceType === "eks") {
      return [
        { resource: `arn:aws:eks:*:*:cluster/${cfg.name}`, action: "eks:DescribeCluster, eks:ListNodegroups", effect: "Allow" },
        { resource: "arn:aws:ecr:*:*:repository/*", action: "ecr:GetDownloadUrlForLayer, ecr:BatchGetImage, ecr:GetAuthorizationToken", effect: "Allow" },
        { resource: "arn:aws:ec2:*:*:*", action: "ec2:DescribeInstances, ec2:DescribeSecurityGroups, ec2:DescribeSubnets, ec2:DescribeVpcs", effect: "Allow" },
      ];
    }
  }
  if (cfg.provider === "azure") {
    return [
      { resource: `/subscriptions/{sub}/resourceGroups/${cfg.name}-rg`, action: "Microsoft.Compute/virtualMachines/read", effect: "Allow" },
      { resource: `/subscriptions/{sub}/resourceGroups/${cfg.name}-rg`, action: "Microsoft.Network/virtualNetworks/read", effect: "Allow" },
      { resource: `/subscriptions/{sub}/resourceGroups/${cfg.name}-rg/providers/Microsoft.KeyVault/vaults/*`, action: "Microsoft.KeyVault/vaults/secrets/read", effect: "Allow" },
    ];
  }
  if (cfg.provider === "gcp") {
    return [
      { resource: `projects/${cfg.config.projectId ?? "PROJECT_ID"}`, action: "logging.logEntries.create", effect: "Allow" },
      { resource: `projects/${cfg.config.projectId ?? "PROJECT_ID"}`, action: "monitoring.timeSeries.create", effect: "Allow" },
      { resource: `projects/${cfg.config.projectId ?? "PROJECT_ID"}/serviceAccounts/${cfg.name}-sa@*`, action: "iam.serviceAccounts.actAs", effect: "Allow" },
    ];
  }
  return [];
}
