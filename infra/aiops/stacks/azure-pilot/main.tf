locals {
  name_prefix = "${var.project}-${var.environment}"
  tags = merge(var.tags, {
    "aiops-managed" = "true"
    environment     = var.environment
  })
}

resource "azurerm_resource_group" "this" {
  name     = "${local.name_prefix}-aiops-rg"
  location = var.location
  tags     = local.tags
}

module "agentic" {
  source              = "../../modules/azure-agentic"
  name_prefix         = local.name_prefix
  location            = var.location
  resource_group_name = azurerm_resource_group.this.name
  rca_mode                 = var.rca_mode
  mcp_endpoint             = var.mcp_endpoint
  runbook_file             = "${path.module}/../../azure/runbooks/Restart-AppService.ps1"
  azure_openai_endpoint    = var.azure_openai_endpoint
  azure_openai_deployment  = var.azure_openai_deployment
  azure_openai_resource_id = var.azure_openai_resource_id
  tags                     = local.tags
}

module "aiops" {
  source                 = "../../modules/azure-aiops"
  name_prefix            = local.name_prefix
  workload               = var.workload
  location               = var.location
  resource_group_name    = azurerm_resource_group.this.name
  resource_group_id      = azurerm_resource_group.this.id
  notification_emails    = var.notification_emails
  latency_slo_ms         = var.latency_slo_ms
  monthly_budget         = var.monthly_budget
  extra_action_group_ids = [module.agentic.action_group_id]
  tags                   = local.tags
}
