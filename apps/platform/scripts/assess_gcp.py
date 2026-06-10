#!/usr/bin/env python3
"""
Cloud Maturity Assessment Runner — GCP
=======================================
Requires ONLY Viewer + Security Reviewer roles on the target project.
Recommended GCP IAM roles:
  - roles/viewer (basic)
  - roles/iam.securityReviewer
  - roles/billing.viewer (for budget checks)

Usage:
  python assess_gcp.py \
    --project-id my-project \
    --credentials /path/to/service-account.json \
    --checks '[...]' \
    --output report.json

Dependencies:
  pip install google-cloud-resource-manager google-cloud-compute \
              google-cloud-storage google-cloud-iam google-cloud-logging \
              google-cloud-securitycenter google-cloud-billing-budgets \
              google-cloud-sql-admin google-auth
"""

import argparse
import json
import os
import sys
import tempfile
from datetime import datetime, timezone, timedelta
from typing import Any, Dict, List, Optional

try:
    from google.oauth2 import service_account
    from google.auth.credentials import Credentials
except ImportError:
    print(json.dumps({"error": "google-auth not installed. Run: pip install google-auth"}))
    sys.exit(1)

# Optional SDKs — gracefully degrade if not installed
try:
    from google.cloud import compute_v1
    HAS_COMPUTE = True
except ImportError:
    HAS_COMPUTE = False

try:
    from google.cloud import storage
    HAS_STORAGE = True
except ImportError:
    HAS_STORAGE = False

try:
    from google.cloud.resourcemanager_v3 import ProjectsClient
    HAS_RESOURCE_MANAGER = True
except ImportError:
    HAS_RESOURCE_MANAGER = False

try:
    from google.cloud import logging as cloud_logging
    HAS_LOGGING = True
except ImportError:
    HAS_LOGGING = False

try:
    from google.cloud import securitycenter_v1
    HAS_SCC = True
except ImportError:
    HAS_SCC = False

try:
    from google.iam.v1 import iam_policy_pb2
    HAS_IAM = True
except ImportError:
    HAS_IAM = False


# ─── Result helpers ───────────────────────────────────────────────────────────

def passed(check_id: str, detail: str, resources: Optional[List[str]] = None) -> Dict:
    return {"checkId": check_id, "status": "pass", "detail": detail, "resourceIds": resources or []}

def failed(check_id: str, detail: str, resources: Optional[List[str]] = None) -> Dict:
    return {"checkId": check_id, "status": "fail", "detail": detail, "resourceIds": resources or []}

def warning(check_id: str, detail: str, resources: Optional[List[str]] = None) -> Dict:
    return {"checkId": check_id, "status": "warn", "detail": detail, "resourceIds": resources or []}

def skipped(check_id: str, reason: str) -> Dict:
    return {"checkId": check_id, "status": "skip", "detail": reason, "resourceIds": []}


# ─── IAM & Organisation checks ────────────────────────────────────────────────

def check_gcp_iam_all_users(credentials, project_id: str) -> Dict:
    """Check for allUsers or allAuthenticatedUsers in IAM bindings"""
    try:
        from google.cloud import resourcemanager_v3
        client = resourcemanager_v3.ProjectsClient(credentials=credentials)
        request = {"resource": f"projects/{project_id}"}
        policy = client.get_iam_policy(request=request)
        risky = []
        for binding in policy.bindings:
            for member in binding.members:
                if member in ("allUsers", "allAuthenticatedUsers"):
                    risky.append(f"{binding.role} -> {member}")
        if not risky:
            return passed("gcp-no-allUsers", "No IAM bindings with allUsers or allAuthenticatedUsers")
        return failed("gcp-no-allUsers", f"{len(risky)} IAM binding(s) grant access to allUsers/allAuthenticatedUsers", risky)
    except Exception as e:
        return skipped("gcp-no-allUsers", f"IAM access denied: {str(e)[:100]}")


def check_gcp_org_policies(credentials, project_id: str) -> Dict:
    """Check for key org policy constraints"""
    try:
        from google.cloud import orgpolicy_v2
        client = orgpolicy_v2.OrgPolicyClient(credentials=credentials)
        parent = f"projects/{project_id}"
        policies = list(client.list_policies(request={"parent": parent}))
        key_constraints = ["compute.vmExternalIpAccess", "iam.allowedPolicyMemberDomains"]
        found = [p.spec.rules[0].constraint if p.spec and p.spec.rules else p.name for p in policies]
        found_names = [p.name.split("/")[-1] for p in policies]
        missing = [c for c in key_constraints if c not in " ".join(found_names)]
        if not missing:
            return passed("gcp-org-policy", f"{len(policies)} org policies enforced including key constraints")
        return warning("gcp-org-policy", f"Missing org policy constraints: {', '.join(missing)}")
    except Exception as e:
        return skipped("gcp-org-policy", f"Org Policy access denied: {str(e)[:100]}")


def check_gcp_sa_key_rotation(credentials, project_id: str) -> Dict:
    """Check for service account keys older than 90 days"""
    try:
        from google.cloud import iam_admin_v1
        client = iam_admin_v1.IAMClient(credentials=credentials)
        old_keys = []
        threshold = datetime.now(timezone.utc) - timedelta(days=90)
        sas = client.list_service_accounts(request={"name": f"projects/{project_id}"})
        for sa in sas:
            keys = client.list_service_account_keys(
                request={"name": sa.name, "key_types": [iam_admin_v1.ListServiceAccountKeysRequest.KeyType.USER_MANAGED]}
            )
            for key in keys.keys:
                created = key.valid_after_time
                if created and created.replace(tzinfo=timezone.utc) < threshold:
                    old_keys.append(f"{sa.email}/{key.name.split('/')[-1][:8]}...")
        if not old_keys:
            return passed("gcp-sa-key-rotation", "All user-managed SA keys are less than 90 days old")
        return failed("gcp-sa-key-rotation", f"{len(old_keys)} SA key(s) older than 90 days", old_keys[:10])
    except Exception as e:
        return skipped("gcp-sa-key-rotation", f"IAM access denied: {str(e)[:100]}")


def check_gcp_primitive_roles(credentials, project_id: str) -> Dict:
    """Check for primitive Editor/Owner role assignments at project level"""
    try:
        from google.cloud import resourcemanager_v3
        client = resourcemanager_v3.ProjectsClient(credentials=credentials)
        policy = client.get_iam_policy(request={"resource": f"projects/{project_id}"})
        primitive = []
        for binding in policy.bindings:
            if binding.role in ("roles/editor", "roles/owner"):
                for member in binding.members:
                    if not member.startswith("deleted:"):
                        primitive.append(f"{binding.role}: {member}")
        if not primitive:
            return passed("gcp-no-editor-role", "No primitive Editor/Owner roles assigned at project level")
        return failed("gcp-no-editor-role", f"{len(primitive)} primitive role assignment(s) found", primitive[:10])
    except Exception as e:
        return skipped("gcp-no-editor-role", f"IAM access denied: {str(e)[:100]}")


# ─── Network Security checks ──────────────────────────────────────────────────

def check_gcp_fw_open_ssh(credentials, project_id: str) -> Dict:
    return _check_gcp_fw_open_port(credentials, project_id, 22, "gcp-fw-open-ssh", "SSH (22)")

def check_gcp_fw_open_rdp(credentials, project_id: str) -> Dict:
    return _check_gcp_fw_open_port(credentials, project_id, 3389, "gcp-fw-open-rdp", "RDP (3389)")

def _check_gcp_fw_open_port(credentials, project_id: str, port: int, check_id: str, label: str) -> Dict:
    if not HAS_COMPUTE:
        return skipped(check_id, "google-cloud-compute not installed")
    try:
        client = compute_v1.FirewallsClient(credentials=credentials)
        risky = []
        for fw in client.list(project=project_id):
            if fw.direction != "INGRESS" or fw.disabled:
                continue
            if "0.0.0.0/0" not in (fw.source_ranges or []):
                continue
            for allowed in (fw.allowed or []):
                proto = allowed.I_p_protocol
                if proto == "all":
                    risky.append(fw.name)
                    break
                if proto == "tcp":
                    for p_range in (allowed.ports or []):
                        if "-" in p_range:
                            lo, hi = p_range.split("-")
                            if int(lo) <= port <= int(hi):
                                risky.append(fw.name)
                        elif int(p_range) == port:
                            risky.append(fw.name)
        if not risky:
            return passed(check_id, f"No firewall rules allow {label} from 0.0.0.0/0")
        return failed(check_id, f"{len(risky)} firewall rule(s) allow {label} from any source", risky)
    except Exception as e:
        return skipped(check_id, f"Compute access denied: {str(e)[:100]}")


def check_gcp_private_google_access(credentials, project_id: str) -> Dict:
    if not HAS_COMPUTE:
        return skipped("gcp-private-google", "google-cloud-compute not installed")
    try:
        client = compute_v1.SubnetworksClient(credentials=credentials)
        no_pga = []
        for subnet in client.aggregated_list(project=project_id):
            region, subnets_scoped = subnet
            if subnets_scoped.subnetworks:
                for s in subnets_scoped.subnetworks:
                    if not s.private_ip_google_access:
                        no_pga.append(f"{s.name} ({s.region.split('/')[-1] if s.region else '?'})")
        if not no_pga:
            return passed("gcp-private-google", "All subnets have Private Google Access enabled")
        return warning("gcp-private-google", f"{len(no_pga)} subnet(s) lack Private Google Access", no_pga[:10])
    except Exception as e:
        return skipped("gcp-private-google", f"Compute access denied: {str(e)[:100]}")


# ─── Logging & Monitoring checks ──────────────────────────────────────────────

def check_gcp_audit_logs(credentials, project_id: str) -> Dict:
    """Check if Data Access audit logs are enabled"""
    try:
        from google.cloud import resourcemanager_v3
        client = resourcemanager_v3.ProjectsClient(credentials=credentials)
        policy = client.get_iam_policy(request={"resource": f"projects/{project_id}"})
        # Audit configs are part of IAM policy
        audit_configs = getattr(policy, 'audit_configs', [])
        if audit_configs:
            all_services = [ac.service for ac in audit_configs if ac.service == "allServices"]
            if all_services:
                return passed("gcp-audit-logs", "Data Access audit logs enabled for allServices")
            return warning("gcp-audit-logs", f"Audit logs enabled for {len(audit_configs)} service(s) — consider enabling for allServices")
        return failed("gcp-audit-logs", "No Data Access audit log configuration found")
    except Exception as e:
        return skipped("gcp-audit-logs", f"Resource Manager access denied: {str(e)[:100]}")


def check_gcp_log_sink(credentials, project_id: str) -> Dict:
    if not HAS_LOGGING:
        return skipped("gcp-log-sink", "google-cloud-logging not installed")
    try:
        client = cloud_logging.Client(project=project_id, credentials=credentials)
        sinks = list(client.list_sinks())
        export_sinks = [s for s in sinks if s.destination]
        if export_sinks:
            return passed("gcp-log-sink", f"{len(export_sinks)} log sink(s) exporting to external storage")
        return warning("gcp-log-sink", "No log export sinks configured — logs only in Cloud Logging with default retention")
    except Exception as e:
        return skipped("gcp-log-sink", f"Logging access denied: {str(e)[:100]}")


def check_gcp_scc_enabled(credentials, project_id: str) -> Dict:
    if not HAS_SCC:
        return skipped("gcp-scc-enabled", "google-cloud-securitycenter not installed")
    try:
        client = securitycenter_v1.SecurityCenterClient(credentials=credentials)
        # Try to get the SCC settings for the project
        org_settings = client.get_organization_settings(
            request={"name": f"organizations/-/organizationSettings"}
        )
        return passed("gcp-scc-enabled", "Security Command Center is accessible")
    except Exception as e:
        err_str = str(e)
        if "PERMISSION_DENIED" in err_str or "403" in err_str:
            return warning("gcp-scc-enabled", "SCC access denied — may not be enabled or insufficient permissions")
        return skipped("gcp-scc-enabled", f"SCC check error: {err_str[:100]}")


# ─── Data Protection checks ───────────────────────────────────────────────────

def check_gcp_storage_public(credentials, project_id: str) -> Dict:
    if not HAS_STORAGE:
        return skipped("gcp-storage-public", "google-cloud-storage not installed")
    try:
        client = storage.Client(project=project_id, credentials=credentials)
        public_buckets = []
        for bucket in client.list_buckets():
            policy = bucket.get_iam_policy(requested_policy_version=3)
            for binding in policy.bindings:
                if any(m in ("allUsers", "allAuthenticatedUsers") for m in binding.get("members", [])):
                    public_buckets.append(bucket.name)
                    break
        if not public_buckets:
            return passed("gcp-storage-public", "No publicly accessible GCS buckets found")
        return failed("gcp-storage-public", f"{len(public_buckets)} bucket(s) are publicly accessible", public_buckets[:10])
    except Exception as e:
        return skipped("gcp-storage-public", f"Storage access denied: {str(e)[:100]}")


def check_gcp_sql_ssl(credentials, project_id: str) -> Dict:
    """Check Cloud SQL instances require SSL"""
    try:
        from google.cloud.sql_v1 import SqlInstancesServiceClient
        client = SqlInstancesServiceClient(credentials=credentials)
        no_ssl = []
        instances = client.list(project=project_id)
        for instance in instances.items:
            settings = instance.settings
            if settings and settings.ip_configuration:
                if not settings.ip_configuration.require_ssl:
                    no_ssl.append(instance.name)
        if not no_ssl:
            return passed("gcp-sql-ssl", "All Cloud SQL instances require SSL")
        return failed("gcp-sql-ssl", f"{len(no_ssl)} Cloud SQL instance(s) do not require SSL", no_ssl)
    except ImportError:
        return skipped("gcp-sql-ssl", "google-cloud-sql-admin not installed")
    except Exception as e:
        return skipped("gcp-sql-ssl", f"Cloud SQL access denied: {str(e)[:100]}")


def check_gcp_sql_public_ip(credentials, project_id: str) -> Dict:
    """Check Cloud SQL instances for public IP addresses"""
    try:
        from google.cloud.sql_v1 import SqlInstancesServiceClient
        client = SqlInstancesServiceClient(credentials=credentials)
        public = []
        instances = client.list(project=project_id)
        for instance in instances.items:
            ip_addrs = instance.ip_addresses or []
            for ip in ip_addrs:
                if ip.type_ == "PRIMARY":
                    public.append(f"{instance.name} ({ip.ip_address})")
        if not public:
            return passed("gcp-sql-no-public", "No Cloud SQL instances with public IP addresses")
        return failed("gcp-sql-no-public", f"{len(public)} Cloud SQL instance(s) have public IPs", public)
    except ImportError:
        return skipped("gcp-sql-no-public", "google-cloud-sql-admin not installed")
    except Exception as e:
        return skipped("gcp-sql-no-public", f"Cloud SQL access denied: {str(e)[:100]}")


# ─── Check registry ───────────────────────────────────────────────────────────

CHECK_REGISTRY = {
    "check_gcp_iam_all_users":          check_gcp_iam_all_users,
    "check_gcp_org_policies":           check_gcp_org_policies,
    "check_gcp_sa_key_rotation":        check_gcp_sa_key_rotation,
    "check_gcp_primitive_roles":        check_gcp_primitive_roles,
    "check_gcp_fw_open_ssh":            check_gcp_fw_open_ssh,
    "check_gcp_fw_open_rdp":            check_gcp_fw_open_rdp,
    "check_gcp_private_google_access":  check_gcp_private_google_access,
    "check_gcp_audit_logs":             check_gcp_audit_logs,
    "check_gcp_log_sink":               check_gcp_log_sink,
    "check_gcp_scc_enabled":            check_gcp_scc_enabled,
    "check_gcp_storage_public":         check_gcp_storage_public,
    "check_gcp_sql_ssl":                check_gcp_sql_ssl,
    "check_gcp_sql_public_ip":          check_gcp_sql_public_ip,
}


# ─── Main runner ──────────────────────────────────────────────────────────────

def run_assessment(project_id: str, creds_path: str, template_checks: List[Dict]) -> Dict:
    try:
        credentials = service_account.Credentials.from_service_account_file(
            creds_path,
            scopes=["https://www.googleapis.com/auth/cloud-platform.read-only"]
        )
    except Exception as e:
        return {"error": f"Credential validation failed: {e}"}

    results: Dict[str, Dict] = {}
    for check in template_checks:
        fn_name = check["pythonFn"]
        fn = CHECK_REGISTRY.get(fn_name)
        if fn:
            try:
                results[fn_name] = fn(credentials, project_id)
            except Exception as e:
                results[fn_name] = skipped(check["id"], f"Unexpected error: {str(e)[:120]}")
        else:
            results[fn_name] = skipped(check["id"], f"Check function '{fn_name}' not implemented in GCP runner")

    return {"projectId": project_id, "results": results}


def main():
    parser = argparse.ArgumentParser(description="GCP Cloud Maturity Assessment Runner (read-only)")
    parser.add_argument("--project-id",   required=True,  help="GCP Project ID")
    parser.add_argument("--credentials",  required=True,  help="Path to service account JSON key file")
    parser.add_argument("--checks",       required=True,  help="JSON array of check objects from template")
    parser.add_argument("--output",       default="-",    help="Output file path (- for stdout)")
    args = parser.parse_args()

    try:
        checks = json.loads(args.checks)
    except json.JSONDecodeError as e:
        print(json.dumps({"error": f"Invalid checks JSON: {e}"}))
        sys.exit(1)

    output = run_assessment(args.project_id, args.credentials, checks)

    result_json = json.dumps(output, indent=2, default=str)
    if args.output == "-":
        print(result_json)
    else:
        with open(args.output, "w") as f:
            f.write(result_json)


if __name__ == "__main__":
    main()
