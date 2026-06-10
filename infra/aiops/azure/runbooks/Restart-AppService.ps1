<#
  AIOps remediation runbook — restart an App Service AFTER human approval.
  Human-in-the-loop and kill switch are enforced via Automation variables:
    aiops-automation-enabled  : 'enabled' | 'disabled'   (master kill switch)
    aiops-approval-granted     : 'true' | 'false'         (an approver flips to 'true')
#>
param(
    [Parameter(Mandatory = $true)][string]$ResourceGroupName,
    [Parameter(Mandatory = $true)][string]$AppServiceName,
    [string]$Reason = "AIOps-suggested remediation"
)

$ErrorActionPreference = "Stop"

$enabled = Get-AutomationVariable -Name 'aiops-automation-enabled'
if ($enabled -ne 'enabled') {
    Write-Output "Automation disabled by kill switch; aborting."
    return
}

$approved = Get-AutomationVariable -Name 'aiops-approval-granted'
if ($approved -ne 'true') {
    Write-Output "Awaiting human approval (set 'aiops-approval-granted' = 'true'); aborting."
    return
}

# Use the Automation account's system-assigned managed identity.
Connect-AzAccount -Identity | Out-Null
Write-Output "Restarting $AppServiceName in $ResourceGroupName. Reason: $Reason"
Restart-AzWebApp -ResourceGroupName $ResourceGroupName -Name $AppServiceName

# One-shot: reset approval so a future action needs fresh sign-off.
Set-AutomationVariable -Name 'aiops-approval-granted' -Value 'false'
Write-Output "Remediation complete; approval reset."
