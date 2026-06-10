# Remote state (recommended for shared/production use). Partial config:
#   terraform init -backend-config=../../backend.hcl -backend-config="key=aiops/<stack>/terraform.tfstate"
# Local/CI validation uses `terraform init -backend=false`, which ignores this block.
terraform {
  backend "s3" {}
}
