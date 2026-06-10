resource "aws_secretsmanager_secret" "nextauth_secret" {
  name                    = "${local.name_prefix}/nextauth-secret"
  description             = "NextAuth.js JWT signing secret"
  recovery_window_in_days = 7

  tags = { Name = "${local.name_prefix}/nextauth-secret" }
}

resource "aws_secretsmanager_secret_version" "nextauth_secret" {
  secret_id     = aws_secretsmanager_secret.nextauth_secret.id
  secret_string = var.nextauth_secret
}

resource "aws_secretsmanager_secret" "creds_encryption_key" {
  name                    = "${local.name_prefix}/creds-encryption-key"
  description             = "AES-256 key for encrypting stored cloud credentials"
  recovery_window_in_days = 7

  tags = { Name = "${local.name_prefix}/creds-encryption-key" }
}

resource "aws_secretsmanager_secret_version" "creds_encryption_key" {
  secret_id     = aws_secretsmanager_secret.creds_encryption_key.id
  secret_string = var.creds_encryption_key
}

resource "aws_secretsmanager_secret" "seed_admin_password" {
  name                    = "${local.name_prefix}/seed-admin-password"
  description             = "Initial platform admin password seeded on first boot"
  recovery_window_in_days = 7

  tags = { Name = "${local.name_prefix}/seed-admin-password" }
}

resource "aws_secretsmanager_secret_version" "seed_admin_password" {
  secret_id     = aws_secretsmanager_secret.seed_admin_password.id
  secret_string = var.seed_admin_password
}

resource "aws_secretsmanager_secret" "database_url" {
  name                    = "${local.name_prefix}/database-url"
  description             = "Full PostgreSQL connection URL for Prisma"
  recovery_window_in_days = 7

  tags = { Name = "${local.name_prefix}/database-url" }
}

resource "aws_secretsmanager_secret_version" "database_url" {
  secret_id = aws_secretsmanager_secret.database_url.id
  secret_string = "postgresql://${var.db_username}:${var.db_password}@${aws_db_instance.main.address}:${aws_db_instance.main.port}/${var.db_name}?schema=public"

  depends_on = [aws_db_instance.main]
}
