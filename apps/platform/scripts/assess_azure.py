#!/usr/bin/env python3
"""
Cloud Maturity Assessment Runner — Azure
=========================================
Requires ONLY Reader + Security Reader roles on the target subscription.
Recommended Azure RBAC:
  - Reader (built-in)
  - Security Reader (built-in)
  - Cost Management Reader (built-in, for budget checks)

Usage:
  python assess_azure.py \
    --tenant-id xxxx \
    --client-id xxxx \
    --client-secret xxxx \
    --subscription-id xxxx \
    --checks '[...]' \
    --output report.json

Dependencies:
  pip install azure-identity azure-mgmt-resource azure-mgmt-network \
              azure-mgmt-storage azure-mgmt-sql azure-mgmt-keyvault \
              azure-mgmt-security azure-mgmt-compute azure-mgmt-costmanagement \
              azure-mgmt-monitor azure-mgmt-authorization msgraph-sdk
"""

import argparse
import json
import sys
import traceback
from typing import Any, Dict, List, Optional

try:
    from azure.identity import ClientSecretCredential
    from azure.mgmt.resource import ResourceManagementClient
    from azure.mgmt.network import NetworkManagementClient
    from azure.mgmt.storage import StorageManagementClient
    from azure.mgmt.compute import ComputeManagementClient
    from azure.mgmt.authorization import AuthorizationManagementClient
except ImportError:
    print(json.dumps({"error": "Azure SDK not installed. Run: pip install azure-identity azure-mgmt-resource azure-mgmt-network azure-mgmt-storage azure-mgmt-compute azure-mgmt-authorization"}))
    sys.exit(1)

# Optional SDKs — gracefully degrade if not installed
try:
    from azure.mgmt.keyvault import KeyVaultManagementClient
    HAS_KEYVAULT = True
except ImportError:
    HAS_KEYVAULT = False

try:
    from azure.mgmt.security import SecurityCenter
    HAS_SECURITY = True
except ImportError:
    HAS_SECURITY = False

try:
    from azure.mgmt.sql import SqlManagementClient
    HAS_SQL = True
except ImportError:
    HAS_SQL = False

try:
    from azure.mgmt.monitor import MonitorManagementClient
    HAS_MONITOR = True
except ImportError:
    HAS_MONITOR = False


# ─── Result helpers ───────────────────────────────────────────────────────────

def passed(check_id: str, detail: str, resources: Optional[List[str]] = None) -> Dict:
    return {"checkId": check_id, "status": "pass", "detail": detail, "resourceIds": resources or []}

def failed(check_id: str, detail: str, resources: Optional[List[str]] = None) -> Dict:
    return {"checkId": check_id, "status": "fail", "detail": detail, "resourceIds": resources or []}

def warning(check_id: str, detail: str, resources: Optional[List[str]] = None) -> Dict:
    return {"checkId": check_id, "status": "warn", "detail": detail, "resourceIds": resources or []}

def skipped(check_id: str, reason: str) -> Dict:
    return {"checkId": check_id, "status": "skip", "detail": reason, "resourceIds": []}


# ─── Identity & Access checks ─────────────────────────────────────────────────

def check_azure_mfa_admins(credential, subscription_id: str) -> Dict:
    """Check MFA — requires Graph API access, so we check RBAC owner count as proxy"""
    try:
        auth_client = AuthorizationManagementClient(credential, subscription_id)
        owners = []
        for assignment in auth_client.role_assignments.list_for_subscription():
            if assignment.role_definition_id and "Owner" in str(assignment.role_definition_id):
                owners.append(assignment.principal_id)
        if len(owners) <= 3:
            return passed("az-mfa-admins", f"{len(owners)} subscription Owner(s) found — MFA review recommended for each")
        return warning("az-mfa-admins", f"{len(owners)} subscription Owners found — verify MFA is enforced via Conditional Access", owners[:10])
    except Exception as e:
        return skipped("az-mfa-admins", f"Authorization access denied: {str(e)[:100]}")


def check_azure_pim(credential, subscription_id: str) -> Dict:
    return skipped("az-pim-enabled", "PIM check requires Azure AD Premium P2 and Graph API — manual review recommended")


def check_azure_legacy_auth(credential, subscription_id: str) -> Dict:
    return skipped("az-no-legacy-auth", "Legacy auth block check requires Conditional Access Graph API — manual review recommended")


def check_azure_rbac_owners(credential, subscription_id: str) -> Dict:
    try:
        auth_client = AuthorizationManagementClient(credential, subscription_id)
        owners = []
        for assignment in auth_client.role_assignments.list_for_subscription():
            rd_id = assignment.role_definition_id or ""
            if rd_id.endswith("/providers/Microsoft.Authorization/roleDefinitions/8e3af657-a8ff-443c-a75c-2fe8c4bcb635"):
                owners.append(assignment.principal_id)
        if len(owners) <= 3:
            return passed("az-rbac-least-priv", f"Only {len(owners)} subscription Owner(s) assigned — good practice")
        return failed("az-rbac-least-priv", f"{len(owners)} subscription Owners found (recommend <= 3)", owners[:10])
    except Exception as e:
        return skipped("az-rbac-least-priv", f"Authorization access denied: {str(e)[:100]}")


# ─── Network Security checks ──────────────────────────────────────────────────

def check_azure_nsg_open(credential, subscription_id: str) -> Dict:
    try:
        network = NetworkManagementClient(credential, subscription_id)
        risky = []
        for nsg in network.network_security_groups.list_all():
            for rule in (nsg.security_rules or []):
                if (rule.direction == "Inbound" and
                    rule.access == "Allow" and
                    rule.source_address_prefix in ("*", "Internet", "0.0.0.0/0") and
                    rule.destination_address_prefix == "*"):
                    risky.append(f"{nsg.name}/{rule.name}")
        if not risky:
            return passed("az-nsg-all-open", "No NSGs with unrestricted inbound Internet access")
        return failed("az-nsg-all-open", f"{len(risky)} NSG rule(s) allow all inbound from Internet", risky[:10])
    except Exception as e:
        return skipped("az-nsg-all-open", f"Network access denied: {str(e)[:100]}")


def check_azure_ddos(credential, subscription_id: str) -> Dict:
    try:
        network = NetworkManagementClient(credential, subscription_id)
        plans = list(network.ddos_protection_plans.list())
        if plans:
            return passed("az-ddos-standard", f"{len(plans)} DDoS Protection plan(s) found")
        return warning("az-ddos-standard", "No DDoS Standard Protection plans found — VNets are using Basic only")
    except Exception as e:
        return skipped("az-ddos-standard", f"Network access denied: {str(e)[:100]}")


def check_azure_private_endpoints(credential, subscription_id: str) -> Dict:
    try:
        network = NetworkManagementClient(credential, subscription_id)
        endpoints = list(network.private_endpoints.list_by_subscription())
        if endpoints:
            return passed("az-private-endpoints", f"{len(endpoints)} private endpoint(s) configured for PaaS services")
        return warning("az-private-endpoints", "No private endpoints found — PaaS services may be using public access")
    except Exception as e:
        return skipped("az-private-endpoints", f"Network access denied: {str(e)[:100]}")


# ─── Data Protection checks ───────────────────────────────────────────────────

def check_azure_keyvault_softdelete(credential, subscription_id: str) -> Dict:
    if not HAS_KEYVAULT:
        return skipped("az-keyvault-softdelete", "azure-mgmt-keyvault not installed")
    try:
        kv_client = KeyVaultManagementClient(credential, subscription_id)
        no_softdelete = []
        for vault in kv_client.vaults.list_by_subscription():
            props = vault.properties
            if not (props and props.enable_soft_delete):
                no_softdelete.append(vault.name)
        if not no_softdelete:
            return passed("az-keyvault-softdelete", "All Key Vaults have soft-delete enabled")
        return failed("az-keyvault-softdelete", f"{len(no_softdelete)} Key Vault(s) lack soft-delete", no_softdelete)
    except Exception as e:
        return skipped("az-keyvault-softdelete", f"KeyVault access denied: {str(e)[:100]}")


def check_azure_storage_https(credential, subscription_id: str) -> Dict:
    try:
        storage = StorageManagementClient(credential, subscription_id)
        non_https = []
        for acct in storage.storage_accounts.list():
            if not acct.enable_https_traffic_only:
                non_https.append(acct.name)
        if not non_https:
            return passed("az-storage-https", "All storage accounts enforce HTTPS-only")
        return failed("az-storage-https", f"{len(non_https)} storage account(s) allow non-HTTPS traffic", non_https)
    except Exception as e:
        return skipped("az-storage-https", f"Storage access denied: {str(e)[:100]}")


def check_azure_sql_tde(credential, subscription_id: str) -> Dict:
    if not HAS_SQL:
        return skipped("az-sql-tde", "azure-mgmt-sql not installed")
    try:
        sql_client = SqlManagementClient(credential, subscription_id)
        issues = []
        for server in sql_client.servers.list():
            rg = server.id.split("/")[4]
            for db in sql_client.databases.list_by_server(rg, server.name):
                if db.name == "master":
                    continue
                try:
                    tde = sql_client.transparent_data_encryptions.get(rg, server.name, db.name, "current")
                    if tde.status != "Enabled":
                        issues.append(f"{server.name}/{db.name}")
                except Exception:
                    issues.append(f"{server.name}/{db.name} (unable to check)")
        if not issues:
            return passed("az-sql-tde", "TDE is enabled on all Azure SQL databases")
        return failed("az-sql-tde", f"{len(issues)} database(s) lack TDE", issues)
    except Exception as e:
        return skipped("az-sql-tde", f"SQL access denied: {str(e)[:100]}")


# ─── Defender for Cloud checks ─────────────────────────────────────────────────

def check_azure_defender(credential, subscription_id: str) -> Dict:
    if not HAS_SECURITY:
        return skipped("az-defender-enabled", "azure-mgmt-security not installed")
    try:
        sec = SecurityCenter(credential, subscription_id, asc_location="centralus")
        pricings = list(sec.pricings.list().value) if hasattr(sec.pricings.list(), 'value') else []
        enabled = [p.name for p in pricings if getattr(p, 'pricing_tier', '') == 'Standard']
        if len(enabled) >= 3:
            return passed("az-defender-enabled", f"Defender enabled for: {', '.join(enabled[:5])}")
        return warning("az-defender-enabled", f"Only {len(enabled)} Defender plan(s) enabled (recommend Servers, Storage, SQL, K8s)")
    except Exception as e:
        return skipped("az-defender-enabled", f"Security Center access denied: {str(e)[:100]}")


def check_azure_secure_score(credential, subscription_id: str) -> Dict:
    if not HAS_SECURITY:
        return skipped("az-secure-score", "azure-mgmt-security not installed")
    try:
        sec = SecurityCenter(credential, subscription_id, asc_location="centralus")
        scores = list(sec.secure_scores.list())
        if scores:
            score = scores[0]
            pct = getattr(score, 'percentage', 0) or 0
            current = getattr(score.current_score if hasattr(score, 'current_score') else score, 'current', 0)
            if pct >= 0.7 or current >= 70:
                return passed("az-secure-score", f"Secure Score: {pct*100:.0f}%")
            return warning("az-secure-score", f"Secure Score: {pct*100:.0f}% (target >= 70%)")
        return skipped("az-secure-score", "Unable to retrieve Secure Score")
    except Exception as e:
        return skipped("az-secure-score", f"Security Center access denied: {str(e)[:100]}")


# ─── Cost Management checks ───────────────────────────────────────────────────

def check_azure_budgets(credential, subscription_id: str) -> Dict:
    if not HAS_MONITOR:
        return skipped("az-budgets", "azure-mgmt-monitor not installed")
    try:
        # Budgets are under consumption/cost management
        from azure.mgmt.consumption import ConsumptionManagementClient
        consumption = ConsumptionManagementClient(credential, subscription_id)
        scope = f"/subscriptions/{subscription_id}"
        budgets = list(consumption.budgets.list(scope))
        if budgets:
            return passed("az-budgets", f"{len(budgets)} budget(s) configured on subscription")
        return failed("az-budgets", "No budgets configured on this subscription")
    except ImportError:
        return skipped("az-budgets", "azure-mgmt-consumption not installed")
    except Exception as e:
        return skipped("az-budgets", f"Consumption access denied: {str(e)[:100]}")


def check_azure_advisor_cost(credential, subscription_id: str) -> Dict:
    try:
        from azure.mgmt.advisor import AdvisorManagementClient
        advisor = AdvisorManagementClient(credential, subscription_id)
        recs = [r for r in advisor.recommendations.list() if r.category == "Cost" and r.impact == "High"]
        if not recs:
            return passed("az-advisor-cost", "No high-impact cost recommendations from Azure Advisor")
        return warning("az-advisor-cost", f"{len(recs)} high-impact cost recommendation(s) from Advisor", [r.short_description.problem[:60] for r in recs[:5] if r.short_description])
    except ImportError:
        return skipped("az-advisor-cost", "azure-mgmt-advisor not installed")
    except Exception as e:
        return skipped("az-advisor-cost", f"Advisor access denied: {str(e)[:100]}")


def check_azure_unattached_disks(credential, subscription_id: str) -> Dict:
    try:
        compute = ComputeManagementClient(credential, subscription_id)
        unattached = []
        for disk in compute.disks.list():
            if disk.disk_state == "Unattached":
                unattached.append(f"{disk.name} ({disk.disk_size_gb}GB)")
        if not unattached:
            return passed("az-unattached-disks", "No unattached managed disks found")
        return warning("az-unattached-disks", f"{len(unattached)} unattached disk(s) incurring cost", unattached[:10])
    except Exception as e:
        return skipped("az-unattached-disks", f"Compute access denied: {str(e)[:100]}")


# ─── Check registry ───────────────────────────────────────────────────────────

CHECK_REGISTRY = {
    "check_azure_mfa_admins":           check_azure_mfa_admins,
    "check_azure_pim":                  check_azure_pim,
    "check_azure_legacy_auth":          check_azure_legacy_auth,
    "check_azure_rbac_owners":          check_azure_rbac_owners,
    "check_azure_nsg_open":             check_azure_nsg_open,
    "check_azure_ddos":                 check_azure_ddos,
    "check_azure_private_endpoints":    check_azure_private_endpoints,
    "check_azure_keyvault_softdelete":  check_azure_keyvault_softdelete,
    "check_azure_storage_https":        check_azure_storage_https,
    "check_azure_sql_tde":              check_azure_sql_tde,
    "check_azure_defender":             check_azure_defender,
    "check_azure_secure_score":         check_azure_secure_score,
    "check_azure_budgets":              check_azure_budgets,
    "check_azure_advisor_cost":         check_azure_advisor_cost,
    "check_azure_unattached_disks":     check_azure_unattached_disks,
}


# ─── Main runner ──────────────────────────────────────────────────────────────

def run_assessment(tenant_id: str, client_id: str, client_secret: str,
                   subscription_id: str, template_checks: List[Dict]) -> Dict:
    try:
        credential = ClientSecretCredential(tenant_id, client_id, client_secret)
        # Validate credentials
        resource_client = ResourceManagementClient(credential, subscription_id)
        # Quick validation — list resource groups
        rgs = list(resource_client.resource_groups.list())
    except Exception as e:
        return {"error": f"Credential validation failed: {e}"}

    results: Dict[str, Dict] = {}
    for check in template_checks:
        fn_name = check["pythonFn"]
        fn = CHECK_REGISTRY.get(fn_name)
        if fn:
            try:
                results[fn_name] = fn(credential, subscription_id)
            except Exception as e:
                results[fn_name] = skipped(check["id"], f"Unexpected error: {str(e)[:120]}")
        else:
            results[fn_name] = skipped(check["id"], f"Check function '{fn_name}' not implemented in Azure runner")

    return {"subscriptionId": subscription_id, "resourceGroups": len(rgs), "results": results}


def main():
    parser = argparse.ArgumentParser(description="Azure Cloud Maturity Assessment Runner (read-only)")
    parser.add_argument("--tenant-id",       required=True, help="Azure AD Tenant ID")
    parser.add_argument("--client-id",       required=True, help="App Registration Client ID")
    parser.add_argument("--client-secret",   required=True, help="App Registration Client Secret")
    parser.add_argument("--subscription-id", required=True, help="Azure Subscription ID")
    parser.add_argument("--checks",          required=True, help="JSON array of check objects from template")
    parser.add_argument("--output",          default="-",   help="Output file path (- for stdout)")
    args = parser.parse_args()

    try:
        checks = json.loads(args.checks)
    except json.JSONDecodeError as e:
        print(json.dumps({"error": f"Invalid checks JSON: {e}"}))
        sys.exit(1)

    output = run_assessment(args.tenant_id, args.client_id, args.client_secret,
                            args.subscription_id, checks)

    result_json = json.dumps(output, indent=2, default=str)
    if args.output == "-":
        print(result_json)
    else:
        with open(args.output, "w") as f:
            f.write(result_json)


if __name__ == "__main__":
    main()
