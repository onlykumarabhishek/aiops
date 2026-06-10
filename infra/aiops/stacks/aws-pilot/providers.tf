provider "aws" {
  region = var.region

  default_tags {
    tags = {
      "aiops:managed" = "true"
    }
  }
}
