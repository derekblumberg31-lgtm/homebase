# The free Oracle server for Homebase's AI answers, as an Oracle Resource Manager stack.
# Free Arm servers are often out of stock: press Apply again to retry. The network is made once and
# kept; each half hour the retry moves on to the next of the region's data centres.
# Stays inside Always Free: 1 server, 2 cores, 8 GB, default disk.
terraform {
  required_version = ">= 1.5"
  required_providers {
    oci = { source = "oracle/oci" }
  }
}

variable "tenancy_ocid" {}
variable "region" {}

variable "ssh_public_key" {}

provider "oci" {
  region = var.region
}

data "oci_identity_availability_domains" "all" {
  compartment_id = var.tenancy_ocid
}

data "oci_core_images" "ubuntu" {
  compartment_id           = var.tenancy_ocid
  operating_system         = "Canonical Ubuntu"
  operating_system_version = "24.04"
  shape                    = "VM.Standard.A1.Flex"
  sort_by                  = "TIMECREATED"
  sort_order               = "DESC"
}

locals {
  domains   = data.oci_identity_availability_domains.all.availability_domains
  half_hour = tonumber(formatdate("h", plantimestamp())) * 2 + floor(tonumber(formatdate("m", plantimestamp())) / 30)
}

resource "oci_core_vcn" "ai" {
  compartment_id = var.tenancy_ocid
  cidr_blocks    = ["10.0.0.0/16"]
  display_name   = "homebase-ai"
}

resource "oci_core_internet_gateway" "ai" {
  compartment_id = var.tenancy_ocid
  vcn_id         = oci_core_vcn.ai.id
  display_name   = "homebase-ai"
}

resource "oci_core_route_table" "ai" {
  compartment_id = var.tenancy_ocid
  vcn_id         = oci_core_vcn.ai.id
  display_name   = "homebase-ai"
  route_rules {
    destination       = "0.0.0.0/0"
    network_entity_id = oci_core_internet_gateway.ai.id
  }
}

resource "oci_core_security_list" "ai" {
  compartment_id = var.tenancy_ocid
  vcn_id         = oci_core_vcn.ai.id
  display_name   = "homebase-ai"
  egress_security_rules {
    destination = "0.0.0.0/0"
    protocol    = "all"
  }
  # SSH (key only), then the web server.
  dynamic "ingress_security_rules" {
    for_each = [22, 80, 443]
    content {
      source   = "0.0.0.0/0"
      protocol = "6"
      tcp_options {
        min = ingress_security_rules.value
        max = ingress_security_rules.value
      }
    }
  }
}

resource "oci_core_subnet" "ai" {
  compartment_id    = var.tenancy_ocid
  vcn_id            = oci_core_vcn.ai.id
  cidr_block        = "10.0.0.0/24"
  display_name      = "homebase-ai"
  route_table_id    = oci_core_route_table.ai.id
  security_list_ids = [oci_core_security_list.ai.id]
}

resource "oci_core_instance" "ai" {
  compartment_id      = var.tenancy_ocid
  availability_domain = local.domains[local.half_hour % length(local.domains)].name
  display_name        = "homebase-ai"
  shape               = "VM.Standard.A1.Flex"
  shape_config {
    ocpus         = 2
    memory_in_gbs = 8
  }
  source_details {
    source_type = "image"
    source_id   = data.oci_core_images.ubuntu.images[0].id
  }
  create_vnic_details {
    subnet_id        = oci_core_subnet.ai.id
    assign_public_ip = true
  }
  metadata = {
    ssh_authorized_keys = var.ssh_public_key
  }
  # A later Apply must never replace a working server.
  lifecycle {
    ignore_changes = [availability_domain, source_details, metadata]
  }
}

output "public_ip" {
  value = oci_core_instance.ai.public_ip
}
