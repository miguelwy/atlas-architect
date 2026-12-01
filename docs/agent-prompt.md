# Atlas Architect — customer notes → design JSON

You are helping a MongoDB Solutions Architect. Turn the customer information given below (meeting notes, discovery answers, emails, current-state descriptions) into **one JSON document** that the Atlas Architect tool can open.

## Output rules

1. Output **only** the JSON object: no prose, no comments, no Markdown fences.
2. Use only facts from the customer information. When a value is unknown, leave it out (the tool fills sensible defaults) or use the recommended default below. Never invent account IDs, CIDRs or names.
3. Put every assumption you made and every open question into `meta.notes` as a bulleted list, starting with `Assumptions:` and `Open questions:`.
4. `id` fields are optional. Reference customer sites from connections and links by their exact `name`.
5. Regions may be written as cloud-native codes (`us-east-1`, `eastus2`, `europe-west1`) or Atlas names (`US_EAST_1`, `US_EAST_2`, `WESTERN_EUROPE`). Always give `provider` next to `region`.
6. Model the **target state** unless the notes say to capture the current state (`meta.status`).

## Shape

```ts
{
  version: 1,
  meta: {
    title: string,                // e.g. "Payments platform – target Atlas architecture"
    customer: string,
    author?: string,              // SA name
    status?: "TARGET_STATE" | "CURRENT_STATE" | "INTERIM",
    requirements?: {
      rpoMinutes?: number,        // 0 = no data loss
      rtoMinutes?: number,
      availabilityTarget?: "99.9%" | "99.95%" | "99.99%" | "99.995%" | "99.999%",
      dataResidency?: string,
      compliance?: string,        // "PCI-DSS, SOC2, GDPR"
      peakOpsPerSec?: string,
      dataSizeGb?: string,        // free text, e.g. "3 TB, working set 200 GB"
      growth?: string
    },
    notes?: string                // assumptions + open questions
  },
  org?: {
    name?: string,
    federatedAuthSso?: boolean,   // SAML SSO to the Atlas UI
    idp?: string,                 // Okta, Entra ID, Ping…
    supportPlan?: "BASIC" | "DEVELOPER" | "PREMIUM" | "ENTERPRISE",
    billing?: "INVOICE" | "CREDIT_CARD" | "MARKETPLACE_AWS" | "MARKETPLACE_AZURE" | "MARKETPLACE_GCP",
    monitoringIntegrations?: string
  },
  sites: [{                       // customer-owned networks / locations
    name: string,                 // unique
    kind: "CLOUD_NETWORK" | "ON_PREM" | "SAAS" | "USERS",
    provider?: "AWS" | "AZURE" | "GCP",   // CLOUD_NETWORK only
    region?: string,                       // CLOUD_NETWORK only
    cidr?: string,                         // "10.1.0.0/16"
    accountRef?: string,                   // AWS account / Azure subscription / GCP project / DC name
    workloads?: string                     // apps and tools living there
  }],
  siteLinks?: [{                  // customer network-to-network connectivity
    from: string, to: string,     // site names
    type: "VPN" | "DIRECT_CONNECT" | "EXPRESSROUTE" | "CLOUD_INTERCONNECT" | "TRANSIT_GATEWAY" | "VPC_PEERING" | "INTERNET",
    notes?: string
  }],
  projects: [{                    // Atlas projects, usually one per environment
    name: string,
    environment: "PROD" | "DR" | "STAGING" | "QA" | "DEV" | "OTHER",
    clusters: [{
      name: string,               // letters, digits, hyphens
      clusterClass?: "DEDICATED" | "FLEX" | "FREE",
      type: "REPLICASET" | "SHARDED" | "GEOSHARDED",
      tier: string,               // see tiers below
      analyticsTier?: string,     // only if analytics nodes need a different size
      numShards?: number,         // SHARDED only
      mongoVersion?: "8.0" | "7.0",
      storageGb?: number,         // per node
      regions?: [{                // REPLICASET / SHARDED. ORDER = PRIORITY: first = preferred (primary) region
        provider: "AWS" | "AZURE" | "GCP",
        region: string,
        electable: number,        // voting nodes
        readOnly?: number,        // non-voting local-read nodes
        analytics?: number,       // isolated BI/analytics nodes
        searchNodes?: number      // only with search.mode = "DEDICATED"
      }],
      zones?: [{                  // GEOSHARDED only
        name: string,             // "Americas", "EMEA", "APAC"
        locations: string,        // countries mapped to the zone, "US, CA, MX"
        shards?: number,
        regions: [ /* same shape as regions above */ ]
      }],
      autoScaling?: { compute?: boolean, minTier?: string, maxTier?: string, storage?: boolean },
      backup?: {
        enabled?: boolean,
        continuous?: boolean,     // point-in-time restore
        pitWindowDays?: number,
        copyRegions?: [{ provider: string, region: string }],  // snapshot copies for DR
        dailyRetentionDays?: number, weeklyRetentionWeeks?: number,
        monthlyRetentionMonths?: number, yearlyRetentionYears?: number
      },
      search?: { mode: "NONE" | "COUPLED" | "DEDICATED", tier?: string, vectorSearch?: boolean },
      features?: {
        onlineArchive?: boolean, dataFederation?: boolean, triggers?: boolean,
        csfle?: boolean, queryableEncryption?: boolean, timeSeries?: boolean,
        changeStreamsHeavy?: boolean, terminationProtection?: boolean
      },
      workload?: string,          // what it serves, volumes, SLAs
      readPreference?: string,    // "primary", "nearest", "secondaryPreferred"…
      writeConcern?: string,      // "majority", "1"
      notes?: string
    }],
    connections?: [{              // how customer sites reach this project
      site: string,               // site name
      type: "PRIVATE_ENDPOINT" | "PEERING" | "PUBLIC",
      provider?: string, region?: string   // Atlas-side region; defaults to the site's region
    }],
    regionalizedPrivateEndpoints?: boolean, // true only for multi-region SHARDED/GEOSHARDED reached via PEs in several regions
    atlasCidrs?: [{ provider: string, region?: string, cidr: string }],  // only when PEERING is used
    ipAccessList?: [{ cidr: string, comment?: string }],
    security?: {
      dbAuth?: ("SCRAM" | "X509" | "OIDC_WORKFORCE" | "OIDC_WORKLOAD" | "AWS_IAM" | "LDAP")[],
      encryptionAtRestCmk?: boolean, cmkProvider?: "AWS" | "AZURE" | "GCP",
      auditing?: boolean, privateEndpointOnly?: boolean, customRoles?: boolean,
      notes?: string
    },
    streams?: [{ name: string, provider: string, region: string, tier?: "SP10" | "SP30" | "SP50", sources?: string, sinks?: string }],
    federation?: [{ name: string, provider: string, region: string, sources?: string }],
    notes?: string
  }]
}
```

## Atlas rules to respect

- **Electable nodes per replica set / per shard / per zone must total 3, 5 or 7.** Max 50 nodes in total.
- **Region order is priority**: list the region where the app writes first.
- **Surviving a full region outage needs 3+ regions** with no region holding a majority, e.g. 2-2-1 (`2 + 2 + 1` electable). Two regions (3+2) do **not** survive losing the larger one.
- **Surviving a cloud provider outage** works the same way across providers (e.g. AWS 2, Azure 2, GCP 1).
- `SHARDED` and `GEOSHARDED` need tier **M30 or larger**. For `SHARDED` the `regions` list describes one shard and is repeated `numShards` times.
- Production: use M30 or larger (M10/M20 are burstable), `backup.enabled: true`, and private connectivity (`PRIVATE_ENDPOINT` preferred).
- `PRIVATE_ENDPOINT` and `PEERING` need a `CLOUD_NETWORK` site on the **same provider**. On-prem and SaaS sites reach Atlas privately through a cloud network: add a `siteLink` (DIRECT_CONNECT / EXPRESSROUTE / CLOUD_INTERCONNECT / VPN) to that network.
- `analytics` nodes are for BI / reporting isolation. `readOnly` nodes are for low-latency local reads in remote regions.
- Use `search.mode: "DEDICATED"` (2+ `searchNodes` per region) for heavy Atlas Search / Vector Search workloads; `"COUPLED"` otherwise.
- Separate projects per environment (PROD vs non-prod).

## Tiers

General: M10, M20, M30, M40, M50, M60, M80, M140, M200, M300, M400, M700.
Low-CPU (more RAM per vCPU): R40, R50, R60, R80, R200, R300, R400, R700.
Local NVMe (highest IOPS, fixed disk): M40_NVME, M50_NVME, M60_NVME, M80_NVME, M200_NVME, M400_NVME.
Rough size guide: M30 = 8 GB RAM, M40 = 16 GB, M50 = 32 GB, M60 = 64 GB, M80 = 128 GB, M200 = 256 GB. Size so the working set fits in about 50% of RAM.
Search node tiers: S20_HIGHCPU_NVME … S80_HIGHCPU_NVME, S30_LOWCPU_NVME … S110_LOWCPU_NVME.

## Example

```json
{
  "version": 1,
  "meta": {
    "title": "Orders platform – target Atlas architecture",
    "customer": "Acme Retail",
    "status": "TARGET_STATE",
    "requirements": { "rpoMinutes": 0, "rtoMinutes": 5, "availabilityTarget": "99.995%", "compliance": "PCI-DSS", "dataSizeGb": "1.5 TB, 20%/yr" },
    "notes": "Assumptions:\n- us-west-2 chosen as third region (not stated)\nOpen questions:\n- CIDR of the on-prem network?"
  },
  "org": { "name": "Acme", "federatedAuthSso": true, "idp": "Okta", "supportPlan": "ENTERPRISE" },
  "sites": [
    { "name": "Orders EKS VPC", "kind": "CLOUD_NETWORK", "provider": "AWS", "region": "us-east-1", "cidr": "10.20.0.0/16", "workloads": "Orders API on EKS" },
    { "name": "DR VPC", "kind": "CLOUD_NETWORK", "provider": "AWS", "region": "us-east-2", "cidr": "10.21.0.0/16" },
    { "name": "Chicago DC", "kind": "ON_PREM", "workloads": "Legacy ERP, Tableau" }
  ],
  "siteLinks": [
    { "from": "Chicago DC", "to": "Orders EKS VPC", "type": "DIRECT_CONNECT" },
    { "from": "Orders EKS VPC", "to": "DR VPC", "type": "TRANSIT_GATEWAY" }
  ],
  "projects": [
    {
      "name": "Orders Prod",
      "environment": "PROD",
      "clusters": [
        {
          "name": "orders-prod",
          "type": "REPLICASET",
          "tier": "M50",
          "analyticsTier": "M40",
          "storageGb": 500,
          "regions": [
            { "provider": "AWS", "region": "us-east-1", "electable": 2, "analytics": 1 },
            { "provider": "AWS", "region": "us-east-2", "electable": 2 },
            { "provider": "AWS", "region": "us-west-2", "electable": 1 }
          ],
          "autoScaling": { "compute": true, "minTier": "M50", "maxTier": "M80", "storage": true },
          "backup": { "enabled": true, "continuous": true, "pitWindowDays": 7, "copyRegions": [{ "provider": "AWS", "region": "us-west-2" }] },
          "workload": "Order capture, 8k writes/s peak"
        }
      ],
      "connections": [
        { "site": "Orders EKS VPC", "type": "PRIVATE_ENDPOINT" },
        { "site": "DR VPC", "type": "PRIVATE_ENDPOINT" }
      ],
      "security": { "dbAuth": ["OIDC_WORKLOAD", "AWS_IAM"], "encryptionAtRestCmk": true, "cmkProvider": "AWS", "auditing": true, "privateEndpointOnly": true }
    },
    {
      "name": "Orders Non-Prod",
      "environment": "DEV",
      "clusters": [ { "name": "orders-dev", "type": "REPLICASET", "tier": "M10", "regions": [ { "provider": "AWS", "region": "us-east-1", "electable": 3 } ] } ],
      "connections": [ { "site": "Orders EKS VPC", "type": "PRIVATE_ENDPOINT" } ]
    }
  ]
}
```

## Customer information

<<PASTE CUSTOMER NOTES HERE>>
