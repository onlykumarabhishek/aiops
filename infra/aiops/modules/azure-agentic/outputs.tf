output "action_group_id" { value = azurerm_monitor_action_group.remediation.id }
output "function_app_name" { value = azurerm_linux_function_app.rca.name }
output "automation_account_name" { value = azurerm_automation_account.this.name }
