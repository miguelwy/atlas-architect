// Core design model for Atlas Architect.
// Everything the UI edits, the diagram draws, the validator checks and the exporters emit lives here.

export type Provider = 'AWS' | 'AZURE' | 'GCP';

export type ClusterType = 'REPLICASET' | 'SHARDED' | 'GEOSHARDED';
export type ClusterClass = 'DEDICATED' | 'FLEX' | 'FREE';
export type Environment = 'PROD' | 'STAGING' | 'QA' | 'DEV' | 'DR' | 'OTHER';

/** One region inside a replica set / shard / global-cluster zone. */
export interface RegionConfig {
  id: string;
  provider: Provider;
  region: string; // Atlas region name, e.g. US_EAST_1
  electable: number;
  readOnly: number;
  analytics: number;
  /** Dedicated Atlas Search / Vector Search nodes in this region (if search mode = DEDICATED). */
  searchNodes: number;
}

export interface GlobalZone {
  id: string;
  name: string; // e.g. "Americas"
  /** Free-text list of countries / locations mapped to this zone. */
  locations: string;
  shards: number;
  regions: RegionConfig[]; // first region with electable nodes = preferred (highest priority)
}

export interface AutoScaling {
  compute: boolean;
  computeScaleDown: boolean;
  minTier: string;
  maxTier: string;
  storage: boolean;
  analyticsCompute: boolean;
}

export interface BackupConfig {
  enabled: boolean;
  continuous: boolean; // Point-in-time restore
  pitWindowDays: number;
  /** Regions (Atlas names, prefixed by provider "AWS:US_EAST_2") snapshots are copied to. */
  copyRegions: string[];
  hourlyRetentionDays: number;
  dailyRetentionDays: number;
  weeklyRetentionWeeks: number;
  monthlyRetentionMonths: number;
  yearlyRetentionYears: number;
}

export type SearchMode = 'NONE' | 'COUPLED' | 'DEDICATED';

export interface Cluster {
  id: string;
  name: string;
  clusterClass: ClusterClass;
  type: ClusterType;
  mongoVersion: string;
  tier: string; // M30, R40, M40_NVME ...
  analyticsTier: string; // '' = same as tier
  numShards: number; // SHARDED only
  storageGb: number;
  volumeType: 'STANDARD' | 'PROVISIONED';
  provisionedIops: number;
  regions: RegionConfig[]; // REPLICASET / SHARDED; first = highest priority
  zones: GlobalZone[]; // GEOSHARDED only
  autoScaling: AutoScaling;
  backup: BackupConfig;
  search: { mode: SearchMode; tier: string; vectorSearch: boolean };
  features: {
    onlineArchive: boolean;
    dataFederation: boolean;
    triggers: boolean;
    queryableEncryption: boolean;
    csfle: boolean;
    timeSeries: boolean;
    changeStreamsHeavy: boolean;
    terminationProtection: boolean;
    globalWritesManagedShardKeys: boolean;
  };
  workload: string; // what this cluster serves
  readPreference: string;
  writeConcern: string;
  notes: string;
}

export type SiteKind = 'CLOUD_NETWORK' | 'ON_PREM' | 'SAAS' | 'USERS';

/** Customer-owned environment: VPC / VNet / GCP VPC, data center, SaaS, or end users. */
export interface CustomerSite {
  id: string;
  name: string;
  kind: SiteKind;
  provider?: Provider;
  region?: string;
  cidr: string;
  accountRef: string; // AWS account / Azure subscription / GCP project / DC name
  workloads: string; // apps, services, tools living here
  notes: string;
}

export type SiteLinkType =
  | 'VPN'
  | 'DIRECT_CONNECT'
  | 'EXPRESSROUTE'
  | 'CLOUD_INTERCONNECT'
  | 'TRANSIT_GATEWAY'
  | 'VPC_PEERING'
  | 'INTERNET';

export interface SiteLink {
  id: string;
  from: string; // site id
  to: string; // site id
  type: SiteLinkType;
  notes: string;
}

export type AtlasConnectionType = 'PRIVATE_ENDPOINT' | 'PEERING' | 'PUBLIC';

/** Connection between a customer site and an Atlas project. */
export interface AtlasConnection {
  id: string;
  type: AtlasConnectionType;
  siteId: string;
  provider: Provider;
  region: string; // Atlas-side region (PE endpoint service / peering container)
  notes: string;
}

export interface IpAccessEntry {
  id: string;
  cidr: string;
  comment: string;
}

export interface AtlasCidrBlock {
  id: string;
  provider: Provider;
  region: string; // '' for GCP (global VPC per project)
  cidr: string;
}

export type AuthMethod = 'SCRAM' | 'X509' | 'LDAP' | 'OIDC_WORKFORCE' | 'OIDC_WORKLOAD' | 'AWS_IAM';

export interface ProjectSecurity {
  dbAuth: AuthMethod[];
  encryptionAtRestCmk: boolean;
  cmkProvider: Provider | '';
  auditing: boolean;
  requireTls12: boolean;
  privateEndpointOnly: boolean; // policy: no public IP access
  customRoles: boolean;
  notes: string;
}

export interface StreamInstance {
  id: string;
  name: string;
  provider: Provider;
  region: string;
  tier: string; // SP10 / SP30 / SP50
  sources: string; // Kafka, change streams, ...
  sinks: string;
}

export interface FederatedDatabase {
  id: string;
  name: string;
  provider: Provider;
  region: string;
  sources: string; // S3 buckets, Atlas clusters, online archive, HTTP
}

export interface AtlasProject {
  id: string;
  name: string;
  environment: Environment;
  clusters: Cluster[];
  connections: AtlasConnection[];
  ipAccessList: IpAccessEntry[];
  atlasCidrs: AtlasCidrBlock[];
  regionalizedPrivateEndpoints: boolean;
  security: ProjectSecurity;
  streams: StreamInstance[];
  federation: FederatedDatabase[];
  notes: string;
}

export interface OrgSettings {
  name: string;
  federatedAuthSso: boolean;
  idp: string;
  supportPlan: 'BASIC' | 'DEVELOPER' | 'PREMIUM' | 'ENTERPRISE' | '';
  billing: 'CREDIT_CARD' | 'INVOICE' | 'MARKETPLACE_AWS' | 'MARKETPLACE_AZURE' | 'MARKETPLACE_GCP' | '';
  apiAccessListRequired: boolean;
  monitoringIntegrations: string; // Datadog, Prometheus, ...
}

export interface DesignMeta {
  title: string;
  customer: string;
  author: string;
  status: 'CURRENT_STATE' | 'TARGET_STATE' | 'INTERIM';
  requirements: {
    rpoMinutes: number | null;
    rtoMinutes: number | null;
    availabilityTarget: string; // e.g. 99.995%
    dataResidency: string;
    compliance: string; // HIPAA, PCI, GDPR ...
    peakOpsPerSec: string;
    dataSizeGb: string;
    growth: string;
  };
  notes: string;
}

export interface Design {
  version: 1;
  meta: DesignMeta;
  org: OrgSettings;
  sites: CustomerSite[];
  siteLinks: SiteLink[];
  projects: AtlasProject[];
}

/** What the inspector panel is focused on. */
export type Selection =
  | { kind: 'design' }
  | { kind: 'org' }
  | { kind: 'site'; id: string }
  | { kind: 'siteLink'; id: string }
  | { kind: 'project'; id: string }
  | { kind: 'cluster'; projectId: string; id: string }
  | { kind: 'networking'; projectId: string }
  | { kind: 'security'; projectId: string }
  | { kind: 'services'; projectId: string };

export type Severity = 'error' | 'warning' | 'info' | 'ok';

export interface Finding {
  id: string;
  severity: Severity;
  category: string;
  title: string;
  detail: string;
  target?: Selection;
}
