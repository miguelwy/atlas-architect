// Terraform scaffold for the mongodbatlas provider (2.x attribute syntax).
// Intent: hand the customer a starting point that mirrors the agreed design — not a production module.

import type { AtlasProject, Cluster, Design, RegionConfig } from './types';
import { regionInfo, tierInfo } from './catalog';
import { priorities, replicaGroups } from './defaults';

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'x';

const q = (s: string) => JSON.stringify(s);

function regionConfigsHcl(c: Cluster, regions: RegionConfig[], indent: string): string {
  const pr = priorities(regions);
  const nvme = tierInfo(c.tier)?.family === 'NVME';
  const lines: string[] = [];
  for (const r of regions) {
    const spec = (n: number, size: string) => {
      const parts = [`instance_size = ${q(size)}`, `node_count = ${n}`];
      if (c.volumeType === 'PROVISIONED' && r.provider === 'AWS') parts.push(`ebs_volume_type = "PROVISIONED"`, `disk_iops = ${c.provisionedIops}`);
      if (!nvme) parts.push(`disk_size_gb = ${c.storageGb}`);
      return `{ ${parts.join(', ')} }`;
    };
    lines.push(`${indent}{`);
    lines.push(`${indent}  provider_name = ${q(r.provider)}`);
    lines.push(`${indent}  region_name   = ${q(r.region)}`);
    lines.push(`${indent}  priority      = ${pr.get(r.id)}`);
    if (r.electable > 0) lines.push(`${indent}  electable_specs = ${spec(r.electable, c.tier)}`);
    if (r.readOnly > 0) lines.push(`${indent}  read_only_specs = ${spec(r.readOnly, c.tier)}`);
    if (r.analytics > 0) lines.push(`${indent}  analytics_specs = ${spec(r.analytics, c.analyticsTier || c.tier)}`);
    if (c.autoScaling.compute && !nvme) {
      lines.push(`${indent}  auto_scaling = {`);
      lines.push(`${indent}    compute_enabled            = true`);
      lines.push(`${indent}    compute_scale_down_enabled = ${c.autoScaling.computeScaleDown}`);
      lines.push(`${indent}    compute_min_instance_size  = ${q(c.autoScaling.minTier)}`);
      lines.push(`${indent}    compute_max_instance_size  = ${q(c.autoScaling.maxTier)}`);
      lines.push(`${indent}    disk_gb_enabled            = ${c.autoScaling.storage}`);
      lines.push(`${indent}  }`);
    } else if (!nvme) {
      lines.push(`${indent}  auto_scaling = { disk_gb_enabled = ${c.autoScaling.storage} }`);
    }
    if (r.analytics > 0 && c.autoScaling.analyticsCompute) {
      lines.push(`${indent}  analytics_auto_scaling = {`);
      lines.push(`${indent}    compute_enabled           = true`);
      lines.push(`${indent}    compute_min_instance_size = ${q(c.analyticsTier || c.autoScaling.minTier)}`);
      lines.push(`${indent}    compute_max_instance_size = ${q(c.autoScaling.maxTier)}`);
      lines.push(`${indent}  }`);
    }
    lines.push(`${indent}},`);
  }
  return lines.join('\n');
}

function clusterHcl(p: AtlasProject, c: Cluster): string {
  const pRef = `mongodbatlas_project.${slug(p.name)}.id`;
  const name = slug(c.name);
  const out: string[] = [];
  if (c.clusterClass === 'FLEX') {
    const r = c.regions[0];
    out.push(`resource "mongodbatlas_flex_cluster" ${q(name)} {`);
    out.push(`  project_id = ${pRef}`);
    out.push(`  name       = ${q(c.name)}`);
    out.push(`  provider_settings = { backing_provider_name = ${q(r?.provider ?? 'AWS')}, region_name = ${q(r?.region ?? 'US_EAST_1')} }`);
    out.push(`  termination_protection_enabled = ${c.features.terminationProtection}`);
    out.push(`}`);
    return out.join('\n');
  }
  if (c.clusterClass === 'FREE') return `# ${c.name}: M0 free cluster — create in the Atlas UI (not recommended for managed IaC).`;

  out.push(`resource "mongodbatlas_advanced_cluster" ${q(name)} {`);
  out.push(`  project_id     = ${pRef}`);
  out.push(`  name           = ${q(c.name)}`);
  out.push(`  cluster_type   = ${q(c.type)}`);
  if (!c.mongoVersion.startsWith('Latest')) out.push(`  mongo_db_major_version = ${q(c.mongoVersion)}`);
  else out.push(`  version_release_system = "CONTINUOUS"`);
  out.push(`  backup_enabled = ${c.backup.enabled}`);
  if (c.backup.continuous) out.push(`  pit_enabled    = true`);
  out.push(`  termination_protection_enabled = ${c.features.terminationProtection}`);
  if (c.type === 'GEOSHARDED') out.push(`  global_cluster_self_managed_sharding = ${!c.features.globalWritesManagedShardKeys}`);
  out.push(``);
  out.push(`  replication_specs = [`);
  for (const g of replicaGroups(c)) {
    for (let s = 0; s < g.shards; s++) {
      out.push(`    {`);
      if (c.type === 'GEOSHARDED') out.push(`      zone_name = ${q(g.label)}`);
      if (g.shards > 1 || c.type !== 'REPLICASET') out.push(`      # shard ${s + 1} of ${g.shards}${c.type === 'GEOSHARDED' ? ` in zone ${g.label}` : ''}`);
      out.push(`      region_configs = [`);
      out.push(regionConfigsHcl(c, g.regions, '        '));
      out.push(`      ]`);
      out.push(`    },`);
    }
  }
  out.push(`  ]`);
  if (c.features.terminationProtection) {
    out.push(``);
    out.push(`  lifecycle { prevent_destroy = true }`);
  }
  out.push(`}`);

  if (c.search.mode === 'DEDICATED') {
    const nodes = Math.max(...c.regions.map((r) => r.searchNodes), 2);
    out.push(``);
    out.push(`resource "mongodbatlas_search_deployment" ${q(name + '_search')} {`);
    out.push(`  project_id   = ${pRef}`);
    out.push(`  cluster_name = mongodbatlas_advanced_cluster.${name}.name`);
    out.push(`  specs = [{ instance_size = ${q(c.search.tier)}, node_count = ${nodes} }]`);
    out.push(`}`);
  }

  if (c.backup.enabled) {
    const b = c.backup;
    out.push(``);
    out.push(`resource "mongodbatlas_cloud_backup_schedule" ${q(name + '_backup')} {`);
    out.push(`  project_id   = ${pRef}`);
    out.push(`  cluster_name = mongodbatlas_advanced_cluster.${name}.name`);
    out.push(`  reference_hour_of_day    = 3`);
    out.push(`  reference_minute_of_hour = 0`);
    if (b.continuous) out.push(`  restore_window_days      = ${b.pitWindowDays}`);
    out.push(`  policy_item_hourly  { frequency_interval = 6, retention_unit = "days",   retention_value = ${b.hourlyRetentionDays} }`);
    out.push(`  policy_item_daily   { frequency_interval = 1, retention_unit = "days",   retention_value = ${b.dailyRetentionDays} }`);
    out.push(`  policy_item_weekly  { frequency_interval = 6, retention_unit = "weeks",  retention_value = ${b.weeklyRetentionWeeks} }`);
    out.push(`  policy_item_monthly { frequency_interval = 40, retention_unit = "months", retention_value = ${b.monthlyRetentionMonths} }`);
    if (b.yearlyRetentionYears > 0) out.push(`  policy_item_yearly  { frequency_interval = 12, retention_unit = "years",  retention_value = ${b.yearlyRetentionYears} }`);
    for (const cr of b.copyRegions) {
      const [prov, reg] = cr.split(':');
      out.push(`  copy_settings {`);
      out.push(`    cloud_provider     = ${q(prov)}`);
      out.push(`    region_name        = ${q(reg)}`);
      out.push(`    zone_id            = mongodbatlas_advanced_cluster.${name}.replication_specs[0].zone_id`);
      out.push(`    frequencies        = ["HOURLY", "DAILY", "WEEKLY", "MONTHLY", "ON_DEMAND"]`);
      out.push(`    should_copy_oplogs = ${b.continuous}`);
      out.push(`  }`);
    }
    out.push(`}`);
  }
  return out.join('\n');
}

export function toTerraform(d: Design): string {
  const out: string[] = [];
  out.push(`# =============================================================================`);
  out.push(`# ${d.meta.title} — ${d.meta.customer}`);
  out.push(`# Generated by Atlas Architect. STARTER SCAFFOLD: review, parameterise and test`);
  out.push(`# before apply. Uses mongodbatlas provider 2.x attribute syntax.`);
  out.push(`# =============================================================================`);
  out.push(``);
  out.push(`terraform {`);
  out.push(`  required_providers {`);
  out.push(`    mongodbatlas = { source = "mongodb/mongodbatlas", version = "~> 2.0" }`);
  out.push(`  }`);
  out.push(`}`);
  out.push(``);
  out.push(`variable "atlas_org_id" { type = string }`);
  out.push(``);

  for (const p of d.projects) {
    const ps = slug(p.name);
    out.push(`# -----------------------------------------------------------------------------`);
    out.push(`# Project: ${p.name} (${p.environment})`);
    out.push(`# -----------------------------------------------------------------------------`);
    out.push(`resource "mongodbatlas_project" ${q(ps)} {`);
    out.push(`  name   = ${q(p.name)}`);
    out.push(`  org_id = var.atlas_org_id`);
    out.push(`}`);
    out.push(``);

    for (const e of p.ipAccessList) {
      out.push(`resource "mongodbatlas_project_ip_access_list" ${q(`${ps}_${slug(e.cidr)}`)} {`);
      out.push(`  project_id = mongodbatlas_project.${ps}.id`);
      out.push(`  cidr_block = ${q(e.cidr.includes('/') ? e.cidr : e.cidr + '/32')}`);
      out.push(`  comment    = ${q(e.comment)}`);
      out.push(`}`);
      out.push(``);
    }

    for (const b of p.atlasCidrs) {
      out.push(`resource "mongodbatlas_network_container" ${q(`${ps}_${slug(b.provider + '_' + (b.region || 'global'))}`)} {`);
      out.push(`  project_id       = mongodbatlas_project.${ps}.id`);
      out.push(`  atlas_cidr_block = ${q(b.cidr)}`);
      out.push(`  provider_name    = ${q(b.provider)}`);
      if (b.provider === 'AWS') out.push(`  region_name      = ${q(b.region)}`);
      if (b.provider === 'AZURE') out.push(`  region           = ${q(b.region)}`);
      out.push(`}`);
      out.push(``);
    }

    if (p.regionalizedPrivateEndpoints) {
      out.push(`resource "mongodbatlas_private_endpoint_regional_mode" ${q(ps)} {`);
      out.push(`  project_id = mongodbatlas_project.${ps}.id`);
      out.push(`  enabled    = true`);
      out.push(`}`);
      out.push(``);
    }

    for (const c of p.clusters) {
      out.push(clusterHcl(p, c));
      out.push(``);
    }

    for (const cn of p.connections) {
      const site = d.sites.find((s) => s.id === cn.siteId);
      const cs = `${ps}_${slug(site?.name ?? cn.id)}`;
      if (cn.type === 'PRIVATE_ENDPOINT') {
        out.push(`# Private endpoint: ${site?.name} → ${p.name} (${cn.provider} ${regionInfo(cn.provider, cn.region)?.native ?? cn.region})`);
        out.push(`resource "mongodbatlas_privatelink_endpoint" ${q(cs)} {`);
        out.push(`  project_id    = mongodbatlas_project.${ps}.id`);
        out.push(`  provider_name = ${q(cn.provider)}`);
        out.push(`  region        = ${q(regionInfo(cn.provider, cn.region)?.native ?? cn.region)}`);
        out.push(`}`);
        out.push(``);
        out.push(`# Create the ${cn.provider === 'AWS' ? 'aws_vpc_endpoint (Interface)' : cn.provider === 'AZURE' ? 'azurerm_private_endpoint' : 'google_compute_forwarding_rule(s) for PSC'} in the customer network, then:`);
        out.push(`resource "mongodbatlas_privatelink_endpoint_service" ${q(cs)} {`);
        out.push(`  project_id          = mongodbatlas_privatelink_endpoint.${cs}.project_id`);
        out.push(`  private_link_id     = mongodbatlas_privatelink_endpoint.${cs}.private_link_id`);
        out.push(`  provider_name       = ${q(cn.provider)}`);
        out.push(`  endpoint_service_id = "<customer endpoint id>" # TODO`);
        if (cn.provider === 'AZURE') out.push(`  private_endpoint_ip_address = "<private endpoint IP>" # TODO`);
        if (cn.provider === 'GCP') out.push(`  gcp_project_id      = "<customer gcp project>" # TODO`);
        out.push(`}`);
        out.push(``);
      } else if (cn.type === 'PEERING') {
        const cont = `${ps}_${slug(cn.provider + '_' + (cn.provider === 'GCP' ? 'global' : cn.region))}`;
        out.push(`# Peering: ${site?.name} ↔ ${p.name}`);
        out.push(`resource "mongodbatlas_network_peering" ${q(cs)} {`);
        out.push(`  project_id    = mongodbatlas_project.${ps}.id`);
        out.push(`  container_id  = mongodbatlas_network_container.${cont}.container_id`);
        out.push(`  provider_name = ${q(cn.provider)}`);
        if (cn.provider === 'AWS') {
          out.push(`  accepter_region_name   = ${q(regionInfo(site?.provider, site?.region)?.native ?? '')}`);
          out.push(`  aws_account_id         = ${q(site?.accountRef || '<aws account>')}`);
          out.push(`  vpc_id                 = "<vpc id>" # TODO`);
          out.push(`  route_table_cidr_block = ${q(site?.cidr ?? '')}`);
        } else if (cn.provider === 'AZURE') {
          out.push(`  azure_directory_id    = "<tenant id>" # TODO`);
          out.push(`  azure_subscription_id = ${q(site?.accountRef || '<subscription>')}`);
          out.push(`  resource_group_name   = "<rg>" # TODO`);
          out.push(`  vnet_name             = "<vnet>" # TODO`);
        } else {
          out.push(`  gcp_project_id = ${q(site?.accountRef || '<gcp project>')}`);
          out.push(`  network_name   = "<vpc network>" # TODO`);
        }
        out.push(`}`);
        out.push(``);
      }
    }

    if (p.security.encryptionAtRestCmk && p.security.cmkProvider) {
      out.push(`resource "mongodbatlas_encryption_at_rest" ${q(ps)} {`);
      out.push(`  project_id = mongodbatlas_project.${ps}.id`);
      if (p.security.cmkProvider === 'AWS')
        out.push(`  aws_kms_config = { enabled = true, customer_master_key_id = "<kms key id>", region = "<region>", role_id = "<cloud provider access role id>" }`);
      if (p.security.cmkProvider === 'AZURE')
        out.push(`  azure_key_vault_config = { enabled = true, key_vault_name = "<kv>", key_identifier = "<key id>", azure_environment = "AZURE", subscription_id = "<sub>", resource_group_name = "<rg>", tenant_id = "<tenant>", client_id = "<app id>", secret = var.azure_secret }`);
      if (p.security.cmkProvider === 'GCP')
        out.push(`  google_cloud_kms_config = { enabled = true, key_version_resource_id = "<key version>", service_account_key = var.gcp_sa_key }`);
      out.push(`}`);
      out.push(``);
    }
    if (p.security.auditing) {
      out.push(`resource "mongodbatlas_auditing" ${q(ps)} {`);
      out.push(`  project_id = mongodbatlas_project.${ps}.id`);
      out.push(`  enabled    = true`);
      out.push(`  audit_authorization_success = false`);
      out.push(`}`);
      out.push(``);
    }
    for (const s of p.streams) {
      out.push(`resource "mongodbatlas_stream_instance" ${q(`${ps}_${slug(s.name)}`)} {`);
      out.push(`  project_id    = mongodbatlas_project.${ps}.id`);
      out.push(`  instance_name = ${q(s.name)}`);
      out.push(`  data_process_region = { region = ${q(s.region)}, cloud_provider = ${q(s.provider)} }`);
      out.push(`  stream_config = { tier = ${q(s.tier)} }`);
      out.push(`}`);
      out.push(``);
    }
    for (const f of p.federation) {
      out.push(`resource "mongodbatlas_federated_database_instance" ${q(`${ps}_${slug(f.name)}`)} {`);
      out.push(`  project_id = mongodbatlas_project.${ps}.id`);
      out.push(`  name       = ${q(f.name)}`);
      out.push(`  # sources: ${f.sources}`);
      out.push(`  # storage_databases / storage_stores: TODO`);
      out.push(`}`);
      out.push(``);
    }
  }
  return out.join('\n');
}
