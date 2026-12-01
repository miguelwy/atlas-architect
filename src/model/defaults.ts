import type {
  AtlasConnection,
  AtlasProject,
  Cluster,
  CustomerSite,
  Design,
  GlobalZone,
  Provider,
  RegionConfig,
  SiteLink,
  StreamInstance,
  FederatedDatabase,
  AtlasCidrBlock,
} from './types';

let counter = 0;
export const uid = (prefix = 'id') =>
  `${prefix}_${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function newRegion(provider: Provider, region: string, electable = 3, readOnly = 0, analytics = 0): RegionConfig {
  return { id: uid('rg'), provider, region, electable, readOnly, analytics, searchNodes: 0 };
}

export function newZone(name: string, regions: RegionConfig[], shards = 1, locations = ''): GlobalZone {
  return { id: uid('zn'), name, regions, shards, locations };
}

export function newCluster(name = 'Cluster0', partial: Partial<Cluster> = {}): Cluster {
  return {
    id: uid('cl'),
    name,
    clusterClass: 'DEDICATED',
    type: 'REPLICASET',
    mongoVersion: '8.0',
    tier: 'M30',
    analyticsTier: '',
    numShards: 2,
    storageGb: 40,
    volumeType: 'STANDARD',
    provisionedIops: 3000,
    regions: [newRegion('AWS', 'US_EAST_1', 3)],
    zones: [],
    autoScaling: {
      compute: true,
      computeScaleDown: true,
      minTier: 'M30',
      maxTier: 'M60',
      storage: true,
      analyticsCompute: false,
    },
    backup: {
      enabled: true,
      continuous: false,
      pitWindowDays: 7,
      copyRegions: [],
      hourlyRetentionDays: 2,
      dailyRetentionDays: 7,
      weeklyRetentionWeeks: 4,
      monthlyRetentionMonths: 12,
      yearlyRetentionYears: 0,
    },
    search: { mode: 'COUPLED', tier: 'S30_HIGHCPU_NVME', vectorSearch: false },
    features: {
      onlineArchive: false,
      dataFederation: false,
      triggers: false,
      queryableEncryption: false,
      csfle: false,
      timeSeries: false,
      changeStreamsHeavy: false,
      terminationProtection: true,
      globalWritesManagedShardKeys: true,
    },
    workload: '',
    readPreference: 'primary',
    writeConcern: 'majority',
    notes: '',
    ...partial,
  };
}

export function newProject(name = 'Production', partial: Partial<AtlasProject> = {}): AtlasProject {
  return {
    id: uid('pj'),
    name,
    environment: 'PROD',
    clusters: [],
    connections: [],
    ipAccessList: [],
    atlasCidrs: [],
    regionalizedPrivateEndpoints: false,
    security: {
      dbAuth: ['SCRAM'],
      encryptionAtRestCmk: false,
      cmkProvider: '',
      auditing: false,
      requireTls12: true,
      privateEndpointOnly: false,
      customRoles: false,
      notes: '',
    },
    streams: [],
    federation: [],
    notes: '',
    ...partial,
  };
}

export function newSite(name: string, partial: Partial<CustomerSite> = {}): CustomerSite {
  return {
    id: uid('st'),
    name,
    kind: 'CLOUD_NETWORK',
    provider: 'AWS',
    region: 'US_EAST_1',
    cidr: '10.0.0.0/16',
    accountRef: '',
    workloads: '',
    notes: '',
    ...partial,
  };
}

export function newConnection(partial: Partial<AtlasConnection> & Pick<AtlasConnection, 'siteId'>): AtlasConnection {
  return {
    id: uid('cn'),
    type: 'PRIVATE_ENDPOINT',
    provider: 'AWS',
    region: 'US_EAST_1',
    notes: '',
    ...partial,
  };
}

export function newSiteLink(from: string, to: string, type: SiteLink['type'] = 'VPN'): SiteLink {
  return { id: uid('sl'), from, to, type, notes: '' };
}

export function newStream(partial: Partial<StreamInstance> = {}): StreamInstance {
  return {
    id: uid('sp'),
    name: 'stream-processing',
    provider: 'AWS',
    region: 'US_EAST_1',
    tier: 'SP10',
    sources: 'Kafka (MSK / Confluent), Atlas change streams',
    sinks: 'Atlas cluster, Kafka',
    ...partial,
  };
}

export function newFederation(partial: Partial<FederatedDatabase> = {}): FederatedDatabase {
  return {
    id: uid('fd'),
    name: 'federated-db',
    provider: 'AWS',
    region: 'US_EAST_1',
    sources: 'Atlas cluster + Online Archive + S3 bucket',
    ...partial,
  };
}

export function newCidr(provider: Provider, region: string, cidr: string): AtlasCidrBlock {
  return { id: uid('cidr'), provider, region, cidr };
}

export function emptyDesign(): Design {
  return {
    version: 1,
    meta: {
      title: 'Target Atlas Architecture',
      customer: 'Customer',
      author: '',
      status: 'TARGET_STATE',
      requirements: {
        rpoMinutes: null,
        rtoMinutes: null,
        availabilityTarget: '99.995%',
        dataResidency: '',
        compliance: '',
        peakOpsPerSec: '',
        dataSizeGb: '',
        growth: '',
      },
      notes: '',
    },
    org: {
      name: 'Customer Org',
      federatedAuthSso: true,
      idp: 'Okta / Entra ID',
      supportPlan: 'ENTERPRISE',
      billing: 'INVOICE',
      apiAccessListRequired: true,
      monitoringIntegrations: '',
    },
    sites: [],
    siteLinks: [],
    projects: [],
  };
}

// ---------------------------------------------------------------------------
// Topology helpers
// ---------------------------------------------------------------------------

/** Replica-set-like groups: one for RS/SHARDED (shape repeated per shard), one per zone for GEOSHARDED. */
export interface ReplicaGroup {
  key: string;
  label: string;
  regions: RegionConfig[];
  shards: number;
}

export function replicaGroups(c: Cluster): ReplicaGroup[] {
  if (c.type === 'GEOSHARDED') {
    return c.zones.map((z) => ({ key: z.id, label: z.name, regions: z.regions, shards: Math.max(1, z.shards) }));
  }
  return [
    {
      key: 'main',
      label: c.type === 'SHARDED' ? 'Each shard' : 'Replica set',
      regions: c.regions,
      shards: c.type === 'SHARDED' ? Math.max(1, c.numShards) : 1,
    },
  ];
}

export function allRegions(c: Cluster): RegionConfig[] {
  return replicaGroups(c).flatMap((g) => g.regions);
}

/** Atlas priority: electable regions ordered 7,6,5...; read-only/analytics-only regions = 0. */
export function priorities(regions: RegionConfig[]): Map<string, number> {
  const m = new Map<string, number>();
  let p = 7;
  for (const rg of regions) {
    if (rg.electable > 0) {
      m.set(rg.id, Math.max(1, p));
      p--;
    } else m.set(rg.id, 0);
  }
  return m;
}

export function providersOf(c: Cluster): Provider[] {
  return [...new Set(allRegions(c).map((r) => r.provider))];
}

export function regionKey(p: Provider, region: string) {
  return `${p}:${region}`;
}

export interface Resilience {
  electable: number;
  majority: number;
  regionCount: number;
  survivesNode: boolean;
  survivesRegion: boolean;
  survivesProvider: boolean;
  worstRegion?: string;
  /** writes stay in preferred region on single-node failure */
  preferredRegionLocalMajority: boolean;
}

export function resilience(regions: RegionConfig[]): Resilience {
  const electable = regions.reduce((s, r) => s + r.electable, 0);
  const majority = Math.floor(electable / 2) + 1;
  const elRegions = regions.filter((r) => r.electable > 0);
  let survivesRegion = elRegions.length > 1;
  let worstRegion: string | undefined;
  for (const r of elRegions) {
    if (electable - r.electable < majority) {
      survivesRegion = false;
      worstRegion = r.region;
    }
  }
  const byProvider = new Map<Provider, number>();
  for (const r of elRegions) byProvider.set(r.provider, (byProvider.get(r.provider) ?? 0) + r.electable);
  let survivesProvider = byProvider.size > 1;
  for (const [, n] of byProvider) if (electable - n < majority) survivesProvider = false;
  const preferred = elRegions[0];
  return {
    electable,
    majority,
    regionCount: new Set(regions.map((r) => regionKey(r.provider, r.region))).size,
    survivesNode: electable >= 3,
    survivesRegion,
    survivesProvider,
    worstRegion,
    preferredRegionLocalMajority: !!preferred && preferred.electable >= majority,
  };
}

export function nodeTotals(c: Cluster) {
  let electable = 0,
    readOnly = 0,
    analytics = 0,
    search = 0;
  for (const g of replicaGroups(c)) {
    for (const r of g.regions) {
      electable += r.electable * g.shards;
      readOnly += r.readOnly * g.shards;
      analytics += r.analytics * g.shards;
    }
  }
  if (c.search.mode === 'DEDICATED') search = allRegions(c).reduce((s, r) => s + r.searchNodes, 0);
  const shards = replicaGroups(c).reduce((s, g) => s + g.shards, 0);
  // Sharded: config servers (3, embedded or dedicated) + mongos run on the shard nodes in Atlas.
  return { electable, readOnly, analytics, search, shards, data: electable + readOnly + analytics };
}

export function clusterKind(c: Cluster): string {
  if (c.clusterClass === 'FREE') return 'Free (M0)';
  if (c.clusterClass === 'FLEX') return 'Flex';
  const multiCloud = providersOf(c).length > 1;
  const multiRegion = new Set(allRegions(c).map((r) => regionKey(r.provider, r.region))).size > 1;
  const base = c.type === 'REPLICASET' ? 'Replica Set' : c.type === 'SHARDED' ? `Sharded (${c.numShards} shards)` : `Global Cluster (${c.zones.length} zones)`;
  return [base, multiCloud ? 'Multi-Cloud' : multiRegion ? 'Multi-Region' : 'Single-Region'].join(' · ');
}
