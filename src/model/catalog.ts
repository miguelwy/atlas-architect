// Static catalog: providers, regions, tiers, options.
// Region names use Atlas API naming (what Terraform / Admin API expect).
// Availability changes over time — always confirm in the Atlas UI / docs for a given customer.

import type { Provider } from './types';

export type Geo = 'North America' | 'South America' | 'Europe' | 'Asia Pacific' | 'Middle East' | 'Africa';

export interface RegionInfo {
  provider: Provider;
  atlas: string; // Atlas name
  native: string; // cloud-native code
  label: string; // city / area
  geo: Geo;
}

const r = (provider: Provider, atlas: string, native: string, label: string, geo: Geo): RegionInfo => ({
  provider,
  atlas,
  native,
  label,
  geo,
});

export const REGIONS: RegionInfo[] = [
  // ---------------- AWS ----------------
  r('AWS', 'US_EAST_1', 'us-east-1', 'N. Virginia', 'North America'),
  r('AWS', 'US_EAST_2', 'us-east-2', 'Ohio', 'North America'),
  r('AWS', 'US_WEST_1', 'us-west-1', 'N. California', 'North America'),
  r('AWS', 'US_WEST_2', 'us-west-2', 'Oregon', 'North America'),
  r('AWS', 'CA_CENTRAL_1', 'ca-central-1', 'Montreal', 'North America'),
  r('AWS', 'CA_WEST_1', 'ca-west-1', 'Calgary', 'North America'),
  r('AWS', 'MX_CENTRAL_1', 'mx-central-1', 'Mexico (Querétaro)', 'North America'),
  r('AWS', 'SA_EAST_1', 'sa-east-1', 'São Paulo', 'South America'),
  r('AWS', 'EU_WEST_1', 'eu-west-1', 'Ireland', 'Europe'),
  r('AWS', 'EU_WEST_2', 'eu-west-2', 'London', 'Europe'),
  r('AWS', 'EU_WEST_3', 'eu-west-3', 'Paris', 'Europe'),
  r('AWS', 'EU_CENTRAL_1', 'eu-central-1', 'Frankfurt', 'Europe'),
  r('AWS', 'EU_CENTRAL_2', 'eu-central-2', 'Zurich', 'Europe'),
  r('AWS', 'EU_NORTH_1', 'eu-north-1', 'Stockholm', 'Europe'),
  r('AWS', 'EU_SOUTH_1', 'eu-south-1', 'Milan', 'Europe'),
  r('AWS', 'EU_SOUTH_2', 'eu-south-2', 'Spain', 'Europe'),
  r('AWS', 'AP_EAST_1', 'ap-east-1', 'Hong Kong', 'Asia Pacific'),
  r('AWS', 'AP_SOUTH_1', 'ap-south-1', 'Mumbai', 'Asia Pacific'),
  r('AWS', 'AP_SOUTH_2', 'ap-south-2', 'Hyderabad', 'Asia Pacific'),
  r('AWS', 'AP_SOUTHEAST_1', 'ap-southeast-1', 'Singapore', 'Asia Pacific'),
  r('AWS', 'AP_SOUTHEAST_2', 'ap-southeast-2', 'Sydney', 'Asia Pacific'),
  r('AWS', 'AP_SOUTHEAST_3', 'ap-southeast-3', 'Jakarta', 'Asia Pacific'),
  r('AWS', 'AP_SOUTHEAST_4', 'ap-southeast-4', 'Melbourne', 'Asia Pacific'),
  r('AWS', 'AP_NORTHEAST_1', 'ap-northeast-1', 'Tokyo', 'Asia Pacific'),
  r('AWS', 'AP_NORTHEAST_2', 'ap-northeast-2', 'Seoul', 'Asia Pacific'),
  r('AWS', 'AP_NORTHEAST_3', 'ap-northeast-3', 'Osaka', 'Asia Pacific'),
  r('AWS', 'ME_SOUTH_1', 'me-south-1', 'Bahrain', 'Middle East'),
  r('AWS', 'ME_CENTRAL_1', 'me-central-1', 'UAE', 'Middle East'),
  r('AWS', 'IL_CENTRAL_1', 'il-central-1', 'Tel Aviv', 'Middle East'),
  r('AWS', 'AF_SOUTH_1', 'af-south-1', 'Cape Town', 'Africa'),
  // ---------------- Azure ----------------
  r('AZURE', 'US_EAST', 'eastus', 'Virginia', 'North America'),
  r('AZURE', 'US_EAST_2', 'eastus2', 'Virginia (East US 2)', 'North America'),
  r('AZURE', 'US_CENTRAL', 'centralus', 'Iowa', 'North America'),
  r('AZURE', 'US_NORTH_CENTRAL', 'northcentralus', 'Illinois', 'North America'),
  r('AZURE', 'US_SOUTH_CENTRAL', 'southcentralus', 'Texas', 'North America'),
  r('AZURE', 'US_WEST', 'westus', 'California', 'North America'),
  r('AZURE', 'US_WEST_2', 'westus2', 'Washington', 'North America'),
  r('AZURE', 'US_WEST_3', 'westus3', 'Arizona', 'North America'),
  r('AZURE', 'US_WEST_CENTRAL', 'westcentralus', 'Wyoming', 'North America'),
  r('AZURE', 'CANADA_CENTRAL', 'canadacentral', 'Toronto', 'North America'),
  r('AZURE', 'CANADA_EAST', 'canadaeast', 'Quebec City', 'North America'),
  r('AZURE', 'MEXICO_CENTRAL', 'mexicocentral', 'Querétaro', 'North America'),
  r('AZURE', 'BRAZIL_SOUTH', 'brazilsouth', 'São Paulo', 'South America'),
  r('AZURE', 'BRAZIL_SOUTHEAST', 'brazilsoutheast', 'Rio de Janeiro', 'South America'),
  r('AZURE', 'EUROPE_NORTH', 'northeurope', 'Ireland', 'Europe'),
  r('AZURE', 'EUROPE_WEST', 'westeurope', 'Netherlands', 'Europe'),
  r('AZURE', 'UK_SOUTH', 'uksouth', 'London', 'Europe'),
  r('AZURE', 'UK_WEST', 'ukwest', 'Cardiff', 'Europe'),
  r('AZURE', 'FRANCE_CENTRAL', 'francecentral', 'Paris', 'Europe'),
  r('AZURE', 'GERMANY_WEST_CENTRAL', 'germanywestcentral', 'Frankfurt', 'Europe'),
  r('AZURE', 'SWITZERLAND_NORTH', 'switzerlandnorth', 'Zurich', 'Europe'),
  r('AZURE', 'NORWAY_EAST', 'norwayeast', 'Oslo', 'Europe'),
  r('AZURE', 'SWEDEN_CENTRAL', 'swedencentral', 'Gävle', 'Europe'),
  r('AZURE', 'POLAND_CENTRAL', 'polandcentral', 'Warsaw', 'Europe'),
  r('AZURE', 'ITALY_NORTH', 'italynorth', 'Milan', 'Europe'),
  r('AZURE', 'SPAIN_CENTRAL', 'spaincentral', 'Madrid', 'Europe'),
  r('AZURE', 'ASIA_EAST', 'eastasia', 'Hong Kong', 'Asia Pacific'),
  r('AZURE', 'ASIA_SOUTH_EAST', 'southeastasia', 'Singapore', 'Asia Pacific'),
  r('AZURE', 'AUSTRALIA_EAST', 'australiaeast', 'Sydney', 'Asia Pacific'),
  r('AZURE', 'AUSTRALIA_SOUTH_EAST', 'australiasoutheast', 'Melbourne', 'Asia Pacific'),
  r('AZURE', 'INDIA_CENTRAL', 'centralindia', 'Pune', 'Asia Pacific'),
  r('AZURE', 'INDIA_SOUTH', 'southindia', 'Chennai', 'Asia Pacific'),
  r('AZURE', 'INDIA_WEST', 'westindia', 'Mumbai', 'Asia Pacific'),
  r('AZURE', 'JAPAN_EAST', 'japaneast', 'Tokyo', 'Asia Pacific'),
  r('AZURE', 'JAPAN_WEST', 'japanwest', 'Osaka', 'Asia Pacific'),
  r('AZURE', 'KOREA_CENTRAL', 'koreacentral', 'Seoul', 'Asia Pacific'),
  r('AZURE', 'KOREA_SOUTH', 'koreasouth', 'Busan', 'Asia Pacific'),
  r('AZURE', 'UAE_NORTH', 'uaenorth', 'Dubai', 'Middle East'),
  r('AZURE', 'QATAR_CENTRAL', 'qatarcentral', 'Doha', 'Middle East'),
  r('AZURE', 'ISRAEL_CENTRAL', 'israelcentral', 'Israel', 'Middle East'),
  r('AZURE', 'SOUTH_AFRICA_NORTH', 'southafricanorth', 'Johannesburg', 'Africa'),
  // ---------------- GCP ----------------
  r('GCP', 'CENTRAL_US', 'us-central1', 'Iowa', 'North America'),
  r('GCP', 'EASTERN_US', 'us-east1', 'South Carolina', 'North America'),
  r('GCP', 'US_EAST_4', 'us-east4', 'N. Virginia', 'North America'),
  r('GCP', 'US_EAST_5', 'us-east5', 'Columbus', 'North America'),
  r('GCP', 'WESTERN_US', 'us-west1', 'Oregon', 'North America'),
  r('GCP', 'US_WEST_2', 'us-west2', 'Los Angeles', 'North America'),
  r('GCP', 'US_WEST_3', 'us-west3', 'Salt Lake City', 'North America'),
  r('GCP', 'US_WEST_4', 'us-west4', 'Las Vegas', 'North America'),
  r('GCP', 'US_SOUTH_1', 'us-south1', 'Dallas', 'North America'),
  r('GCP', 'NORTH_AMERICA_NORTHEAST_1', 'northamerica-northeast1', 'Montreal', 'North America'),
  r('GCP', 'NORTH_AMERICA_NORTHEAST_2', 'northamerica-northeast2', 'Toronto', 'North America'),
  r('GCP', 'SOUTH_AMERICA_EAST_1', 'southamerica-east1', 'São Paulo', 'South America'),
  r('GCP', 'SOUTH_AMERICA_WEST_1', 'southamerica-west1', 'Santiago', 'South America'),
  r('GCP', 'WESTERN_EUROPE', 'europe-west1', 'Belgium', 'Europe'),
  r('GCP', 'EUROPE_NORTH_1', 'europe-north1', 'Finland', 'Europe'),
  r('GCP', 'EUROPE_WEST_2', 'europe-west2', 'London', 'Europe'),
  r('GCP', 'EUROPE_WEST_3', 'europe-west3', 'Frankfurt', 'Europe'),
  r('GCP', 'EUROPE_WEST_4', 'europe-west4', 'Netherlands', 'Europe'),
  r('GCP', 'EUROPE_WEST_6', 'europe-west6', 'Zurich', 'Europe'),
  r('GCP', 'EUROPE_WEST_8', 'europe-west8', 'Milan', 'Europe'),
  r('GCP', 'EUROPE_WEST_9', 'europe-west9', 'Paris', 'Europe'),
  r('GCP', 'EUROPE_WEST_10', 'europe-west10', 'Berlin', 'Europe'),
  r('GCP', 'EUROPE_WEST_12', 'europe-west12', 'Turin', 'Europe'),
  r('GCP', 'EUROPE_SOUTHWEST_1', 'europe-southwest1', 'Madrid', 'Europe'),
  r('GCP', 'EUROPE_CENTRAL_2', 'europe-central2', 'Warsaw', 'Europe'),
  r('GCP', 'EASTERN_ASIA_PACIFIC', 'asia-east1', 'Taiwan', 'Asia Pacific'),
  r('GCP', 'ASIA_EAST_2', 'asia-east2', 'Hong Kong', 'Asia Pacific'),
  r('GCP', 'NORTHEASTERN_ASIA_PACIFIC', 'asia-northeast1', 'Tokyo', 'Asia Pacific'),
  r('GCP', 'ASIA_NORTHEAST_2', 'asia-northeast2', 'Osaka', 'Asia Pacific'),
  r('GCP', 'ASIA_NORTHEAST_3', 'asia-northeast3', 'Seoul', 'Asia Pacific'),
  r('GCP', 'SOUTHEASTERN_ASIA_PACIFIC', 'asia-southeast1', 'Singapore', 'Asia Pacific'),
  r('GCP', 'ASIA_SOUTHEAST_2', 'asia-southeast2', 'Jakarta', 'Asia Pacific'),
  r('GCP', 'ASIA_SOUTH_1', 'asia-south1', 'Mumbai', 'Asia Pacific'),
  r('GCP', 'ASIA_SOUTH_2', 'asia-south2', 'Delhi', 'Asia Pacific'),
  r('GCP', 'AUSTRALIA_SOUTHEAST_1', 'australia-southeast1', 'Sydney', 'Asia Pacific'),
  r('GCP', 'AUSTRALIA_SOUTHEAST_2', 'australia-southeast2', 'Melbourne', 'Asia Pacific'),
  r('GCP', 'MIDDLE_EAST_WEST_1', 'me-west1', 'Tel Aviv', 'Middle East'),
  r('GCP', 'MIDDLE_EAST_CENTRAL_1', 'me-central1', 'Doha', 'Middle East'),
  r('GCP', 'MIDDLE_EAST_CENTRAL_2', 'me-central2', 'Dammam', 'Middle East'),
  r('GCP', 'AFRICA_SOUTH_1', 'africa-south1', 'Johannesburg', 'Africa'),
];

export const PROVIDERS: { id: Provider; label: string; color: string; soft: string; peName: string; peeringName: string }[] = [
  { id: 'AWS', label: 'AWS', color: '#E07B00', soft: '#FFF4E5', peName: 'AWS PrivateLink', peeringName: 'VPC Peering' },
  { id: 'AZURE', label: 'Azure', color: '#0A6ED1', soft: '#E8F2FC', peName: 'Azure Private Link', peeringName: 'VNet Peering' },
  { id: 'GCP', label: 'Google Cloud', color: '#2E7D32', soft: '#EAF5EA', peName: 'GCP Private Service Connect', peeringName: 'VPC Peering' },
];

export const providerInfo = (p: Provider) => PROVIDERS.find((x) => x.id === p)!;

export const regionsFor = (p: Provider) => REGIONS.filter((x) => x.provider === p);

export function regionInfo(provider: Provider | undefined, atlas: string | undefined): RegionInfo | undefined {
  if (!provider || !atlas) return undefined;
  return REGIONS.find((x) => x.provider === provider && x.atlas === atlas);
}

export function regionLabel(provider: Provider | undefined, atlas: string | undefined): string {
  const info = regionInfo(provider, atlas);
  if (!info) return atlas || '—';
  return `${info.native} (${info.label})`;
}

// ---------------------------------------------------------------------------
// Cluster tiers. Specs are approximate (AWS reference). Vary slightly per provider.
// ---------------------------------------------------------------------------
export type TierFamily = 'GENERAL' | 'LOW_CPU' | 'NVME' | 'SHARED';

export interface TierInfo {
  id: string;
  family: TierFamily;
  vcpu: number;
  ramGb: number;
  defaultStorageGb: number;
  maxStorageGb: number;
  providers: Provider[];
  burstable?: boolean;
  note?: string;
}

const ALL: Provider[] = ['AWS', 'AZURE', 'GCP'];

export const TIERS: TierInfo[] = [
  { id: 'M10', family: 'GENERAL', vcpu: 2, ramGb: 2, defaultStorageGb: 10, maxStorageGb: 128, providers: ALL, burstable: true },
  { id: 'M20', family: 'GENERAL', vcpu: 2, ramGb: 4, defaultStorageGb: 20, maxStorageGb: 256, providers: ALL, burstable: true },
  { id: 'M30', family: 'GENERAL', vcpu: 2, ramGb: 8, defaultStorageGb: 40, maxStorageGb: 512, providers: ALL },
  { id: 'M40', family: 'GENERAL', vcpu: 4, ramGb: 16, defaultStorageGb: 80, maxStorageGb: 1024, providers: ALL },
  { id: 'M50', family: 'GENERAL', vcpu: 8, ramGb: 32, defaultStorageGb: 160, maxStorageGb: 4096, providers: ALL },
  { id: 'M60', family: 'GENERAL', vcpu: 16, ramGb: 64, defaultStorageGb: 320, maxStorageGb: 4096, providers: ALL },
  { id: 'M80', family: 'GENERAL', vcpu: 32, ramGb: 128, defaultStorageGb: 750, maxStorageGb: 4096, providers: ALL },
  { id: 'M140', family: 'GENERAL', vcpu: 48, ramGb: 192, defaultStorageGb: 1000, maxStorageGb: 4096, providers: ['AWS'] },
  { id: 'M200', family: 'GENERAL', vcpu: 64, ramGb: 256, defaultStorageGb: 1500, maxStorageGb: 4096, providers: ALL },
  { id: 'M300', family: 'GENERAL', vcpu: 96, ramGb: 384, defaultStorageGb: 2000, maxStorageGb: 4096, providers: ['AWS', 'GCP'] },
  { id: 'M400', family: 'GENERAL', vcpu: 64, ramGb: 432, defaultStorageGb: 3000, maxStorageGb: 4096, providers: ALL },
  { id: 'M600', family: 'GENERAL', vcpu: 96, ramGb: 624, defaultStorageGb: 4000, maxStorageGb: 4096, providers: ['AZURE'] },
  { id: 'M700', family: 'GENERAL', vcpu: 96, ramGb: 768, defaultStorageGb: 4000, maxStorageGb: 4096, providers: ['AWS'] },
  { id: 'R40', family: 'LOW_CPU', vcpu: 2, ramGb: 16, defaultStorageGb: 80, maxStorageGb: 1024, providers: ALL },
  { id: 'R50', family: 'LOW_CPU', vcpu: 4, ramGb: 32, defaultStorageGb: 160, maxStorageGb: 4096, providers: ALL },
  { id: 'R60', family: 'LOW_CPU', vcpu: 8, ramGb: 64, defaultStorageGb: 320, maxStorageGb: 4096, providers: ALL },
  { id: 'R80', family: 'LOW_CPU', vcpu: 16, ramGb: 128, defaultStorageGb: 750, maxStorageGb: 4096, providers: ALL },
  { id: 'R200', family: 'LOW_CPU', vcpu: 32, ramGb: 256, defaultStorageGb: 1500, maxStorageGb: 4096, providers: ALL },
  { id: 'R300', family: 'LOW_CPU', vcpu: 48, ramGb: 384, defaultStorageGb: 2000, maxStorageGb: 4096, providers: ALL },
  { id: 'R400', family: 'LOW_CPU', vcpu: 64, ramGb: 512, defaultStorageGb: 3000, maxStorageGb: 4096, providers: ALL },
  { id: 'R700', family: 'LOW_CPU', vcpu: 96, ramGb: 768, defaultStorageGb: 4000, maxStorageGb: 4096, providers: ['AWS', 'GCP'] },
  { id: 'M40_NVME', family: 'NVME', vcpu: 4, ramGb: 16, defaultStorageGb: 380, maxStorageGb: 380, providers: ['AWS', 'AZURE'], note: 'Fixed local NVMe SSD' },
  { id: 'M50_NVME', family: 'NVME', vcpu: 8, ramGb: 32, defaultStorageGb: 760, maxStorageGb: 760, providers: ['AWS', 'AZURE'], note: 'Fixed local NVMe SSD' },
  { id: 'M60_NVME', family: 'NVME', vcpu: 16, ramGb: 64, defaultStorageGb: 1600, maxStorageGb: 1600, providers: ['AWS', 'AZURE'], note: 'Fixed local NVMe SSD' },
  { id: 'M80_NVME', family: 'NVME', vcpu: 32, ramGb: 128, defaultStorageGb: 1600, maxStorageGb: 1600, providers: ['AWS', 'AZURE'], note: 'Fixed local NVMe SSD' },
  { id: 'M200_NVME', family: 'NVME', vcpu: 64, ramGb: 256, defaultStorageGb: 3100, maxStorageGb: 3100, providers: ['AWS', 'AZURE'], note: 'Fixed local NVMe SSD' },
  { id: 'M400_NVME', family: 'NVME', vcpu: 64, ramGb: 512, defaultStorageGb: 4000, maxStorageGb: 4000, providers: ['AWS', 'AZURE'], note: 'Fixed local NVMe SSD' },
];

export const tierInfo = (id: string) => TIERS.find((t) => t.id === id);
export const tierRank = (id: string) => {
  const i = TIERS.findIndex((t) => t.id === id);
  return i < 0 ? -1 : i;
};
/** Ordering for "at least M30" style checks (by RAM). */
export const tierRam = (id: string) => tierInfo(id)?.ramGb ?? 0;

export const SEARCH_TIERS = [
  'S20_HIGHCPU_NVME',
  'S30_HIGHCPU_NVME',
  'S40_HIGHCPU_NVME',
  'S50_HIGHCPU_NVME',
  'S60_HIGHCPU_NVME',
  'S70_HIGHCPU_NVME',
  'S80_HIGHCPU_NVME',
  'S30_LOWCPU_NVME',
  'S40_LOWCPU_NVME',
  'S50_LOWCPU_NVME',
  'S60_LOWCPU_NVME',
  'S70_LOWCPU_NVME',
  'S80_LOWCPU_NVME',
  'S90_LOWCPU_NVME',
  'S100_LOWCPU_NVME',
  'S110_LOWCPU_NVME',
];

export const STREAM_TIERS = ['SP2', 'SP5', 'SP10', 'SP30', 'SP50'];

export const MONGO_VERSIONS = ['8.0', '7.0', '6.0', 'Latest (rapid releases)'];

export const ENVIRONMENTS = ['PROD', 'DR', 'STAGING', 'QA', 'DEV', 'OTHER'] as const;

export const AUTH_METHODS: { id: string; label: string }[] = [
  { id: 'SCRAM', label: 'SCRAM (username/password)' },
  { id: 'X509', label: 'X.509 certificates' },
  { id: 'OIDC_WORKFORCE', label: 'Workforce Identity Federation (OIDC – humans)' },
  { id: 'OIDC_WORKLOAD', label: 'Workload Identity Federation (OAuth2 – apps)' },
  { id: 'AWS_IAM', label: 'AWS IAM roles' },
  { id: 'LDAP', label: 'LDAP (proxy/AD)' },
];

export const SITE_LINK_TYPES: { id: string; label: string }[] = [
  { id: 'VPN', label: 'Site-to-site VPN' },
  { id: 'DIRECT_CONNECT', label: 'AWS Direct Connect' },
  { id: 'EXPRESSROUTE', label: 'Azure ExpressRoute' },
  { id: 'CLOUD_INTERCONNECT', label: 'GCP Cloud Interconnect' },
  { id: 'TRANSIT_GATEWAY', label: 'Transit Gateway / Hub' },
  { id: 'VPC_PEERING', label: 'VPC/VNet peering' },
  { id: 'INTERNET', label: 'Public internet' },
];

export const READ_PREFERENCES = ['primary', 'primaryPreferred', 'secondary', 'secondaryPreferred', 'nearest', 'analytics tag (nodeType:ANALYTICS)'];
export const WRITE_CONCERNS = ['majority', '1', 'majority + j:true', 'custom tag set'];

/** Shorthand used across the UI. */
export const nodeKindColors = {
  electable: '#00684A',
  primary: '#00ED64',
  readOnly: '#3D4F58',
  analytics: '#7B61FF',
  search: '#016BF8',
  stream: '#B45AF2',
};
