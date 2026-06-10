locals {
  sa_name = substr(lower(replace("${var.name_prefix}func", "-", "")), 0, 22)
}

# --- RCA Function App ---
resource "azurerm_storage_account" "fn" {
  #checkov:skip=CKV_AZURE_59:Functions consumption plan needs the backing storage account reachable
  #checkov:skip=CKV_AZURE_33:Backing store for the Functions runtime, not customer data
  #checkov:skip=CKV2_AZURE_40:Functions consumption plan uses the storage access key
  #checkov:skip=CKV2_AZURE_33:Private endpoint needs Premium plan + VNet; out of scope for the pilot
  #checkov:skip=CKV2_AZURE_1:Azure-managed encryption by default; add a Key Vault CMK for production
  name                            = local.sa_name
  resource_group_name             = var.resource_group_name
  location                        = var.location
  account_tier                    = "Standard"
  account_replication_type        = "GRS"
  min_tls_version                 = "TLS1_2"
  allow_nested_items_to_be_public = false
  shared_access_key_enabled       = true
  tags                            = var.tags

  sas_policy {
    expiration_period = "00.01:00:00"
  }

  blob_properties {
    delete_retention_policy {
      days = 7
    }
  }

  queue_properties {
    logging {
      delete                = true
      read                  = true
      write                 = true
      version               = "1.0"
      retention_policy_days = 7
    }
  }
}

resource "azurerm_service_plan" "fn" {
  #checkov:skip=CKV_AZURE_225:Y1 consumption plan does not support zone redundancy
  #checkov:skip=CKV_AZURE_212:Consumption plan auto-scales; per-instance minimums are not applicable
  name                = "${var.name_prefix}-fn-plan"
  resource_group_name = var.resource_group_name
  location            = var.location
  os_type             = "Linux"
  sku_name            = "Y1"
  tags                = var.tags
}

resource "azurerm_linux_function_app" "rca" {
  #checkov:skip=CKV_AZURE_221:Disabling public access needs a Premium plan + VNet; enable for production
  name                       = "${var.name_prefix}-rca-fn"
  resource_group_name        = var.resource_group_name
  location                   = var.location
  service_plan_id            = azurerm_service_plan.fn.id
  storage_account_name       = azurerm_storage_account.fn.name
  storage_account_access_key = azurerm_storage_account.fn.primary_access_key
  https_only                 = true

  identity {
    type = "SystemAssigned"
  }

  site_config {
    application_stack {
      python_version = "3.12"
    }
  }

  app_settings = {
    FUNCTIONS_WORKER_RUNTIME = "python"
    RCA_MODE                 = var.rca_mode
    MCP_ENDPOINT             = var.mcp_endpoint
    AZURE_OPENAI_ENDPOINT    = var.azure_openai_endpoint
    AZURE_OPENAI_DEPLOYMENT  = var.azure_openai_deployment
    AZURE_OPENAI_API_VERSION = var.azure_openai_api_version
  }

  tags = var.tags
}

# --- Automation account + approval-guarded remediation runbook ---
resource "azurerm_automation_account" "this" {
  name                          = "${var.name_prefix}-aa"
  resource_group_name           = var.resource_group_name
  location                      = var.location
  sku_name                      = "Basic"
  public_network_access_enabled = false
  tags                          = var.tags

  identity {
    type = "SystemAssigned"
  }
}

resource "azurerm_automation_variable_string" "kill_switch" {
  #checkov:skip=CKV_AZURE_73:Non-sensitive operational flag (enabled|disabled)
  name                    = "aiops-automation-enabled"
  resource_group_name     = var.resource_group_name
  automation_account_name = azurerm_automation_account.this.name
  value                   = "enabled"
}

resource "azurerm_automation_variable_string" "approval" {
  #checkov:skip=CKV_AZURE_73:Non-sensitive operational flag (true|false)
  name                    = "aiops-approval-granted"
  resource_group_name     = var.resource_group_name
  automation_account_name = azurerm_automation_account.this.name
  value                   = "false"
}

resource "azurerm_automation_runbook" "restart" {
  name                    = "${var.name_prefix}-Restart-AppService"
  resource_group_name     = var.resource_group_name
  location                = var.location
  automation_account_name = azurerm_automation_account.this.name
  log_verbose             = true
  log_progress            = true
  runbook_type            = "PowerShell"
  content                 = file(var.runbook_file)
  tags                    = var.tags
}

resource "azurerm_automation_webhook" "restart" {
  name                    = "${var.name_prefix}-restart-webhook"
  resource_group_name     = var.resource_group_name
  automation_account_name = azurerm_automation_account.this.name
  expiry_time             = var.webhook_expiry
  enabled                 = true
  runbook_name            = azurerm_automation_runbook.restart.name
}

# --- Remediation action group: alert -> runbook webhook ---
resource "azurerm_monitor_action_group" "remediation" {
  name                = "${var.name_prefix}-remediation-ag"
  resource_group_name = var.resource_group_name
  short_name          = "aiopsrem"

  automation_runbook_receiver {
    name                    = "restart-appservice"
    automation_account_id   = azurerm_automation_account.this.id
    runbook_name            = azurerm_automation_runbook.restart.name
    webhook_resource_id     = azurerm_automation_webhook.restart.id
    service_uri             = azurerm_automation_webhook.restart.uri
    is_global_runbook       = false
    use_common_alert_schema = true
  }
}

# Grant the Function App's managed identity access to the client's Azure OpenAI resource.
resource "azurerm_role_assignment" "openai" {
  count                = var.azure_openai_resource_id == "" ? 0 : 1
  scope                = var.azure_openai_resource_id
  role_definition_name = "Cognitive Services OpenAI User"
  principal_id         = azurerm_linux_function_app.rca.identity[0].principal_id
}
