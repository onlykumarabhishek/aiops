variable "aws_region" {
  description = "AWS region to deploy into"
  type        = string
  default     = "us-east-1"
}

variable "project_name" {
  description = "Project name prefix for all resources"
  type        = string
  default     = "expleo"
}

variable "environment" {
  description = "Deployment environment (dev, staging, prod)"
  type        = string
  default     = "prod"
}

variable "app_port" {
  description = "Port the container listens on"
  type        = number
  default     = 3001
}

# ── VPC ──────────────────────────────────────────────────────────────────────

variable "vpc_cidr" {
  description = "CIDR block for the VPC"
  type        = string
  default     = "10.0.0.0/16"
}

variable "availability_zones" {
  description = "List of AZs to spread subnets across"
  type        = list(string)
  default     = ["us-east-1a", "us-east-1b"]
}

variable "public_subnet_cidrs" {
  description = "CIDR blocks for public subnets"
  type        = list(string)
  default     = ["10.0.1.0/24", "10.0.2.0/24"]
}

variable "private_subnet_cidrs" {
  description = "CIDR blocks for private subnets"
  type        = list(string)
  default     = ["10.0.3.0/24", "10.0.4.0/24"]
}

# ── ECS ───────────────────────────────────────────────────────────────────────

variable "container_cpu" {
  description = "Fargate task CPU units (256 | 512 | 1024 | 2048 | 4096)"
  type        = number
  default     = 512
}

variable "container_memory" {
  description = "Fargate task memory in MiB"
  type        = number
  default     = 1024
}

variable "desired_count" {
  description = "Number of running ECS task replicas"
  type        = number
  default     = 1
}

# ── RDS ───────────────────────────────────────────────────────────────────────

variable "db_instance_class" {
  description = "RDS instance class"
  type        = string
  default     = "db.t3.micro"
}

variable "db_name" {
  description = "PostgreSQL database name"
  type        = string
  default     = "expleo"
}

variable "db_username" {
  description = "PostgreSQL master username"
  type        = string
  default     = "expleo_admin"
}

variable "db_password" {
  description = "PostgreSQL master password — store in tfvars or pass via TF_VAR_db_password"
  type        = string
  sensitive   = true
}

# ── App secrets ───────────────────────────────────────────────────────────────

variable "nextauth_secret" {
  description = "NextAuth.js secret (generate: openssl rand -base64 32)"
  type        = string
  sensitive   = true
}

variable "creds_encryption_key" {
  description = "64 hex chars for AES-256 cloud-credential encryption (generate: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\")"
  type        = string
  sensitive   = true
}

variable "seed_admin_email" {
  description = "Email for the initial admin user seeded on first boot"
  type        = string
  default     = "admin@expleo.cloud"
}

variable "seed_admin_password" {
  description = "Password for the initial admin user"
  type        = string
  sensitive   = true
}

variable "seed_admin_name" {
  description = "Display name for the initial admin user"
  type        = string
  default     = "Platform Admin"
}

variable "seed_admin_org" {
  description = "Organisation name for the initial admin user"
  type        = string
  default     = "Expleo Cloud"
}

# ── HTTPS ─────────────────────────────────────────────────────────────────────

variable "acm_certificate_arn" {
  description = "ARN of an ACM certificate for HTTPS on the ALB. Leave empty to use HTTP only."
  type        = string
  default     = ""
}

# ── Autoscaling ───────────────────────────────────────────────────────────────

variable "autoscaling_min_capacity" {
  description = "Minimum number of ECS tasks"
  type        = number
  default     = 1
}

variable "autoscaling_max_capacity" {
  description = "Maximum number of ECS tasks"
  type        = number
  default     = 4
}

variable "autoscaling_cpu_target" {
  description = "Target CPU utilisation (%) to scale on"
  type        = number
  default     = 70
}

variable "autoscaling_memory_target" {
  description = "Target memory utilisation (%) to scale on"
  type        = number
  default     = 75
}
