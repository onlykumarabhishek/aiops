# Expleo AIOps monorepo — developer targets
INFRA := infra/aiops
APP   := apps/platform

.PHONY: help fmt validate lint scan test init plan platform-install platform-test platform-build

help:
	@echo "Infra (Terraform/IaC):"
	@echo "  make fmt        - terraform fmt -recursive $(INFRA)"
	@echo "  make validate   - offline gate (hcl2 + py_compile + yaml)"
	@echo "  make lint       - tflint --recursive (in $(INFRA))"
	@echo "  make scan       - checkov terraform scan ($(INFRA))"
	@echo "  make test       - pytest ($(INFRA)/tests)"
	@echo "  make plan S=$(INFRA)/stacks/aws-pilot - terraform plan one stack"
	@echo "Platform (Next.js app):"
	@echo "  make platform-install | platform-test | platform-build"

fmt:
	terraform fmt -recursive $(INFRA)

validate:
	python3 $(INFRA)/scripts/validate.py

lint:
	cd $(INFRA) && tflint --recursive

scan:
	checkov -d $(INFRA) --framework terraform --compact

test:
	pytest $(INFRA)/tests -q -p no:cacheprovider --basetemp=$$(mktemp -d)

init:
	@for d in $(INFRA)/stacks/*/; do echo "== $$d =="; terraform -chdir=$$d init -backend=false -input=false; done

plan:
	terraform -chdir=$(S) plan

platform-install:
	cd $(APP) && npm ci

platform-test:
	cd $(APP) && npm test

platform-build:
	cd $(APP) && npm run build
