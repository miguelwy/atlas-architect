import type { Cluster, Design, Finding } from './types';
import { AUTH_METHODS, providerInfo, regionLabel, tierInfo } from './catalog';
import { clusterKind, nodeTotals, priorities, replicaGroups, resilience } from './defaults';

export interface BomRow {
  project: string;
  cluster: string;
  role: string;
  tier: string;
  count: number;
  vcpu: number;
  ramGb: number;
  storageGb: number;
  where: string;
}

export function billOfMaterials(d: Design): BomRow[] {
  const rows: BomRow[] = [];
  for (const p of d.projects)
    for (const c of p.clusters) {
      if (c.clusterClass !== 'DEDICATED') {
        rows.push({ project: p.name, cluster: c.name, role: c.clusterClass === 'FLEX' ? 'Flex' : 'Free (M0)', tier: c.clusterClass, count: 1, vcpu: 0, ramGb: 0, storageGb: 0, where: c.regions.map((r) => `${r.provider}:${r.region}`).join(', ') });
        continue;
      }
      const t = tierInfo(c.tier);
      const at = tierInfo(c.analyticsTier || c.tier);
      const storage = t?.family === 'NVME' ? t.defaultStorageGb : c.storageGb;
      const push = (role: string, tier: string, count: number, ti = t, where: string) => {
        if (count <= 0) return;
        rows.push({ project: p.name, cluster: c.name, role, tier, count, vcpu: (ti?.vcpu ?? 0) * count, ramGb: (ti?.ramGb ?? 0) * count, storageGb: storage * count, where });
      };
      for (const g of replicaGroups(c))
        for (const r of g.regions) {
          const where = `${r.provider}:${r.region}${g.shards > 1 ? ` ×${g.shards} shards` : ''}${c.type === 'GEOSHARDED' ? ` [${g.label}]` : ''}`;
          push('Electable', c.tier, r.electable * g.shards, t, where);
          push('Read-only', c.tier, r.readOnly * g.shards, t, where);
          push('Analytics', c.analyticsTier || c.tier, r.analytics * g.shards, at, where);
        }
      if (c.search.mode === 'DEDICATED')
        for (const r of c.type === 'GEOSHARDED' ? c.zones.flatMap((z) => z.regions) : c.regions)
          if (r.searchNodes > 0)
            rows.push({ project: p.name, cluster: c.name, role: 'Search node', tier: c.search.tier, count: r.searchNodes, vcpu: 0, ramGb: 0, storageGb: 0, where: `${r.provider}:${r.region}` });
    }
  return rows;
}

const yn = (b: boolean) => (b ? 'Yes' : 'No');

function clusterSection(c: Cluster): string {
  const L: string[] = [];
  const t = nodeTotals(c);
  L.push(`#### Cluster \`${c.name}\``);
  L.push(``);
  L.push(`- **Type:** ${clusterKind(c)}`);
  if (c.clusterClass === 'DEDICATED') {
    L.push(`- **Tier:** ${c.tier}${tierInfo(c.tier) ? ` (${tierInfo(c.tier)!.vcpu} vCPU / ${tierInfo(c.tier)!.ramGb} GB RAM, approx.)` : ''}${c.analyticsTier && c.analyticsTier !== c.tier ? ` · Analytics tier ${c.analyticsTier}` : ''}`);
    L.push(`- **Storage:** ${tierInfo(c.tier)?.family === 'NVME' ? 'Local NVMe (fixed)' : `${c.storageGb} GB${c.volumeType === 'PROVISIONED' ? ` · ${c.provisionedIops} provisioned IOPS` : ''}`}`);
    L.push(`- **MongoDB:** ${c.mongoVersion}`);
    L.push(`- **Nodes:** ${t.electable} electable · ${t.readOnly} read-only · ${t.analytics} analytics${t.search ? ` · ${t.search} search` : ''}`);
    L.push(`- **Auto-scaling:** compute ${c.autoScaling.compute ? `${c.autoScaling.minTier}–${c.autoScaling.maxTier}` : 'off'}, storage ${c.autoScaling.storage ? 'on' : 'off'}`);
    L.push(`- **Backup:** ${c.backup.enabled ? `Cloud Backup${c.backup.continuous ? `, continuous PIT (${c.backup.pitWindowDays}d)` : ''}${c.backup.copyRegions.length ? `, copies to ${c.backup.copyRegions.join(', ')}` : ''}` : 'Disabled'}`);
    L.push(`- **Search:** ${c.search.mode === 'DEDICATED' ? `Dedicated search nodes (${c.search.tier})` : c.search.mode === 'COUPLED' ? 'Coupled (mongot on data nodes)' : 'None'}${c.search.vectorSearch ? ' · Vector Search' : ''}`);
  }
  L.push(`- **Read preference / write concern:** ${c.readPreference} / ${c.writeConcern}`);
  const feats = Object.entries(c.features)
    .filter(([, v]) => v)
    .map(([k]) => k.replace(/([A-Z])/g, ' $1').toLowerCase());
  if (feats.length) L.push(`- **Features:** ${feats.join(', ')}`);
  if (c.workload) L.push(`- **Workload:** ${c.workload}`);
  L.push(``);
  for (const g of replicaGroups(c)) {
    const res = resilience(g.regions);
    const pr = priorities(g.regions);
    L.push(`${c.type === 'GEOSHARDED' ? `Zone **${g.label}** (${g.shards} shard${g.shards > 1 ? 's' : ''})` : c.type === 'SHARDED' ? `Per-shard topology (×${g.shards})` : 'Topology'}:`);
    L.push(``);
    L.push(`| Region | Priority | Electable | Read-only | Analytics |${c.search.mode === 'DEDICATED' ? ' Search |' : ''}`);
    L.push(`|---|---|---|---|---|${c.search.mode === 'DEDICATED' ? '---|' : ''}`);
    for (const r of g.regions)
      L.push(`| ${providerInfo(r.provider).label} ${regionLabel(r.provider, r.region)} | ${pr.get(r.id) || '—'} | ${r.electable} | ${r.readOnly} | ${r.analytics} |${c.search.mode === 'DEDICATED' ? ` ${r.searchNodes} |` : ''}`);
    L.push(``);
    L.push(`Majority ${res.majority}/${res.electable} · survives region outage: **${yn(res.survivesRegion)}**${new Set(g.regions.map((r) => r.provider)).size > 1 ? ` · survives provider outage: **${yn(res.survivesProvider)}**` : ''}`);
    L.push(``);
  }
  if (c.notes) L.push(`> ${c.notes}`, ``);
  return L.join('\n');
}

export function toMarkdown(d: Design, findings: Finding[]): string {
  const L: string[] = [];
  const req = d.meta.requirements;
  L.push(`# ${d.meta.title}`);
  L.push(``);
  L.push(`**Customer:** ${d.meta.customer}  `);
  L.push(`**Status:** ${d.meta.status.replace('_', ' ').toLowerCase()}  `);
  if (d.meta.author) L.push(`**Prepared by:** ${d.meta.author}  `);
  L.push(`**Date:** ${new Date().toISOString().slice(0, 10)}`);
  L.push(``);
  L.push(`## Requirements`);
  L.push(``);
  L.push(`| Item | Value |`);
  L.push(`|---|---|`);
  L.push(`| RPO | ${req.rpoMinutes ?? 'TBD'}${req.rpoMinutes !== null ? ' min' : ''} |`);
  L.push(`| RTO | ${req.rtoMinutes ?? 'TBD'}${req.rtoMinutes !== null ? ' min' : ''} |`);
  L.push(`| Availability target | ${req.availabilityTarget || 'TBD'} |`);
  L.push(`| Data residency | ${req.dataResidency || '—'} |`);
  L.push(`| Compliance | ${req.compliance || '—'} |`);
  L.push(`| Peak ops/sec | ${req.peakOpsPerSec || '—'} |`);
  L.push(`| Data size | ${req.dataSizeGb || '—'} |`);
  L.push(`| Growth | ${req.growth || '—'} |`);
  L.push(``);
  if (d.meta.notes) L.push(d.meta.notes, ``);

  L.push(`## Organization`);
  L.push(``);
  L.push(`- Org: ${d.org.name}`);
  L.push(`- Atlas UI SSO (Federated Auth): ${yn(d.org.federatedAuthSso)}${d.org.federatedAuthSso ? ` — ${d.org.idp}` : ''}`);
  L.push(`- Support: ${d.org.supportPlan || 'TBD'} · Billing: ${d.org.billing || 'TBD'}`);
  L.push(`- Require API access list: ${yn(d.org.apiAccessListRequired)}`);
  if (d.org.monitoringIntegrations) L.push(`- Monitoring integrations: ${d.org.monitoringIntegrations}`);
  L.push(``);

  if (d.sites.length) {
    L.push(`## Customer networks`);
    L.push(``);
    L.push(`| Name | Type | Location | CIDR | Workloads |`);
    L.push(`|---|---|---|---|---|`);
    for (const s of d.sites)
      L.push(`| ${s.name} | ${s.kind.replace('_', ' ').toLowerCase()} | ${s.provider ? `${providerInfo(s.provider).label} ${regionLabel(s.provider, s.region)}` : '—'} | ${s.cidr || '—'} | ${s.workloads || '—'} |`);
    L.push(``);
    if (d.siteLinks.length) {
      L.push(`Interconnects:`);
      L.push(``);
      for (const l of d.siteLinks) {
        const a = d.sites.find((s) => s.id === l.from)?.name;
        const b = d.sites.find((s) => s.id === l.to)?.name;
        L.push(`- ${a} ↔ ${b}: ${l.type.replace('_', ' ')}`);
      }
      L.push(``);
    }
  }

  for (const p of d.projects) {
    L.push(`## Project: ${p.name} (${p.environment})`);
    L.push(``);
    if (p.notes) L.push(p.notes, ``);
    L.push(`### Clusters`);
    L.push(``);
    for (const c of p.clusters) L.push(clusterSection(c));
    L.push(`### Network access`);
    L.push(``);
    for (const cn of p.connections) {
      const s = d.sites.find((x) => x.id === cn.siteId);
      const kind = cn.type === 'PRIVATE_ENDPOINT' ? providerInfo(cn.provider).peName : cn.type === 'PEERING' ? providerInfo(cn.provider).peeringName : 'Public (IP access list)';
      L.push(`- ${s?.name ?? '?'} → ${kind} in ${regionLabel(cn.provider, cn.region)}`);
    }
    if (p.regionalizedPrivateEndpoints) L.push(`- Regionalized private endpoint mode: **enabled**`);
    for (const b of p.atlasCidrs) L.push(`- Atlas ${b.provider} CIDR${b.region ? ` (${b.region})` : ''}: ${b.cidr}`);
    for (const e of p.ipAccessList) L.push(`- IP access list: ${e.cidr} — ${e.comment}`);
    if (!p.connections.length && !p.ipAccessList.length) L.push(`- None defined`);
    L.push(``);
    L.push(`### Security`);
    L.push(``);
    L.push(`- Database auth: ${p.security.dbAuth.map((a) => AUTH_METHODS.find((m) => m.id === a)?.label ?? a).join(', ')}`);
    L.push(`- Encryption at rest with customer key: ${p.security.encryptionAtRestCmk ? `Yes (${p.security.cmkProvider})` : 'No (Atlas-managed)'}`);
    L.push(`- Database auditing: ${yn(p.security.auditing)}`);
    L.push(`- TLS 1.2+: ${yn(p.security.requireTls12)} · Private-only policy: ${yn(p.security.privateEndpointOnly)}`);
    if (p.security.notes) L.push(`- ${p.security.notes}`);
    L.push(``);
    if (p.streams.length || p.federation.length) {
      L.push(`### Data services`);
      L.push(``);
      for (const s of p.streams) L.push(`- Stream Processing \`${s.name}\` (${s.tier}, ${providerInfo(s.provider).label} ${regionLabel(s.provider, s.region)}): ${s.sources} → ${s.sinks}`);
      for (const f of p.federation) L.push(`- Data Federation \`${f.name}\` (${providerInfo(f.provider).label} ${regionLabel(f.provider, f.region)}): ${f.sources}`);
      L.push(``);
    }
  }

  const bom = billOfMaterials(d);
  if (bom.length) {
    L.push(`## Bill of materials (nodes)`);
    L.push(``);
    L.push(`| Project | Cluster | Role | Tier | Count | Where |`);
    L.push(`|---|---|---|---|---|---|`);
    for (const r of bom) L.push(`| ${r.project} | ${r.cluster} | ${r.role} | ${r.tier} | ${r.count} | ${r.where} |`);
    L.push(``);
  }

  const open = findings.filter((f) => f.severity === 'error' || f.severity === 'warning');
  if (open.length) {
    L.push(`## Open design items`);
    L.push(``);
    for (const f of open) L.push(`- **${f.severity.toUpperCase()}** · ${f.title} — ${f.detail}`);
    L.push(``);
  }
  L.push(`---`);
  L.push(`_Tier specs and regional availability are indicative; confirm in Atlas before deployment._`);
  return L.join('\n');
}
