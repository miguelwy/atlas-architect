import type { Design } from './types';
import {
  emptyDesign,
  newCidr,
  newCluster,
  newConnection,
  newFederation,
  newProject,
  newRegion,
  newSite,
  newSiteLink,
  newStream,
  newZone,
  uid,
} from './defaults';

export interface Template {
  id: string;
  name: string;
  description: string;
  build: () => Design;
}

function base(title: string): Design {
  const d = emptyDesign();
  d.meta.title = title;
  return d;
}

export const TEMPLATES: Template[] = [
  {
    id: 'blank',
    name: 'Blank canvas',
    description: 'Empty design. Start from scratch.',
    build: () => base('Target Atlas Architecture'),
  },
  {
    id: 'single-region',
    name: 'Single region · PrivateLink',
    description: 'AWS us-east-1, 3-node M30 replica set across 3 AZs, app VPC over PrivateLink, on-prem via Direct Connect.',
    build: () => {
      const d = base('Single-Region Production');
      const app = newSite('App VPC (EKS)', { provider: 'AWS', region: 'US_EAST_1', cidr: '10.10.0.0/16', workloads: 'EKS microservices' });
      const dc = newSite('Corporate DC', { kind: 'ON_PREM', provider: undefined, region: undefined, cidr: '172.16.0.0/12', workloads: 'BI tools, DBAs, legacy batch' });
      d.sites.push(app, dc);
      d.siteLinks.push(newSiteLink(dc.id, app.id, 'DIRECT_CONNECT'));
      const p = newProject('Production');
      p.clusters.push(newCluster('prod-core', { workload: 'Core OLTP', regions: [newRegion('AWS', 'US_EAST_1', 3)] }));
      p.connections.push(newConnection({ siteId: app.id, provider: 'AWS', region: 'US_EAST_1' }));
      p.security.privateEndpointOnly = true;
      d.projects.push(p);
      const dev = newProject('Dev / Test', { environment: 'DEV' });
      dev.clusters.push(
        newCluster('dev', {
          tier: 'M10',
          autoScaling: { compute: false, computeScaleDown: false, minTier: 'M10', maxTier: 'M20', storage: true, analyticsCompute: false },
          regions: [newRegion('AWS', 'US_EAST_1', 3)],
        }),
      );
      dev.ipAccessList.push({ id: uid('ip'), cidr: '203.0.113.0/24', comment: 'Office egress' });
      d.projects.push(dev);
      return d;
    },
  },
  {
    id: 'multi-region',
    name: 'Multi-region HA · 2-2-1 + Analytics',
    description: 'AWS us-east-1 / us-east-2 / us-west-2 (2-2-1). Survives a full region outage. Analytics node for BI isolation.',
    build: () => {
      const d = base('Multi-Region High Availability');
      d.meta.requirements.rpoMinutes = 0;
      d.meta.requirements.rtoMinutes = 1;
      const east = newSite('App VPC us-east-1', { provider: 'AWS', region: 'US_EAST_1', cidr: '10.1.0.0/16', workloads: 'Primary app stack' });
      const ohio = newSite('App VPC us-east-2', { provider: 'AWS', region: 'US_EAST_2', cidr: '10.2.0.0/16', workloads: 'Active/standby app stack' });
      const bi = newSite('Analytics VPC', { provider: 'AWS', region: 'US_EAST_1', cidr: '10.50.0.0/16', workloads: 'Tableau, Atlas SQL / BI' });
      d.sites.push(east, ohio, bi);
      d.siteLinks.push(newSiteLink(east.id, ohio.id, 'TRANSIT_GATEWAY'));
      const p = newProject('Production');
      p.clusters.push(
        newCluster('prod-orders', {
          tier: 'M50',
          workload: 'Orders & payments OLTP',
          analyticsTier: 'M40',
          autoScaling: { compute: true, computeScaleDown: true, minTier: 'M50', maxTier: 'M80', storage: true, analyticsCompute: true },
          regions: [newRegion('AWS', 'US_EAST_1', 2, 0, 1), newRegion('AWS', 'US_EAST_2', 2), newRegion('AWS', 'US_WEST_2', 1)],
          backup: {
            enabled: true,
            continuous: true,
            pitWindowDays: 7,
            copyRegions: ['AWS:US_WEST_2'],
            hourlyRetentionDays: 2,
            dailyRetentionDays: 7,
            weeklyRetentionWeeks: 4,
            monthlyRetentionMonths: 12,
            yearlyRetentionYears: 1,
          },
        }),
      );
      p.connections.push(
        newConnection({ siteId: east.id, provider: 'AWS', region: 'US_EAST_1' }),
        newConnection({ siteId: ohio.id, provider: 'AWS', region: 'US_EAST_2' }),
        newConnection({ siteId: bi.id, provider: 'AWS', region: 'US_EAST_1' }),
      );
      p.security.encryptionAtRestCmk = true;
      p.security.cmkProvider = 'AWS';
      p.security.auditing = true;
      p.security.privateEndpointOnly = true;
      p.federation.push(newFederation());
      d.projects.push(p);
      return d;
    },
  },
  {
    id: 'multi-cloud',
    name: 'Multi-cloud · AWS + Azure + GCP',
    description: '2-2-1 across three providers. Survives a full cloud provider outage. Peering + Private Link per cloud.',
    build: () => {
      const d = base('Multi-Cloud Resilient Architecture');
      const aws = newSite('AWS App VPC', { provider: 'AWS', region: 'US_EAST_1', cidr: '10.1.0.0/16', workloads: 'Primary services' });
      const az = newSite('Azure App VNet', { provider: 'AZURE', region: 'US_EAST_2', cidr: '10.2.0.0/16', workloads: 'Secondary services, Power BI' });
      const gcp = newSite('GCP Analytics VPC', { provider: 'GCP', region: 'US_EAST_4', cidr: '10.3.0.0/16', workloads: 'Vertex AI, BigQuery pipelines' });
      d.sites.push(aws, az, gcp);
      const p = newProject('Production');
      p.clusters.push(
        newCluster('prod-mc', {
          tier: 'M40',
          workload: 'Customer 360',
          autoScaling: { compute: true, computeScaleDown: true, minTier: 'M40', maxTier: 'M80', storage: true, analyticsCompute: false },
          regions: [newRegion('AWS', 'US_EAST_1', 2), newRegion('AZURE', 'US_EAST_2', 2), newRegion('GCP', 'US_EAST_4', 1, 0, 1)],
        }),
      );
      p.connections.push(
        newConnection({ siteId: aws.id, provider: 'AWS', region: 'US_EAST_1' }),
        newConnection({ siteId: az.id, provider: 'AZURE', region: 'US_EAST_2' }),
        newConnection({ siteId: gcp.id, type: 'PEERING', provider: 'GCP', region: 'US_EAST_4' }),
      );
      p.atlasCidrs.push(newCidr('GCP', '', '192.168.0.0/18'));
      d.projects.push(p);
      return d;
    },
  },
  {
    id: 'global',
    name: 'Global cluster · data residency',
    description: 'Geo-sharded cluster with Americas / EMEA / APAC zones. Writes local per zone, global reads via read-only nodes.',
    build: () => {
      const d = base('Global Cluster with Data Residency');
      d.meta.requirements.dataResidency = 'EU customer data must stay in EU (GDPR)';
      const us = newSite('US App VPC', { provider: 'AWS', region: 'US_EAST_1', cidr: '10.1.0.0/16' });
      const eu = newSite('EU App VPC', { provider: 'AWS', region: 'EU_CENTRAL_1', cidr: '10.2.0.0/16' });
      const ap = newSite('APAC App VPC', { provider: 'AWS', region: 'AP_SOUTHEAST_1', cidr: '10.3.0.0/16' });
      d.sites.push(us, eu, ap);
      d.siteLinks.push(newSiteLink(us.id, eu.id, 'TRANSIT_GATEWAY'), newSiteLink(eu.id, ap.id, 'TRANSIT_GATEWAY'));
      const p = newProject('Global Production');
      p.regionalizedPrivateEndpoints = true;
      p.clusters.push(
        newCluster('global-users', {
          type: 'GEOSHARDED',
          tier: 'M50',
          workload: 'User profiles & sessions — location-based shard key',
          autoScaling: { compute: true, computeScaleDown: true, minTier: 'M50', maxTier: 'M80', storage: true, analyticsCompute: false },
          zones: [
            newZone('Americas', [newRegion('AWS', 'US_EAST_1', 2), newRegion('AWS', 'US_EAST_2', 2), newRegion('AWS', 'US_WEST_2', 1)], 1, 'US, CA, MX, BR'),
            newZone('EMEA', [newRegion('AWS', 'EU_CENTRAL_1', 2), newRegion('AWS', 'EU_WEST_1', 2), newRegion('AWS', 'EU_WEST_3', 1)], 1, 'EU, UK, CH'),
            newZone('APAC', [newRegion('AWS', 'AP_SOUTHEAST_1', 2), newRegion('AWS', 'AP_NORTHEAST_1', 2), newRegion('AWS', 'AP_SOUTHEAST_2', 1)], 1, 'SG, JP, AU, IN'),
          ],
        }),
      );
      p.connections.push(
        newConnection({ siteId: us.id, provider: 'AWS', region: 'US_EAST_1' }),
        newConnection({ siteId: eu.id, provider: 'AWS', region: 'EU_CENTRAL_1' }),
        newConnection({ siteId: ap.id, provider: 'AWS', region: 'AP_SOUTHEAST_1' }),
      );
      d.projects.push(p);
      return d;
    },
  },
  {
    id: 'ai-search',
    name: 'Sharded + Vector Search + Streams',
    description: 'Sharded cluster on Azure with dedicated Search nodes for Atlas Vector Search (RAG) and Atlas Stream Processing from Kafka.',
    build: () => {
      const d = base('AI Platform: Vector Search & Streaming');
      const app = newSite('AKS App VNet', { provider: 'AZURE', region: 'EUROPE_WEST', cidr: '10.20.0.0/16', workloads: 'RAG API, LLM gateway' });
      const kafka = newSite('Confluent Cloud', { kind: 'SAAS', provider: undefined, region: undefined, cidr: '', workloads: 'Kafka topics (events, CDC)' });
      d.sites.push(app, kafka);
      const p = newProject('AI Platform');
      p.clusters.push(
        newCluster('ai-knowledge', {
          type: 'SHARDED',
          numShards: 3,
          tier: 'M60',
          storageGb: 1000,
          workload: 'Documents + embeddings',
          autoScaling: { compute: true, computeScaleDown: true, minTier: 'M60', maxTier: 'M200', storage: true, analyticsCompute: false },
          search: { mode: 'DEDICATED', tier: 'S40_HIGHCPU_NVME', vectorSearch: true },
          regions: [
            { ...newRegion('AZURE', 'EUROPE_WEST', 2), searchNodes: 2 },
            { ...newRegion('AZURE', 'EUROPE_NORTH', 2), searchNodes: 2 },
            newRegion('AZURE', 'FRANCE_CENTRAL', 1),
          ],
        }),
      );
      p.connections.push(newConnection({ siteId: app.id, provider: 'AZURE', region: 'EUROPE_WEST' }));
      p.streams.push(newStream({ provider: 'AZURE', region: 'EUROPE_WEST', name: 'ingest-embeddings', sources: 'Confluent Kafka', sinks: 'ai-knowledge cluster' }));
      p.regionalizedPrivateEndpoints = false;
      d.projects.push(p);
      return d;
    },
  },
];
