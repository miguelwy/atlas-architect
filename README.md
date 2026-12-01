# Atlas Architect

Workshop tool for MongoDB SAs to design a customer's **target MongoDB Atlas architecture** live with them, then hand over a diagram, a design doc and a Terraform starting point.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/ (open dist/index.html or host anywhere)
```

Designs autosave to browser localStorage. Use **Export → Design file (JSON)** to keep or share one, and **Open…** to load it again.

## From customer notes to a design with an AI agent

1. **Open ▾ → Copy agent prompt template** (or use [docs/agent-prompt.md](docs/agent-prompt.md) directly).
2. Paste it into your agent, replacing `<<PASTE CUSTOMER NOTES HERE>>` with discovery notes, emails or a call transcript.
3. **Open ▾ → Paste JSON from agent…** (or save the answer as `.json` and use *Open design file…*).

The importer is lenient. It fills missing fields with defaults, accepts cloud-native region codes (`us-east-1`, `eastus2`, `europe-west1`) and provider aliases, and lets connections reference sites by name. Anything it can't resolve is listed after import. The agent writes its assumptions and open questions into the design notes, so they show up in the design doc.

## What you can model

| Area | Coverage |
|---|---|
| Org | SSO / federated auth, IdP, support plan, billing, API access list, monitoring integrations |
| Projects | One per environment/app, PROD / DR / STAGING / QA / DEV |
| Clusters | Dedicated (M10–M700, Low-CPU R40–R700, NVMe), Flex, Free · Replica set, Sharded (N shards), Global cluster (zones, locations, shards per zone) |
| Topology | Any mix of AWS / Azure / GCP regions, electable / read-only / analytics nodes per region, priority order, analytics tier, presets (2-2-1, multi-cloud …) |
| Scaling & storage | Compute and storage auto-scaling, min/max tier, disk size, AWS provisioned IOPS |
| Search | Coupled or dedicated Search Nodes (per region), Vector Search |
| Backup | Cloud Backup, continuous PIT, retention policy, multi-region snapshot copies |
| Networking | Customer VPC/VNet, on-prem DC, SaaS sites · Private Endpoints (PrivateLink / Private Link / PSC), peering + Atlas CIDRs, IP access list, regionalized PE mode, Direct Connect / ExpressRoute / Interconnect / VPN / TGW links |
| Security | SCRAM, X.509, OIDC workforce/workload, AWS IAM, LDAP, CMK (KMS / Key Vault / Cloud KMS), auditing, TLS, private-only policy, CSFLE / Queryable Encryption |
| Data services | Atlas Stream Processing, Data Federation, Online Archive, Triggers |

## Outputs

- **Diagram**: built automatically from the model. Columns per cloud, boxes per region, customer networks next to the Atlas project, PE and peering arrows, replication links. Pan and zoom; export PNG or SVG.
- **Design review**: rule engine covering Atlas limits (3/5/7 electable, 50 nodes, M30+ for sharding, tier/provider availability, CIDR overlap, regionalized PE …) and best practices (region- and cloud-outage survivability, burstable tiers in prod, PIT, CMK, auditing, w:1 …). Click a finding to jump to the item it refers to.
- **Bill of materials**: nodes, approximate vCPU, RAM and disk per cluster and region.
- **Design doc**: Markdown write-up for the customer (requirements, topology tables, security, BOM, open items).
- **Terraform**: `mongodbatlas` provider 2.x scaffold (projects, advanced clusters, search deployment, backup schedule, private endpoints, peering, CMK, auditing, streams).

> Tier specs and regional availability are indicative. Confirm against current Atlas docs before committing to a customer design.

## Code map

- `src/model/types.ts`: design model
- `src/model/catalog.ts`: regions, tiers, options
- `src/model/validate.ts`: design-review rules
- `src/model/terraform.ts`, `src/model/report.ts`: exporters
- `src/model/templates.ts`: starter architectures
- `src/components/layout.ts` + `Diagram.tsx`: auto-layout and SVG renderer
