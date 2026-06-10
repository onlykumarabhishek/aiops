#!/usr/bin/env python3
"""
Cloud Maturity Assessment Runner — AWS
======================================
Requires ONLY read-only AWS permissions. Recommended IAM policy:
  - SecurityAudit (AWS managed)
  - ReadOnlyAccess (AWS managed)
  - CostExplorerServiceFullAccess (for billing checks)

Usage:
  python assess_aws.py \
    --access-key AKIA... \
    --secret-key xxxx \
    --region us-east-1 \
    --template aws-quick-scan \
    --output report.json

Dependencies:
  pip install boto3 argparse
"""

import argparse
import json
import sys
import traceback
from datetime import datetime, timezone, timedelta
from typing import Any, Dict, List, Optional, Tuple

try:
    import boto3
    from botocore.exceptions import ClientError, NoCredentialsError
except ImportError:
    print(json.dumps({"error": "boto3 not installed. Run: pip install boto3"}))
    sys.exit(1)


# ─── Result helpers ───────────────────────────────────────────────────────────

def passed(check_id: str, detail: str, resources: Optional[List[str]] = None) -> Dict:
    return {"checkId": check_id, "status": "pass", "detail": detail, "resourceIds": resources or []}

def failed(check_id: str, detail: str, resources: Optional[List[str]] = None) -> Dict:
    return {"checkId": check_id, "status": "fail", "detail": detail, "resourceIds": resources or []}

def warning(check_id: str, detail: str, resources: Optional[List[str]] = None) -> Dict:
    return {"checkId": check_id, "status": "warn", "detail": detail, "resourceIds": resources or []}

def skipped(check_id: str, reason: str) -> Dict:
    return {"checkId": check_id, "status": "skip", "detail": reason, "resourceIds": []}


# ─── IAM checks ───────────────────────────────────────────────────────────────

def check_iam_root_mfa(session: boto3.Session) -> Dict:
    try:
        iam = session.client("iam")
        summary = iam.get_account_summary()["SummaryMap"]
        if summary.get("AccountMFAEnabled", 0) == 1:
            return passed("iam-mfa-root", "Root account MFA is enabled")
        return failed("iam-mfa-root", "Root account does NOT have MFA enabled — CRITICAL risk", ["root"])
    except ClientError as e:
        return skipped("iam-mfa-root", f"IAM access denied: {e.response['Error']['Code']}")


def check_iam_users_mfa(session: boto3.Session) -> Dict:
    try:
        iam = session.client("iam")
        paginator = iam.get_paginator("list_users")
        failing = []
        for page in paginator.paginate():
            for user in page["Users"]:
                mfa_devices = iam.list_mfa_devices(UserName=user["UserName"])["MFADevices"]
                login_profile_exists = True
                try:
                    iam.get_login_profile(UserName=user["UserName"])
                except ClientError:
                    login_profile_exists = False
                if login_profile_exists and not mfa_devices:
                    failing.append(user["UserName"])
        if not failing:
            return passed("iam-mfa-users", "All console IAM users have MFA enabled")
        return failed("iam-mfa-users", f"{len(failing)} IAM user(s) with console access have no MFA", failing)
    except ClientError as e:
        return skipped("iam-mfa-users", f"IAM access denied: {e.response['Error']['Code']}")


def check_iam_root_no_keys(session: boto3.Session) -> Dict:
    try:
        iam = session.client("iam")
        summary = iam.get_account_summary()["SummaryMap"]
        key_count = summary.get("AccountAccessKeysPresent", 0)
        if key_count == 0:
            return passed("iam-no-keys-root", "No active access keys on root account")
        return failed("iam-no-keys-root", f"Root account has {key_count} active access key(s) — CRITICAL", ["root"])
    except ClientError as e:
        return skipped("iam-no-keys-root", f"IAM access denied: {e.response['Error']['Code']}")


def check_iam_password_policy(session: boto3.Session) -> Dict:
    try:
        iam = session.client("iam")
        try:
            policy = iam.get_account_password_policy()["PasswordPolicy"]
        except ClientError as e:
            if e.response["Error"]["Code"] == "NoSuchEntity":
                return failed("iam-password-policy", "No IAM password policy configured")
            raise
        issues = []
        if policy.get("MinimumPasswordLength", 0) < 14:
            issues.append(f"MinLength={policy.get('MinimumPasswordLength')} (need >=14)")
        if not policy.get("RequireUppercaseCharacters"):
            issues.append("Uppercase not required")
        if not policy.get("RequireLowercaseCharacters"):
            issues.append("Lowercase not required")
        if not policy.get("RequireSymbols"):
            issues.append("Symbols not required")
        max_age = policy.get("MaxPasswordAge")
        if not max_age or max_age > 90:
            issues.append(f"MaxAge={max_age} (need <=90)")
        if issues:
            return failed("iam-password-policy", "Weak password policy: " + "; ".join(issues))
        return passed("iam-password-policy", "Password policy meets complexity and rotation requirements")
    except ClientError as e:
        return skipped("iam-password-policy", f"IAM access denied: {e.response['Error']['Code']}")


# ─── S3 checks ────────────────────────────────────────────────────────────────

def check_s3_public_access_block(session: boto3.Session) -> Dict:
    try:
        s3control = session.client("s3control")
        sts = session.client("sts")
        account_id = sts.get_caller_identity()["Account"]
        config = s3control.get_public_access_block(AccountId=account_id)["PublicAccessBlockConfiguration"]
        all_blocked = all([
            config.get("BlockPublicAcls"),
            config.get("IgnorePublicAcls"),
            config.get("BlockPublicPolicy"),
            config.get("RestrictPublicBuckets"),
        ])
        if all_blocked:
            return passed("s3-public-block", "Account-level S3 public access block is fully enabled")
        missing = [k for k, v in config.items() if not v]
        return failed("s3-public-block", f"S3 public access block settings not all enabled: {missing}")
    except ClientError as e:
        return skipped("s3-public-block", f"S3 access denied: {e.response['Error']['Code']}")


def check_s3_encryption(session: boto3.Session) -> Dict:
    try:
        s3 = session.client("s3")
        buckets = s3.list_buckets().get("Buckets", [])
        unencrypted = []
        for bucket in buckets:
            name = bucket["Name"]
            try:
                s3.get_bucket_encryption(Bucket=name)
            except ClientError as e:
                if e.response["Error"]["Code"] == "ServerSideEncryptionConfigurationNotFoundError":
                    unencrypted.append(name)
        if not unencrypted:
            return passed("s3-encryption", f"All {len(buckets)} S3 bucket(s) have default encryption enabled")
        return failed("s3-encryption", f"{len(unencrypted)} bucket(s) lack default encryption", unencrypted)
    except ClientError as e:
        return skipped("s3-encryption", f"S3 access denied: {e.response['Error']['Code']}")


def check_s3_lifecycle(session: boto3.Session) -> Dict:
    try:
        s3 = session.client("s3")
        buckets = s3.list_buckets().get("Buckets", [])
        no_lifecycle = []
        for bucket in buckets:
            name = bucket["Name"]
            try:
                s3.get_bucket_lifecycle_configuration(Bucket=name)
            except ClientError as e:
                if e.response["Error"]["Code"] in ("NoSuchLifecycleConfiguration", "NoSuchBucket"):
                    no_lifecycle.append(name)
        if not no_lifecycle:
            return passed("s3-lifecycle", "All S3 buckets have lifecycle policies configured")
        return warning("s3-lifecycle", f"{len(no_lifecycle)} bucket(s) have no lifecycle policy", no_lifecycle)
    except ClientError as e:
        return skipped("s3-lifecycle", f"S3 access denied: {e.response['Error']['Code']}")


def check_s3_intelligent_tiering(session: boto3.Session) -> Dict:
    try:
        s3 = session.client("s3")
        buckets = s3.list_buckets().get("Buckets", [])
        without = []
        for bucket in buckets:
            name = bucket["Name"]
            try:
                result = s3.list_bucket_intelligent_tiering_configurations(Bucket=name)
                if not result.get("IntelligentTieringConfigurationList"):
                    without.append(name)
            except ClientError:
                without.append(name)
        if not without:
            return passed("s3-intelligent-tier", "All S3 buckets have Intelligent-Tiering configured")
        return warning("s3-intelligent-tier", f"{len(without)} bucket(s) lack Intelligent-Tiering", without)
    except ClientError as e:
        return skipped("s3-intelligent-tier", f"S3 access denied: {e.response['Error']['Code']}")


# ─── CloudTrail checks ────────────────────────────────────────────────────────

def check_cloudtrail_enabled(session: boto3.Session) -> Dict:
    try:
        ct = session.client("cloudtrail")
        trails = ct.describe_trails(includeShadowTrails=False)["trailList"]
        multi_region = [t for t in trails if t.get("IsMultiRegionTrail")]
        if not multi_region:
            return failed("cloudtrail-enabled", "No multi-region CloudTrail configured")
        for trail in multi_region:
            status = ct.get_trail_status(Name=trail["TrailARN"])
            if status.get("IsLogging") and trail.get("LogFileValidationEnabled"):
                return passed("cloudtrail-enabled", f"Multi-region CloudTrail '{trail['Name']}' active with log validation")
        return failed("cloudtrail-enabled", "Multi-region trail exists but logging or file validation is disabled")
    except ClientError as e:
        return skipped("cloudtrail-enabled", f"CloudTrail access denied: {e.response['Error']['Code']}")


# ─── GuardDuty checks ─────────────────────────────────────────────────────────

def check_guardduty_enabled(session: boto3.Session) -> Dict:
    try:
        gd = session.client("guardduty")
        detectors = gd.list_detectors()["DetectorIds"]
        if not detectors:
            return failed("guardduty-enabled", "GuardDuty is not enabled in this region")
        detail = gd.get_detector(DetectorId=detectors[0])
        if detail.get("Status") == "ENABLED":
            return passed("guardduty-enabled", f"GuardDuty enabled (detector: {detectors[0]})")
        return failed("guardduty-enabled", f"GuardDuty detector exists but status={detail.get('Status')}")
    except ClientError as e:
        return skipped("guardduty-enabled", f"GuardDuty access denied: {e.response['Error']['Code']}")


# ─── Security Group checks ────────────────────────────────────────────────────

def check_sg_open_ssh(session: boto3.Session) -> Dict:
    return _check_sg_open_port(session, 22, "check_sg_open_ssh", "SSH (22)")

def check_sg_open_rdp(session: boto3.Session) -> Dict:
    return _check_sg_open_port(session, 3389, "sg-no-open-rdp", "RDP (3389)")

def _check_sg_open_port(session: boto3.Session, port: int, check_id: str, label: str) -> Dict:
    try:
        ec2 = session.client("ec2")
        paginator = ec2.get_paginator("describe_security_groups")
        risky = []
        for page in paginator.paginate():
            for sg in page["SecurityGroups"]:
                for perm in sg.get("IpPermissions", []):
                    from_port = perm.get("FromPort", 0)
                    to_port   = perm.get("ToPort", 65535)
                    if not (from_port <= port <= to_port):
                        continue
                    for ip_range in perm.get("IpRanges", []):
                        if ip_range.get("CidrIp") == "0.0.0.0/0":
                            risky.append(f"{sg['GroupId']} ({sg.get('GroupName','')})")
                    for ip_range in perm.get("Ipv6Ranges", []):
                        if ip_range.get("CidrIpv6") == "::/0":
                            risky.append(f"{sg['GroupId']} ({sg.get('GroupName','')})")
        if not risky:
            return passed(check_id, f"No security groups allow {label} from 0.0.0.0/0")
        return failed(check_id, f"{len(risky)} security group(s) allow {label} from any IP", list(set(risky)))
    except ClientError as e:
        return skipped(check_id, f"EC2 access denied: {e.response['Error']['Code']}")


# ─── RDS checks ───────────────────────────────────────────────────────────────

def check_rds_multiaz(session: boto3.Session) -> Dict:
    try:
        rds = session.client("rds")
        paginator = rds.get_paginator("describe_db_instances")
        not_multiaz = []
        for page in paginator.paginate():
            for db in page["DBInstances"]:
                if not db.get("MultiAZ") and db.get("DBInstanceStatus") == "available":
                    not_multiaz.append(db["DBInstanceIdentifier"])
        if not not_multiaz:
            return passed("rds-multiaz", "All RDS instances have Multi-AZ enabled")
        return failed("rds-multiaz", f"{len(not_multiaz)} RDS instance(s) lack Multi-AZ", not_multiaz)
    except ClientError as e:
        return skipped("rds-multiaz", f"RDS access denied: {e.response['Error']['Code']}")


def check_rds_backup_retention(session: boto3.Session) -> Dict:
    try:
        rds = session.client("rds")
        paginator = rds.get_paginator("describe_db_instances")
        low_retention = []
        for page in paginator.paginate():
            for db in page["DBInstances"]:
                retention = db.get("BackupRetentionPeriod", 0)
                if retention < 7:
                    low_retention.append(f"{db['DBInstanceIdentifier']} (retention={retention}d)")
        if not low_retention:
            return passed("rds-backup", "All RDS instances have >= 7 day backup retention")
        return failed("rds-backup", f"{len(low_retention)} RDS instance(s) have insufficient backup retention", low_retention)
    except ClientError as e:
        return skipped("rds-backup", f"RDS access denied: {e.response['Error']['Code']}")


def check_rds_performance_insights(session: boto3.Session) -> Dict:
    try:
        rds = session.client("rds")
        paginator = rds.get_paginator("describe_db_instances")
        without = []
        for page in paginator.paginate():
            for db in page["DBInstances"]:
                if not db.get("PerformanceInsightsEnabled"):
                    without.append(db["DBInstanceIdentifier"])
        if not without:
            return passed("rds-perf-insights", "All RDS instances have Performance Insights enabled")
        return warning("rds-perf-insights", f"{len(without)} RDS instance(s) lack Performance Insights", without)
    except ClientError as e:
        return skipped("rds-perf-insights", f"RDS access denied: {e.response['Error']['Code']}")


# ─── EC2 checks ───────────────────────────────────────────────────────────────

def check_ec2_in_asg(session: boto3.Session) -> Dict:
    try:
        ec2  = session.client("ec2")
        asg  = session.client("autoscaling")
        paginator = ec2.get_paginator("describe_instances")
        all_instance_ids = set()
        for page in paginator.paginate(Filters=[{"Name": "instance-state-name", "Values": ["running"]}]):
            for r in page["Reservations"]:
                for i in r["Instances"]:
                    all_instance_ids.add(i["InstanceId"])
        asg_paginator = asg.get_paginator("describe_auto_scaling_instances")
        asg_instance_ids = set()
        for page in asg_paginator.paginate():
            for i in page["AutoScalingInstances"]:
                asg_instance_ids.add(i["InstanceId"])
        not_in_asg = all_instance_ids - asg_instance_ids
        if not not_in_asg:
            return passed("ec2-in-asg", f"All {len(all_instance_ids)} running EC2 instances are in an ASG")
        return warning("ec2-in-asg", f"{len(not_in_asg)} EC2 instance(s) not managed by an ASG", list(not_in_asg)[:20])
    except ClientError as e:
        return skipped("ec2-in-asg", f"EC2/ASG access denied: {e.response['Error']['Code']}")


def check_ec2_rightsizing(session: boto3.Session) -> Dict:
    try:
        ec2 = session.client("ec2")
        cw  = session.client("cloudwatch")
        paginator = ec2.get_paginator("describe_instances")
        idle = []
        end   = datetime.now(timezone.utc)
        start = end - timedelta(days=14)
        for page in paginator.paginate(Filters=[{"Name": "instance-state-name", "Values": ["running"]}]):
            for r in page["Reservations"]:
                for i in r["Instances"]:
                    iid = i["InstanceId"]
                    metrics = cw.get_metric_statistics(
                        Namespace="AWS/EC2", MetricName="CPUUtilization",
                        Dimensions=[{"Name": "InstanceId", "Value": iid}],
                        StartTime=start, EndTime=end, Period=86400, Statistics=["Average"],
                    )
                    datapoints = metrics.get("Datapoints", [])
                    if datapoints:
                        avg_cpu = sum(d["Average"] for d in datapoints) / len(datapoints)
                        if avg_cpu < 5.0:
                            idle.append(f"{iid} ({avg_cpu:.1f}% avg CPU)")
        if not idle:
            return passed("ec2-rightsizing", "No idle EC2 instances detected (all > 5% avg CPU over 14d)")
        return warning("ec2-rightsizing", f"{len(idle)} potentially idle instance(s) detected", idle)
    except ClientError as e:
        return skipped("ec2-rightsizing", f"EC2/CloudWatch access denied: {e.response['Error']['Code']}")


def check_ec2_detailed_monitoring(session: boto3.Session) -> Dict:
    try:
        ec2 = session.client("ec2")
        paginator = ec2.get_paginator("describe_instances")
        without = []
        for page in paginator.paginate(Filters=[{"Name": "instance-state-name", "Values": ["running"]}]):
            for r in page["Reservations"]:
                for i in r["Instances"]:
                    if i.get("Monitoring", {}).get("State") != "enabled":
                        without.append(i["InstanceId"])
        if not without:
            return passed("ec2-enhanced-monitoring", "All running EC2 instances have detailed monitoring enabled")
        return warning("ec2-enhanced-monitoring", f"{len(without)} instance(s) without detailed monitoring", without[:20])
    except ClientError as e:
        return skipped("ec2-enhanced-monitoring", f"EC2 access denied: {e.response['Error']['Code']}")


def check_ec2_imdsv2(session: boto3.Session) -> Dict:
    try:
        ec2 = session.client("ec2")
        paginator = ec2.get_paginator("describe_instances")
        imdsv1 = []
        for page in paginator.paginate():
            for r in page["Reservations"]:
                for i in r["Instances"]:
                    if i.get("MetadataOptions", {}).get("HttpTokens") != "required":
                        imdsv1.append(i["InstanceId"])
        if not imdsv1:
            return passed("ec2-imdsv2", "All EC2 instances require IMDSv2 (HttpTokens=required)")
        return failed("ec2-imdsv2", f"{len(imdsv1)} instance(s) allow IMDSv1 (SSRF risk)", imdsv1[:20])
    except ClientError as e:
        return skipped("ec2-imdsv2", f"EC2 access denied: {e.response['Error']['Code']}")


def check_ec2_graviton(session: boto3.Session) -> Dict:
    try:
        ec2 = session.client("ec2")
        paginator = ec2.get_paginator("describe_instances")
        total = 0
        graviton = 0
        for page in paginator.paginate(Filters=[{"Name": "instance-state-name", "Values": ["running"]}]):
            for r in page["Reservations"]:
                for i in r["Instances"]:
                    total += 1
                    itype = i.get("InstanceType", "")
                    if itype.endswith("g") or ".g" in itype or itype.startswith(("c7g", "m7g", "r7g", "t4g", "c6g", "m6g", "r6g")):
                        graviton += 1
        if total == 0:
            return skipped("ec2-graviton", "No running EC2 instances found")
        pct = (graviton / total) * 100
        if pct >= 20:
            return passed("ec2-graviton", f"{pct:.0f}% of EC2 instances use Graviton (target: >=20%)")
        return warning("ec2-graviton", f"Only {pct:.0f}% Graviton usage ({graviton}/{total} instances)")
    except ClientError as e:
        return skipped("ec2-graviton", f"EC2 access denied: {e.response['Error']['Code']}")


# ─── EBS checks ───────────────────────────────────────────────────────────────

def check_ebs_unattached(session: boto3.Session) -> Dict:
    try:
        ec2 = session.client("ec2")
        paginator = ec2.get_paginator("describe_volumes")
        unattached = []
        for page in paginator.paginate(Filters=[{"Name": "status", "Values": ["available"]}]):
            for vol in page["Volumes"]:
                size_gb = vol.get("Size", 0)
                unattached.append(f"{vol['VolumeId']} ({size_gb}GB, {vol.get('VolumeType')})")
        if not unattached:
            return passed("ebs-unattached", "No unattached EBS volumes found")
        return warning("ebs-unattached", f"{len(unattached)} unattached EBS volume(s) incurring cost", unattached[:20])
    except ClientError as e:
        return skipped("ebs-unattached", f"EC2 access denied: {e.response['Error']['Code']}")


# ─── VPC checks ───────────────────────────────────────────────────────────────

def check_vpc_flow_logs(session: boto3.Session) -> Dict:
    try:
        ec2 = session.client("ec2")
        vpcs    = ec2.describe_vpcs()["Vpcs"]
        fl_resp = ec2.describe_flow_logs()["FlowLogs"]
        vpc_with_fl = {fl["ResourceId"] for fl in fl_resp if fl.get("FlowLogStatus") == "ACTIVE"}
        missing = [v["VpcId"] for v in vpcs if v["VpcId"] not in vpc_with_fl]
        if not missing:
            return passed("vpc-flow-logs", f"All {len(vpcs)} VPC(s) have active flow logs")
        return failed("vpc-flow-logs", f"{len(missing)} VPC(s) lack active flow logs", missing)
    except ClientError as e:
        return skipped("vpc-flow-logs", f"VPC access denied: {e.response['Error']['Code']}")


# ─── CloudWatch checks ────────────────────────────────────────────────────────

def check_cloudwatch_alarms(session: boto3.Session) -> Dict:
    try:
        cw = session.client("cloudwatch")
        alarms = cw.describe_alarms(StateValue="OK")["MetricAlarms"]
        alarms += cw.describe_alarms(StateValue="ALARM")["MetricAlarms"]
        if len(alarms) >= 3:
            return passed("cloudwatch-alarms", f"{len(alarms)} CloudWatch alarms configured")
        return warning("cloudwatch-alarms", f"Only {len(alarms)} CloudWatch alarm(s) found — consider adding more coverage")
    except ClientError as e:
        return skipped("cloudwatch-alarms", f"CloudWatch access denied: {e.response['Error']['Code']}")


# ─── AWS Config checks ────────────────────────────────────────────────────────

def check_aws_config_enabled(session: boto3.Session) -> Dict:
    try:
        config = session.client("config")
        recorders = config.describe_configuration_recorder_status()["ConfigurationRecordersStatus"]
        if recorders and recorders[0].get("recording"):
            return passed("aws-config-enabled", "AWS Config recorder is active")
        return failed("aws-config-enabled", "AWS Config is not enabled or not recording")
    except ClientError as e:
        return skipped("aws-config-enabled", f"Config access denied: {e.response['Error']['Code']}")


# ─── Cost checks ─────────────────────────────────────────────────────────────

def check_cost_budgets(session: boto3.Session) -> Dict:
    try:
        sts = session.client("sts")
        account_id = sts.get_caller_identity()["Account"]
        budgets = session.client("budgets")
        resp = budgets.describe_budgets(AccountId=account_id)
        budget_list = resp.get("Budgets", [])
        if budget_list:
            return passed("cost-budget-alerts", f"{len(budget_list)} AWS Budget(s) configured")
        return failed("cost-budget-alerts", "No AWS Budgets configured — no cost alerting in place")
    except ClientError as e:
        return skipped("cost-budget-alerts", f"Budgets access denied: {e.response['Error']['Code']}")


# ─── SSM checks ───────────────────────────────────────────────────────────────

def check_ssm_patch_manager(session: boto3.Session) -> Dict:
    try:
        ssm = session.client("ssm")
        baselines = ssm.describe_patch_baselines()["BaselineIdentities"]
        custom = [b for b in baselines if b.get("OperatingSystem") not in (None, "") and not b.get("DefaultBaseline")]
        if custom:
            return passed("ssm-patch-manager", f"{len(custom)} custom SSM Patch baseline(s) defined")
        return warning("ssm-patch-manager", "Only default patch baselines in use — no custom maintenance windows found")
    except ClientError as e:
        return skipped("ssm-patch-manager", f"SSM access denied: {e.response['Error']['Code']}")


# ─── Security Hub / Governance checks ────────────────────────────────────────

def check_securityhub_enabled(session: boto3.Session) -> Dict:
    try:
        sh = session.client("securityhub")
        hub = sh.describe_hub()
        return passed("securityhub-enabled", f"Security Hub enabled (ARN: {hub.get('HubArn','')[:40]}...)")
    except ClientError as e:
        if e.response["Error"]["Code"] in ("InvalidAccessException", "ResourceNotFoundException"):
            return failed("securityhub-enabled", "AWS Security Hub is not enabled in this region")
        return skipped("securityhub-enabled", f"SecurityHub access denied: {e.response['Error']['Code']}")


def check_access_analyzer(session: boto3.Session) -> Dict:
    try:
        aa = session.client("accessanalyzer")
        analyzers = aa.list_analyzers()["analyzers"]
        active = [a for a in analyzers if a.get("status") == "ACTIVE"]
        if active:
            return passed("access-analyzer", f"{len(active)} active IAM Access Analyzer(s) found")
        return failed("access-analyzer", "No active IAM Access Analyzers configured")
    except ClientError as e:
        return skipped("access-analyzer", f"AccessAnalyzer access denied: {e.response['Error']['Code']}")


def check_org_scps(session: boto3.Session) -> Dict:
    try:
        org = session.client("organizations")
        root = org.list_roots()["Roots"][0]
        policies = org.list_policies_for_target(TargetId=root["Id"], Filter="SERVICE_CONTROL_POLICY")["Policies"]
        non_default = [p for p in policies if p["Name"] != "FullAWSAccess"]
        if non_default:
            return passed("org-scp-enabled", f"{len(non_default)} custom SCP(s) applied at org root")
        return warning("org-scp-enabled", "Only the default FullAWSAccess SCP is applied — no restrictive SCPs")
    except ClientError as e:
        return skipped("org-scp-enabled", f"Organizations access denied: {e.response['Error']['Code']}")


def check_tagging_compliance(session: boto3.Session) -> Dict:
    try:
        tagging = session.client("resourcegroupstaggingapi")
        required_keys = ["Environment", "Owner"]
        paginator = tagging.get_paginator("get_resources")
        non_compliant = []
        checked = 0
        for page in paginator.paginate(ResourcesPerPage=50):
            for resource in page["ResourceTagMappingList"]:
                checked += 1
                tags = {t["Key"]: t["Value"] for t in resource.get("Tags", [])}
                missing_keys = [k for k in required_keys if k not in tags]
                if missing_keys:
                    non_compliant.append(resource["ResourceARN"].split(":")[-1][:40])
                if checked >= 200:
                    break
            if checked >= 200:
                break
        pct = ((checked - len(non_compliant)) / max(checked, 1)) * 100
        if len(non_compliant) == 0:
            return passed("tagging-compliance", f"All {checked} sampled resources have required tags")
        return warning("tagging-compliance", f"{pct:.0f}% tagging compliance ({len(non_compliant)}/{checked} missing required tags)", non_compliant[:10])
    except ClientError as e:
        return skipped("tagging-compliance", f"ResourceGroupsTagging access denied: {e.response['Error']['Code']}")


def check_kms_rotation(session: boto3.Session) -> Dict:
    try:
        kms = session.client("kms")
        paginator = kms.get_paginator("list_keys")
        no_rotation = []
        for page in paginator.paginate():
            for key in page["Keys"]:
                try:
                    meta = kms.describe_key(KeyId=key["KeyId"])["KeyMetadata"]
                    if meta.get("KeyManager") == "CUSTOMER" and meta.get("Enabled"):
                        rotation = kms.get_key_rotation_status(KeyId=key["KeyId"])
                        if not rotation.get("KeyRotationEnabled"):
                            no_rotation.append(key["KeyId"])
                except ClientError:
                    pass
        if not no_rotation:
            return passed("kms-key-rotation", "All customer-managed KMS keys have automatic rotation enabled")
        return failed("kms-key-rotation", f"{len(no_rotation)} CMK(s) do not have automatic rotation enabled", no_rotation)
    except ClientError as e:
        return skipped("kms-key-rotation", f"KMS access denied: {e.response['Error']['Code']}")


def check_macie_enabled(session: boto3.Session) -> Dict:
    try:
        macie = session.client("macie2")
        status = macie.get_macie_session()
        if status.get("status") == "ENABLED":
            return passed("macie-enabled", "Amazon Macie is enabled and active")
        return failed("macie-enabled", f"Macie status: {status.get('status', 'unknown')}")
    except ClientError as e:
        if e.response["Error"]["Code"] == "AccessDeniedException":
            return failed("macie-enabled", "Macie is not enabled (AccessDenied — likely not configured)")
        return skipped("macie-enabled", f"Macie access denied: {e.response['Error']['Code']}")


def check_inspector_enabled(session: boto3.Session) -> Dict:
    try:
        inspector = session.client("inspector2")
        sts = session.client("sts")
        account_id = sts.get_caller_identity()["Account"]
        status = inspector.batch_get_account_status(accountIds=[account_id])
        accounts = status.get("accounts", [])
        if accounts and accounts[0].get("state", {}).get("status") == "ENABLED":
            return passed("inspector-enabled", "Amazon Inspector v2 is enabled")
        return failed("inspector-enabled", "Amazon Inspector v2 is not enabled in this account")
    except ClientError as e:
        code = e.response["Error"]["Code"]
        if code in ("AccessDeniedException", "ValidationException"):
            return failed("inspector-enabled", f"Inspector v2 not enabled or access denied ({code})")
        return skipped("inspector-enabled", f"Inspector access denied: {code}")


def check_waf_enabled(session: boto3.Session) -> Dict:
    try:
        elbv2 = session.client("elbv2")
        wafv2 = session.client("wafv2")
        lbs = []
        paginator = elbv2.get_paginator("describe_load_balancers")
        for page in paginator.paginate():
            for lb in page["LoadBalancers"]:
                if lb.get("Scheme") == "internet-facing" and lb.get("Type") == "application":
                    lbs.append(lb["LoadBalancerArn"])
        if not lbs:
            return passed("waf-enabled", "No public-facing ALBs found — WAF not required")
        no_waf = []
        for arn in lbs:
            assoc = wafv2.get_web_acl_for_resource(ResourceArn=arn)
            if not assoc.get("WebACL"):
                no_waf.append(arn.split("/")[-1])
        if not no_waf:
            return passed("waf-enabled", f"All {len(lbs)} public ALB(s) have WAF attached")
        return failed("waf-enabled", f"{len(no_waf)} public ALB(s) have no WAF WebACL", no_waf)
    except ClientError as e:
        return skipped("waf-enabled", f"ELB/WAF access denied: {e.response['Error']['Code']}")


# ─── Check registry ───────────────────────────────────────────────────────────

CHECK_REGISTRY = {
    "check_iam_root_mfa":           check_iam_root_mfa,
    "check_iam_users_mfa":          check_iam_users_mfa,
    "check_iam_root_no_keys":       check_iam_root_no_keys,
    "check_iam_password_policy":    check_iam_password_policy,
    "check_s3_public_access_block": check_s3_public_access_block,
    "check_s3_encryption":          check_s3_encryption,
    "check_s3_lifecycle":           check_s3_lifecycle,
    "check_s3_intelligent_tiering": check_s3_intelligent_tiering,
    "check_cloudtrail_enabled":     check_cloudtrail_enabled,
    "check_guardduty_enabled":      check_guardduty_enabled,
    "check_sg_open_ssh":            check_sg_open_ssh,
    "check_sg_open_rdp":            check_sg_open_rdp,
    "check_rds_multiaz":            check_rds_multiaz,
    "check_rds_backup_retention":   check_rds_backup_retention,
    "check_rds_performance_insights": check_rds_performance_insights,
    "check_ec2_in_asg":             check_ec2_in_asg,
    "check_ec2_rightsizing":        check_ec2_rightsizing,
    "check_ec2_detailed_monitoring": check_ec2_detailed_monitoring,
    "check_ec2_imdsv2":             check_ec2_imdsv2,
    "check_ec2_graviton":           check_ec2_graviton,
    "check_ebs_unattached":         check_ebs_unattached,
    "check_vpc_flow_logs":          check_vpc_flow_logs,
    "check_cloudwatch_alarms":      check_cloudwatch_alarms,
    "check_aws_config_enabled":     check_aws_config_enabled,
    "check_cost_budgets":           check_cost_budgets,
    "check_ssm_patch_manager":      check_ssm_patch_manager,
    "check_securityhub_enabled":    check_securityhub_enabled,
    "check_access_analyzer":        check_access_analyzer,
    "check_org_scps":               check_org_scps,
    "check_tagging_compliance":     check_tagging_compliance,
    "check_kms_rotation":           check_kms_rotation,
    "check_macie_enabled":          check_macie_enabled,
    "check_inspector_enabled":      check_inspector_enabled,
    "check_waf_enabled":            check_waf_enabled,
}


# ─── Scoring engine ───────────────────────────────────────────────────────────

SEVERITY_WEIGHTS = {"critical": 10, "high": 7, "medium": 4, "low": 2, "info": 1}

def score_domain(checks_meta: List[Dict], results: Dict[str, Dict]) -> Tuple[float, List[Dict]]:
    total_weight = 0
    earned_weight = 0
    findings = []
    for check in checks_meta:
        cid  = check["id"]
        fn   = check["pythonFn"]
        res  = results.get(fn, {"checkId": cid, "status": "skip", "detail": "Not executed", "resourceIds": []})
        w    = SEVERITY_WEIGHTS.get(check["severity"], 1)
        total_weight += w
        status = res.get("status", "skip")
        if status == "pass":
            earned_weight += w
        elif status == "warn":
            earned_weight += w * 0.5
        # skip counts as neutral (0 penalty, 0 credit)
        findings.append({
            "checkId":        cid,
            "checkName":      check["name"],
            "severity":       check["severity"],
            "effort":         check["effort"],
            "status":         status,
            "currentState":   res.get("detail", ""),
            "expectedState":  check["expectedState"],
            "recommendation": check.get("description", ""),
            "resourceIds":    res.get("resourceIds", []),
        })
    score = (earned_weight / total_weight * 100) if total_weight > 0 else 0.0
    return round(score, 1), findings


# ─── Main runner ──────────────────────────────────────────────────────────────

def run_assessment(access_key: str, secret_key: str, region: str, template_checks: List[Dict]) -> Dict:
    session = boto3.Session(
        aws_access_key_id=access_key,
        aws_secret_access_key=secret_key,
        region_name=region,
    )

    # Verify credentials
    try:
        sts = session.client("sts")
        identity = sts.get_caller_identity()
        account_id = identity["Account"]
    except (ClientError, NoCredentialsError) as e:
        return {"error": f"Credential validation failed: {e}"}

    results: Dict[str, Dict] = {}
    for check in template_checks:
        fn_name = check["pythonFn"]
        fn = CHECK_REGISTRY.get(fn_name)
        if fn:
            try:
                results[fn_name] = fn(session)
            except Exception as e:
                results[fn_name] = skipped(check["id"], f"Unexpected error: {str(e)[:120]}")
        else:
            results[fn_name] = skipped(check["id"], f"Check function '{fn_name}' not implemented in this runner")

    return {"accountId": account_id, "region": region, "results": results}


def main():
    parser = argparse.ArgumentParser(description="AWS Cloud Maturity Assessment Runner (read-only)")
    parser.add_argument("--access-key",  required=True,  help="AWS Access Key ID")
    parser.add_argument("--secret-key",  required=True,  help="AWS Secret Access Key")
    parser.add_argument("--region",      default="us-east-1", help="AWS region")
    parser.add_argument("--checks",      required=True,  help="JSON array of check objects from template")
    parser.add_argument("--output",      default="-",    help="Output file path (- for stdout)")
    args = parser.parse_args()

    try:
        checks = json.loads(args.checks)
    except json.JSONDecodeError as e:
        print(json.dumps({"error": f"Invalid checks JSON: {e}"}))
        sys.exit(1)

    output = run_assessment(args.access_key, args.secret_key, args.region, checks)

    result_json = json.dumps(output, indent=2, default=str)
    if args.output == "-":
        print(result_json)
    else:
        with open(args.output, "w") as f:
            f.write(result_json)


if __name__ == "__main__":
    main()
