// Rule engine: Atlas hard limits (errors), best practices (warnings) and design notes (info).
// Rules reflect Atlas behaviour as commonly documented; confirm edge cases against current docs.

import type { AtlasProject, Cluster, Design, Finding, Provider, Selection, Severity } from './types';
import { providerInfo, regionInfo, regionLabel, tierInfo, tierRam } from './catalog';
import { allRegions, nodeTotals, providersOf, regionKey, replicaGroups, resilience } from './defaults';

// ---------------------------------------------------------------- CIDR utils
export function parseCidr(cidr: string): { start: number; end: number; prefix: number } | null {
  const m = cidr.trim().match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/);
  if (!m) return null;
  const oct = m.slice(1, 5).map(Number);
  const prefix = Number(m[5]);
  if (oct.some((o) => o > 255) || prefix > 32) return null;
  const ip = ((oct[0] << 24) >>> 0) + (oct[1] << 16) + (oct[2] << 8) + oct[3];
  const size = 2 ** (32 - prefix);
  const start = Math.floor(ip / size) * size;
  return { start, end: start + size - 1, prefix };
}

export function cidrOverlap(a: string, b: string): boolean {
  const x = parseCidr(a);
  const y = parseCidr(b);
  if (!x || !y) return false;
  return x.start <= y.end && y.start <= x.end;
}

// ---------------------------------------------------------------- engine
export function validate(d: Design): Finding[] {
  const out: Finding[] = [];
  let n = 0;
  const add = (severity: Severity, category: string, title: string, detail: string, target?: Selection) =>
    out.push({ id: `f${n++}`, severity, category, title, detail, target });

  // ---- design-level
  if (d.projects.length === 0) add('info', 'Design', 'No Atlas projects yet', 'Add a project and at least one cluster to start.', { kind: 'design' });
  if (d.meta.requirements.rpoMinutes === null || d.meta.requirements.rtoMinutes === null)
    add('info', 'Requirements', 'RPO / RTO not captured', 'Capture the customer RPO/RTO — it drives region count, backup (PIT) and write concern choices.', { kind: 'design' });
  if (!d.org.federatedAuthSso)
    add('warning', 'Security', 'Atlas UI SSO not configured', 'Recommend Federated Authentication (SAML) with the customer IdP for Atlas UI access and role mapping.', { kind: 'org' });

  const names = new Map<string, number>();
  d.projects.forEach((p) => names.set(p.name.trim().toLowerCase(), (names.get(p.name.trim().toLowerCase()) ?? 0) + 1));
  for (const [nm, c] of names) if (c > 1) add('error', 'Projects', `Duplicate project name "${nm}"`, 'Project names must be unique within an organization.');

  const envs = new Set(d.projects.map((p) => p.environment));
  if (envs.has('PROD') && d.projects.some((p) => p.environment === 'PROD' && p.clusters.length > 0) && d.projects.length === 1 && d.projects[0].clusters.length > 1)
    add('info', 'Projects', 'Consider separate projects per environment', 'Projects are the boundary for network access, users, alerts and encryption keys. Keep prod and non-prod apart.');

  // ---- sites
  for (const s of d.sites) {
    const sel: Selection = { kind: 'site', id: s.id };
    if (s.kind === 'CLOUD_NETWORK') {
      if (!s.provider || !s.region) add('error', 'Customer network', `${s.name}: provider/region missing`, 'Cloud networks need provider and region.', sel);
      if (s.cidr && !parseCidr(s.cidr)) add('error', 'Customer network', `${s.name}: invalid CIDR "${s.cidr}"`, 'Use a.b.c.d/nn notation.', sel);
    }
    const used = d.projects.some((p) => p.connections.some((c) => c.siteId === s.id)) || d.siteLinks.some((l) => l.from === s.id || l.to === s.id);
    if (!used && s.kind !== 'USERS') add('info', 'Customer network', `${s.name} is not connected`, 'No Atlas connection or site link. How does it reach Atlas?', sel);
  }
  for (let i = 0; i < d.sites.length; i++)
    for (let j = i + 1; j < d.sites.length; j++) {
      const a = d.sites[i];
      const b = d.sites[j];
      const linked = d.siteLinks.some((l) => (l.from === a.id && l.to === b.id) || (l.from === b.id && l.to === a.id));
      if (linked && a.cidr && b.cidr && cidrOverlap(a.cidr, b.cidr))
        add('error', 'Customer network', `CIDR overlap: ${a.name} ↔ ${b.name}`, `${a.cidr} overlaps ${b.cidr} on routed networks.`, { kind: 'siteLink', id: d.siteLinks.find((l) => (l.from === a.id && l.to === b.id) || (l.from === b.id && l.to === a.id))!.id });
    }

  for (const p of d.projects) validateProject(d, p, add);

  const order: Record<Severity, number> = { error: 0, warning: 1, info: 2, ok: 3 };
  return out.sort((a, b) => order[a.severity] - order[b.severity]);
}

type Add = (severity: Severity, category: string, title: string, detail: string, target?: Selection) => void;

function validateProject(d: Design, p: AtlasProject, add: Add) {
  const prod = p.environment === 'PROD' || p.environment === 'DR';
  const psel: Selection = { kind: 'project', id: p.id };
  const nsel: Selection = { kind: 'networking', projectId: p.id };
  const ssel: Selection = { kind: 'security', projectId: p.id };

  if (p.clusters.length === 0) add('info', 'Project', `${p.name}: no clusters`, 'Add a cluster to this project.', psel);
  if (p.clusters.length > 25) add('warning', 'Project', `${p.name}: ${p.clusters.length} clusters`, 'Default limit is 25 dedicated clusters per project (can be raised by support).', psel);

  const cnames = new Set<string>();
  for (const c of p.clusters) {
    const k = c.name.toLowerCase();
    if (cnames.has(k)) add('error', 'Cluster', `Duplicate cluster name "${c.name}" in ${p.name}`, 'Cluster names must be unique per project.', psel);
    cnames.add(k);
    validateCluster(p, c, add);
  }

  // ---- network access
  const hasPublicOpen = p.ipAccessList.some((e) => e.cidr.trim() === '0.0.0.0/0');
  if (hasPublicOpen)
    add(prod ? 'error' : 'warning', 'Network access', `${p.name}: 0.0.0.0/0 in IP access list`, 'Allows connection attempts from anywhere on the internet. Restrict to known egress IPs or use private networking only.', nsel);
  for (const e of p.ipAccessList)
    if (!parseCidr(e.cidr) && !/^\d{1,3}(\.\d{1,3}){3}$/.test(e.cidr.trim()))
      add('error', 'Network access', `${p.name}: invalid access list entry "${e.cidr}"`, 'Use an IP or CIDR.', nsel);
  const privateConns = p.connections.filter((c) => c.type !== 'PUBLIC');
  if (prod && privateConns.length === 0 && p.clusters.some((c) => c.clusterClass === 'DEDICATED'))
    add('warning', 'Network access', `${p.name}: production with no private connectivity`, 'Recommend Private Endpoints (PrivateLink / Private Service Connect) or VPC peering for production workloads.', nsel);
  if (p.security.privateEndpointOnly && (p.ipAccessList.length > 0 || p.connections.some((c) => c.type === 'PUBLIC')))
    add('warning', 'Network access', `${p.name}: "private only" policy but public access configured`, 'IP access list entries or public connections conflict with the private-only policy.', nsel);
  if (p.clusters.some((c) => c.clusterClass !== 'DEDICATED') && privateConns.length > 0)
    add('warning', 'Network access', `${p.name}: Flex/Free clusters cannot use private networking`, 'Private endpoints and peering apply to dedicated (M10+) clusters only.', nsel);

  const clusterRegions = new Set(p.clusters.flatMap((c) => allRegions(c).map((r) => regionKey(r.provider, r.region))));
  const clusterProviders = new Set(p.clusters.flatMap(providersOf));

  const peKeys = new Map<string, number>();
  for (const conn of p.connections) {
    const site = d.sites.find((s) => s.id === conn.siteId);
    const label = `${p.name} → ${site?.name ?? '?'}`;
    if (!site) {
      add('error', 'Connectivity', `${label}: unknown site`, 'Connection references a deleted customer site.', nsel);
      continue;
    }
    if (conn.type === 'PUBLIC') continue;
    if (site.kind !== 'CLOUD_NETWORK') {
      add('error', 'Connectivity', `${label}: ${conn.type === 'PEERING' ? 'peering' : 'private endpoint'} requires a cloud VPC/VNet`, `On-prem and SaaS sites reach Atlas privately by routing through a cloud network (VPN / Direct Connect / ExpressRoute / Interconnect) that holds the endpoint or peering.`, nsel);
      continue;
    }
    if (site.provider !== conn.provider)
      add('error', 'Connectivity', `${label}: provider mismatch`, `${conn.type === 'PEERING' ? 'Peering' : 'Private endpoints'} only work within one provider. Site is ${site.provider}, Atlas side is ${conn.provider}.`, nsel);
    if (conn.type === 'PRIVATE_ENDPOINT') {
      const k = regionKey(conn.provider, conn.region);
      peKeys.set(k, (peKeys.get(k) ?? 0) + 1);
      if (site.region && site.region !== conn.region && site.provider === conn.provider)
        add('warning', 'Connectivity', `${label}: private endpoint in a different region than the VPC`, `Interface endpoints are regional. Create the Atlas endpoint service in ${regionLabel(site.provider, site.region)} or route to a VPC in ${regionLabel(conn.provider, conn.region)}.`, nsel);
      if (!clusterRegions.has(k) && !clusterProviders.has(conn.provider))
        add('warning', 'Connectivity', `${label}: no cluster nodes on ${conn.provider}`, 'A private endpoint on a provider where no cluster has nodes cannot reach any node.', nsel);
      else if (!clusterRegions.has(k))
        add('info', 'Connectivity', `${label}: endpoint region has no cluster nodes`, `Atlas can still reach nodes in other regions of the same provider over its backbone for replica sets, but latency and cross-region data transfer apply.`, nsel);
    } else if (conn.type === 'PEERING') {
      const cidr = p.atlasCidrs.find((b) => b.provider === conn.provider && (conn.provider === 'GCP' || b.region === conn.region));
      if (!cidr)
        add('warning', 'Connectivity', `${label}: Atlas CIDR not defined`, `Define the Atlas ${conn.provider} container CIDR${conn.provider === 'GCP' ? ' (one global VPC per project)' : ` for ${regionLabel(conn.provider, conn.region)}`} — must not overlap customer networks.`, nsel);
      else if (site.cidr && cidrOverlap(cidr.cidr, site.cidr))
        add('error', 'Connectivity', `${label}: Atlas CIDR ${cidr.cidr} overlaps ${site.cidr}`, 'Peered networks cannot have overlapping address space.', nsel);
      if (providersOf_project(p).size > 1)
        add('info', 'Connectivity', `${label}: peering with a multi-cloud project`, 'Peering only reaches nodes on the same provider. On failover to another cloud the app must reach those nodes too — plan connectivity per provider.', nsel);
    }
  }

  // Multi-region sharded/global + multiple PE regions => regionalized mode
  const multiRegionSharded = p.clusters.some(
    (c) => c.type !== 'REPLICASET' && new Set(allRegions(c).map((r) => regionKey(r.provider, r.region))).size > 1,
  );
  const peRegionCount = peKeys.size;
  if (multiRegionSharded && peRegionCount > 1 && !p.regionalizedPrivateEndpoints)
    add('error', 'Connectivity', `${p.name}: enable Regionalized Private Endpoints`, 'Multi-region sharded / global clusters with private endpoints in multiple regions require the project-level "Multi-Region Sharded Cluster" (regionalized) private endpoint mode; apps then use region-specific connection strings.', nsel);
  if (p.regionalizedPrivateEndpoints && !multiRegionSharded)
    add('info', 'Connectivity', `${p.name}: regionalized PE mode without multi-region sharded cluster`, 'Regionalized mode changes connection strings for all clusters in the project. Only needed for multi-region sharded/global clusters.', nsel);

  // Multi-region replica set: PE in each region recommended
  for (const c of p.clusters) {
    if (c.clusterClass !== 'DEDICATED') continue;
    const regs = allRegions(c).filter((r) => r.electable > 0);
    const peRegs = [...peKeys.keys()];
    if (peRegs.length > 0 && regs.length > 1) {
      const missing = regs.filter((r) => !peKeys.has(regionKey(r.provider, r.region)));
      const appSitesInMissing = missing.filter((r) => d.sites.some((s) => s.provider === r.provider && s.region === r.region));
      if (appSitesInMissing.length)
        add('warning', 'Connectivity', `${c.name}: app network in ${appSitesInMissing.map((r) => r.region).join(', ')} has no private endpoint there`, 'If the customer runs an app stack in a failover region, give it a local private endpoint so the app tier can fail over with the database.', nsel);
    }
  }

  // CIDR checks for Atlas containers
  for (const b of p.atlasCidrs) {
    const pc = parseCidr(b.cidr);
    if (!pc) {
      add('error', 'Connectivity', `${p.name}: invalid Atlas CIDR ${b.cidr}`, 'Use a.b.c.d/nn.', nsel);
      continue;
    }
    if (b.provider === 'AWS' && (pc.prefix < 21 || pc.prefix > 24))
      add('warning', 'Connectivity', `Atlas AWS CIDR ${b.cidr}: prefix /${pc.prefix}`, 'Atlas AWS containers use /21 to /24 (smaller blocks limit the number of regions/nodes).', nsel);
    if (b.provider === 'GCP' && pc.prefix > 18)
      add('warning', 'Connectivity', `Atlas GCP CIDR ${b.cidr}: prefix /${pc.prefix}`, 'Atlas GCP project VPC typically requires /18 (or larger) for multi-region deployments.', nsel);
    if (b.provider === 'AZURE' && pc.prefix > 24)
      add('warning', 'Connectivity', `Atlas Azure CIDR ${b.cidr}: prefix /${pc.prefix}`, 'Use /24 or larger for Atlas Azure containers.', nsel);
  }
  for (let i = 0; i < p.atlasCidrs.length; i++)
    for (let j = i + 1; j < p.atlasCidrs.length; j++)
      if (cidrOverlap(p.atlasCidrs[i].cidr, p.atlasCidrs[j].cidr))
        add('error', 'Connectivity', `${p.name}: Atlas CIDRs overlap`, `${p.atlasCidrs[i].cidr} overlaps ${p.atlasCidrs[j].cidr}.`, nsel);

  // ---- security
  const sec = p.security;
  if (prod && !sec.encryptionAtRestCmk)
    add('info', 'Security', `${p.name}: encryption at rest uses Atlas-managed keys`, 'Atlas encrypts all storage by default. Customer Key Management (AWS KMS / Azure Key Vault / GCP KMS) adds a customer-controlled layer — often required for PCI / HIPAA / FSI.', ssel);
  if (sec.encryptionAtRestCmk && !sec.cmkProvider) add('error', 'Security', `${p.name}: CMK provider not selected`, 'Select the KMS provider for Customer Key Management.', ssel);
  if (sec.encryptionAtRestCmk && p.clusters.some((c) => c.clusterClass !== 'DEDICATED'))
    add('error', 'Security', `${p.name}: CMK not available on Flex/Free`, 'Encryption at rest with customer keys requires dedicated clusters.', ssel);
  if (prod && !sec.auditing) add('info', 'Security', `${p.name}: database auditing off`, 'Enable Database Auditing for production if compliance (SOX, PCI, HIPAA) requires access trails.', ssel);
  if (sec.dbAuth.length === 0) add('error', 'Security', `${p.name}: no database auth method`, 'Select at least one database authentication method.', ssel);
  if (prod && sec.dbAuth.length === 1 && sec.dbAuth[0] === 'SCRAM')
    add('info', 'Security', `${p.name}: SCRAM only`, 'Consider Workforce/Workload Identity Federation (OIDC), AWS IAM or X.509 to avoid long-lived passwords for humans and apps.', ssel);
  if (sec.dbAuth.includes('LDAP'))
    add('info', 'Security', `${p.name}: LDAP selected`, 'Prefer Workforce Identity Federation (OIDC) for new designs; validate LDAP support for the target MongoDB version.', ssel);

  // ---- services
  for (const s of p.streams) {
    if (s.provider === 'GCP')
      add('warning', 'Stream Processing', `${s.name}: verify GCP availability`, 'Atlas Stream Processing launched on AWS and Azure; confirm current GCP region support.', { kind: 'services', projectId: p.id });
    if (!regionInfo(s.provider, s.region)) add('error', 'Stream Processing', `${s.name}: unknown region`, 'Pick a valid region.', { kind: 'services', projectId: p.id });
  }
}

function providersOf_project(p: AtlasProject): Set<Provider> {
  return new Set(p.clusters.flatMap(providersOf));
}

function validateCluster(p: AtlasProject, c: Cluster, add: Add) {
  const sel: Selection = { kind: 'cluster', projectId: p.id, id: c.id };
  const prod = p.environment === 'PROD' || p.environment === 'DR';
  const label = `${p.name} / ${c.name}`;

  if (!/^[a-zA-Z0-9][a-zA-Z0-9-]{0,63}$/.test(c.name))
    add('error', 'Cluster', `${label}: invalid name`, 'Cluster names: letters, numbers and hyphens, max 64 chars (first 23 chars should be unique for hostnames).', sel);

  // Shared/flex
  if (c.clusterClass !== 'DEDICATED') {
    if (prod) add('warning', 'Cluster', `${label}: ${c.clusterClass} tier in production`, 'Flex/Free have no SLA-backed dedicated resources, no private networking, no CMK, limited backups. Use M10+ (M30+ for prod).', sel);
    if (c.type !== 'REPLICASET') add('error', 'Cluster', `${label}: Flex/Free must be a replica set`, 'Sharding and global clusters require dedicated tiers.', sel);
    const rs = allRegions(c);
    if (rs.length > 1 || rs.some((r) => r.readOnly || r.analytics)) add('error', 'Cluster', `${label}: Flex/Free are single-region 3-node`, 'Multi-region, read-only and analytics nodes require dedicated tiers.', sel);
    return;
  }

  const t = tierInfo(c.tier);
  if (!t) add('error', 'Cluster', `${label}: unknown tier ${c.tier}`, '', sel);

  // Tier/provider support
  for (const prov of providersOf(c)) {
    if (t && !t.providers.includes(prov))
      add('error', 'Cluster', `${label}: ${c.tier} not offered on ${providerInfo(prov).label}`, `Pick a tier available on all providers used by this cluster.`, sel);
  }

  if (c.type !== 'REPLICASET' && tierRam(c.tier) < 8)
    add('error', 'Cluster', `${label}: sharded clusters require M30+`, 'Sharded and global clusters require M30 or larger.', sel);
  if (prod && t?.burstable)
    add('warning', 'Cluster', `${label}: ${c.tier} is a burstable tier`, 'M10/M20 run on burstable instances — recommend M30+ for production workloads.', sel);
  if (t?.family === 'NVME') {
    if (c.autoScaling.compute || c.autoScaling.storage)
      add('warning', 'Cluster', `${label}: NVMe tiers do not support auto-scaling`, 'NVMe storage is fixed per tier; auto-scaling is not available.', sel);
    if (providersOf(c).length > 1) add('error', 'Cluster', `${label}: NVMe not available on multi-cloud clusters`, 'Use general tiers for multi-cloud.', sel);
    if (!c.backup.enabled) add('error', 'Cluster', `${label}: NVMe requires Cloud Backup`, 'Cloud Backup must be enabled for NVMe clusters.', sel);
  }
  if (t && t.family !== 'NVME' && c.storageGb > t.maxStorageGb)
    add('error', 'Cluster', `${label}: ${c.storageGb} GB exceeds ${c.tier} max (${t.maxStorageGb} GB)`, 'Increase tier or shard the data.', sel);
  if (t && t.family !== 'NVME' && c.storageGb > 4096)
    add('error', 'Cluster', `${label}: storage > 4 TB per node`, 'Max 4 TB per node (higher with extended storage on select tiers). Shard to scale further.', sel);
  if (t && c.storageGb > 0 && c.storageGb / t.ramGb > 50)
    add('warning', 'Sizing', `${label}: disk:RAM ratio ${Math.round(c.storageGb / t.ramGb)}:1`, 'High disk-to-RAM ratio — validate working set fits in cache (WiredTiger ~50% RAM). Consider larger tier or sharding.', sel);
  if (c.volumeType === 'PROVISIONED' && !providersOf(c).every((x) => x === 'AWS'))
    add('error', 'Cluster', `${label}: provisioned IOPS is AWS-only`, 'Azure/GCP use performance tied to disk size / tier.', sel);

  // Auto-scaling
  if (c.autoScaling.compute && t?.family !== 'NVME') {
    if (tierRam(c.autoScaling.maxTier) < tierRam(c.tier))
      add('error', 'Auto-scaling', `${label}: max tier below current tier`, `Max ${c.autoScaling.maxTier} < ${c.tier}.`, sel);
    if (c.autoScaling.computeScaleDown && tierRam(c.autoScaling.minTier) > tierRam(c.tier))
      add('error', 'Auto-scaling', `${label}: min tier above current tier`, `Min ${c.autoScaling.minTier} > ${c.tier}.`, sel);
    if (tierInfo(c.autoScaling.maxTier)?.family !== t?.family)
      add('warning', 'Auto-scaling', `${label}: auto-scaling across tier families`, 'Auto-scaling stays within the same class (General vs Low-CPU).', sel);
  }
  if (prod && !c.autoScaling.storage && t?.family !== 'NVME')
    add('info', 'Auto-scaling', `${label}: storage auto-scaling off`, 'Recommend storage auto-scaling to avoid disk-full events.', sel);

  // Topology groups
  const groups = replicaGroups(c);
  if (c.type === 'GEOSHARDED') {
    if (c.zones.length === 0) add('error', 'Topology', `${label}: global cluster has no zones`, 'Add at least one zone.', sel);
    if (c.zones.length > 0 && c.zones.length < 2) add('info', 'Topology', `${label}: single-zone global cluster`, 'Global Clusters add value with 2+ zones (data locality / residency).', sel);
    if (!c.features.globalWritesManagedShardKeys)
      add('info', 'Topology', `${label}: self-managed sharding`, 'Self-managed sharding: you shard collections and define zones yourself (supports more than location-based keys).', sel);
    for (const z of c.zones) {
      if (!z.locations.trim()) add('info', 'Topology', `${label} / ${z.name}: no locations mapped`, 'Map countries/subdivisions to each zone (location field in the shard key).', sel);
    }
  }
  if (c.type === 'SHARDED' && c.numShards < 2) add('info', 'Topology', `${label}: 1 shard`, 'A single-shard cluster is valid (lets you scale out later) but adds mongos/config overhead today.', sel);
  if (c.type === 'SHARDED' && c.numShards > 70) add('warning', 'Topology', `${label}: ${c.numShards} shards`, 'Very large shard counts — engage MongoDB for review.', sel);

  for (const g of groups) {
    const gl = groups.length > 1 || c.type === 'GEOSHARDED' ? `${label} [${g.label}]` : label;
    const seen = new Set<string>();
    for (const r of g.regions) {
      const k = regionKey(r.provider, r.region);
      if (seen.has(k)) add('error', 'Topology', `${gl}: region ${r.region} listed twice`, 'Each region may appear once per replica set; adjust node counts instead.', sel);
      seen.add(k);
      if (!regionInfo(r.provider, r.region)) add('error', 'Topology', `${gl}: unknown region ${r.provider}/${r.region}`, '', sel);
      if (r.electable + r.readOnly + r.analytics === 0) add('warning', 'Topology', `${gl}: ${r.region} has no nodes`, 'Remove the region or add nodes.', sel);
      if (r.electable < 0 || r.readOnly < 0 || r.analytics < 0) add('error', 'Topology', `${gl}: negative node count`, '', sel);
    }
    const res = resilience(g.regions);
    const total = g.regions.reduce((s, r) => s + r.electable + r.readOnly + r.analytics, 0);
    if (res.electable === 0) add('error', 'Topology', `${gl}: no electable nodes`, 'At least one region needs electable nodes.', sel);
    else if (![3, 5, 7].includes(res.electable))
      add('error', 'Topology', `${gl}: ${res.electable} electable nodes`, 'Atlas requires 3, 5 or 7 electable nodes per replica set / shard (odd count for elections).', sel);
    if (total > 50) add('error', 'Topology', `${gl}: ${total} nodes`, 'Max 50 nodes per replica set / shard.', sel);

    const multiRegion = g.regions.filter((r) => r.electable > 0).length;
    if (res.electable >= 3 && multiRegion === 1 && prod)
      add('info', 'Resilience', `${gl}: single-region`, 'Survives node and availability-zone failure (nodes spread across AZs). Does not survive a full region outage — add regions if RTO/RPO requires.', sel);
    if (multiRegion === 2)
      add('warning', 'Resilience', `${gl}: electable nodes in exactly 2 regions`, `Losing ${res.worstRegion ?? 'the majority region'} leaves no primary (no majority). Use 3 regions (e.g. 2-2-1) to survive a region outage automatically.`, sel);
    if (multiRegion >= 3 && !res.survivesRegion)
      add('warning', 'Resilience', `${gl}: does not survive loss of ${res.worstRegion}`, 'Rebalance electable nodes so no single region holds a majority (e.g. 2-2-1, 2-2-2-1).', sel);
    if (multiRegion >= 3 && res.survivesRegion)
      add('ok', 'Resilience', `${gl}: survives a full region outage`, `Majority ${res.majority}/${res.electable} remains after losing any one region.`, sel);
    const provs = new Set(g.regions.filter((r) => r.electable > 0).map((r) => r.provider));
    if (provs.size > 1)
      add(res.survivesProvider ? 'ok' : 'warning', 'Resilience', `${gl}: ${res.survivesProvider ? 'survives' : 'does NOT survive'} a cloud provider outage`, res.survivesProvider ? 'No single provider holds a majority of electable nodes.' : 'One provider holds a majority of electable nodes — losing it loses the primary.', sel);
    const preferred = g.regions.find((r) => r.electable > 0);
    if (preferred && multiRegion > 1 && preferred.electable < 2)
      add('info', 'Resilience', `${gl}: preferred region has 1 electable node`, `A node failure in ${preferred.region} moves the primary to another region (higher app latency). 2 nodes in the preferred region keep failover local.`, sel);
    if (multiRegion > 1 && c.writeConcern === 'majority')
      add('info', 'Latency', `${gl}: majority writes cross regions`, `w:majority (${res.majority}/${res.electable}) needs acknowledgement from ${preferred && preferred.electable >= res.majority ? 'the preferred region only' : 'at least one other region'} — factor inter-region RTT into write latency.`, sel);
  }

  // Analytics
  const totals = nodeTotals(c);
  if (totals.analytics > 0) {
    if (!c.readPreference.includes('analytics'))
      add('info', 'Workload isolation', `${label}: analytics nodes present`, 'BI/analytics clients must target them with readPreference=secondary + readPreferenceTags nodeType:ANALYTICS (Atlas SQL / BI tools).', sel);
    if (c.analyticsTier && tierRam(c.analyticsTier) < tierRam(c.tier) / 4)
      add('warning', 'Workload isolation', `${label}: analytics tier much smaller than base`, 'Very small analytics nodes may fall behind on replication (replication lag).', sel);
  }
  if (c.analyticsTier && c.analyticsTier !== c.tier && totals.analytics === 0)
    add('info', 'Workload isolation', `${label}: analytics tier set but no analytics nodes`, 'Add analytics nodes or clear the analytics tier.', sel);

  // Search
  if (c.search.mode === 'DEDICATED') {
    if (totals.search === 0) add('error', 'Search', `${label}: dedicated search with 0 search nodes`, 'Set search node count per region (min 2 for HA).', sel);
    for (const r of allRegions(c)) {
      if (r.searchNodes === 1) add('warning', 'Search', `${label}: 1 search node in ${r.region}`, 'Use 2+ search nodes per region for high availability.', sel);
      if (r.searchNodes > 32) add('error', 'Search', `${label}: >32 search nodes in ${r.region}`, 'Max 32 search nodes per region.', sel);
    }
    if (tierRam(c.tier) < 2 || c.clusterClass !== 'DEDICATED') add('error', 'Search', `${label}: search nodes require M10+`, '', sel);
  }
  if (c.search.vectorSearch && c.search.mode === 'COUPLED' && prod)
    add('info', 'Search', `${label}: Vector Search on coupled architecture`, 'For production RAG / heavy vector workloads, dedicated Search Nodes give workload isolation and independent scaling.', sel);
  if (c.search.vectorSearch && c.search.mode === 'NONE')
    add('error', 'Search', `${label}: Vector Search enabled but search mode is NONE`, 'Choose coupled or dedicated search.', sel);

  // Backup
  if (prod && !c.backup.enabled) add('error', 'Backup', `${label}: backups disabled in production`, 'Enable Cloud Backup for production clusters.', sel);
  if (prod && c.backup.enabled && !c.backup.continuous)
    add('info', 'Backup', `${label}: no continuous (PIT) backup`, 'Snapshots only → RPO = snapshot interval. Continuous Cloud Backup gives point-in-time restore (RPO ~1 min).', sel);
  if (c.backup.continuous && (c.backup.pitWindowDays < 1 || c.backup.pitWindowDays > 35))
    add('warning', 'Backup', `${label}: PIT window ${c.backup.pitWindowDays}d`, 'Typical PIT restore window is 1–7 days (configurable); validate against the backup policy.', sel);
  const clusterRegionKeys = new Set(allRegions(c).map((r) => regionKey(r.provider, r.region)));
  if (prod && c.backup.enabled && c.backup.copyRegions.length === 0 && clusterRegionKeys.size === 1)
    add('info', 'Backup', `${label}: snapshots stay in one region`, 'Multi-Region Snapshot Distribution copies snapshots to another region for DR / compliance.', sel);

  // Version
  if (c.mongoVersion === '6.0') add('warning', 'Version', `${label}: MongoDB 6.0`, '6.0 reached end of life — target 8.0.', sel);
  if (c.mongoVersion === '7.0') add('info', 'Version', `${label}: MongoDB 7.0`, 'Consider 8.0 for performance improvements and Queryable Encryption range queries.', sel);

  if (prod && !c.features.terminationProtection) add('warning', 'Cluster', `${label}: termination protection off`, 'Enable termination protection for production clusters.', sel);
  if (c.features.queryableEncryption && c.mongoVersion === '6.0')
    add('error', 'Security', `${label}: Queryable Encryption requires 7.0+`, '', sel);
  if (c.features.onlineArchive && c.type === 'GEOSHARDED')
    add('info', 'Data tiering', `${label}: Online Archive on global cluster`, 'Validate archive region/residency requirements: archives are stored in one cloud object store region.', sel);
  if (c.writeConcern === '1' && prod)
    add('warning', 'Durability', `${label}: w:1`, 'w:1 acknowledged writes can roll back on failover. Default to w:majority for durability.', sel);
}
