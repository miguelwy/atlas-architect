// Lenient importer: turns partial / hand- or AI-written JSON into a complete Design.
// - fills every missing field with tool defaults
// - generates ids when absent
// - accepts cloud-native region codes (us-east-1, eastus2, europe-west1) and provider aliases
// - lets connections / site links reference sites by id OR name
// Returns the design plus human-readable notes about anything it had to fix or could not resolve.

import type {
  AtlasProject,
  AuthMethod,
  Cluster,
  CustomerSite,
  Design,
  GlobalZone,
  Provider,
  RegionConfig,
} from './types';
import { REGIONS, TIERS } from './catalog';
import { emptyDesign, newCluster, newProject, newRegion, newSite, uid } from './defaults';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

export interface NormalizeResult {
  design: Design;
  notes: string[];
}

const isObj = (v: unknown): v is Record<string, Any> => !!v && typeof v === 'object' && !Array.isArray(v);
const arr = (v: unknown): Any[] => (Array.isArray(v) ? v : []);
const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : d);
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v)) ? Number(v) : d);
const numOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = num(v, NaN);
  return Number.isNaN(n) ? null : n;
};
const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : v === 'true' ? true : v === 'false' ? false : d);
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], d: T): T => {
  const s = str(v).toUpperCase().replace(/[\s-]+/g, '_');
  return (allowed as readonly string[]).includes(s) ? (s as T) : d;
};

export function normProvider(v: unknown): Provider | undefined {
  const s = str(v).toLowerCase().replace(/[^a-z]/g, '');
  if (['aws', 'amazon', 'amazonwebservices'].includes(s)) return 'AWS';
  if (['azure', 'microsoft', 'microsoftazure'].includes(s)) return 'AZURE';
  if (['gcp', 'google', 'googlecloud', 'googlecloudplatform'].includes(s)) return 'GCP';
  return undefined;
}

/** Resolve a region given as Atlas name (US_EAST_1) or native code (us-east-1 / eastus2 / europe-west1). */
export function normRegion(provider: Provider | undefined, v: unknown): { provider?: Provider; region?: string } {
  const raw = str(v).trim();
  if (!raw) return { provider };
  const up = raw.toUpperCase().replace(/[\s-]+/g, '_');
  const low = raw.toLowerCase().replace(/[\s_]+/g, '');
  const cands = REGIONS.filter((r) => !provider || r.provider === provider);
  const hit =
    cands.find((r) => r.atlas === up) ??
    cands.find((r) => r.native.toLowerCase().replace(/[-\s]/g, '') === low.replace(/-/g, '')) ??
    REGIONS.find((r) => r.atlas === up) ??
    REGIONS.find((r) => r.native.toLowerCase() === raw.toLowerCase());
  if (hit) return { provider: provider ?? hit.provider, region: hit.atlas };
  return { provider, region: up };
}

const AUTH: AuthMethod[] = ['SCRAM', 'X509', 'LDAP', 'OIDC_WORKFORCE', 'OIDC_WORKLOAD', 'AWS_IAM'];
const TIER_IDS = TIERS.map((t) => t.id);

export function normalizeDesign(input: unknown): NormalizeResult {
  const notes: string[] = [];
  const raw: Any = isObj(input) ? input : {};
  const base = emptyDesign();

  const fixRegion = (ctx: string, p: unknown, r: unknown, fallbackP: Provider = 'AWS'): { provider: Provider; region: string } => {
    const prov = normProvider(p);
    const res = normRegion(prov, r);
    const provider = res.provider ?? fallbackP;
    let region = res.region ?? '';
    if (!REGIONS.some((x) => x.provider === provider && x.atlas === region)) {
      notes.push(`${ctx}: unknown region "${str(r)}" for ${provider}${region ? '' : ' (missing)'} — kept as-is, fix in the editor.`);
      if (!region) region = REGIONS.find((x) => x.provider === provider)!.atlas;
    }
    return { provider, region };
  };

  // ---------- meta / org
  const m: Any = isObj(raw.meta) ? raw.meta : {};
  const rq: Any = isObj(m.requirements) ? m.requirements : {};
  const design: Design = {
    version: 1,
    meta: {
      title: str(m.title, base.meta.title),
      customer: str(m.customer, base.meta.customer),
      author: str(m.author),
      status: oneOf(m.status, ['CURRENT_STATE', 'TARGET_STATE', 'INTERIM'] as const, 'TARGET_STATE'),
      requirements: {
        rpoMinutes: numOrNull(rq.rpoMinutes),
        rtoMinutes: numOrNull(rq.rtoMinutes),
        availabilityTarget: str(rq.availabilityTarget, base.meta.requirements.availabilityTarget),
        dataResidency: str(rq.dataResidency),
        compliance: str(rq.compliance),
        peakOpsPerSec: str(rq.peakOpsPerSec),
        dataSizeGb: str(rq.dataSizeGb),
        growth: str(rq.growth),
      },
      notes: str(m.notes),
    },
    org: {
      ...base.org,
      ...(isObj(raw.org) ? raw.org : {}),
    },
    sites: [],
    siteLinks: [],
    projects: [],
  };
  design.org.name = str(design.org.name, base.org.name);
  design.org.federatedAuthSso = bool(design.org.federatedAuthSso, base.org.federatedAuthSso);
  design.org.apiAccessListRequired = bool(design.org.apiAccessListRequired, true);
  design.org.idp = str(design.org.idp);
  design.org.monitoringIntegrations = str(design.org.monitoringIntegrations);
  design.org.supportPlan = oneOf(design.org.supportPlan, ['', 'BASIC', 'DEVELOPER', 'PREMIUM', 'ENTERPRISE'] as const, '');
  design.org.billing = oneOf(design.org.billing, ['', 'CREDIT_CARD', 'INVOICE', 'MARKETPLACE_AWS', 'MARKETPLACE_AZURE', 'MARKETPLACE_GCP'] as const, '');

  // ---------- sites
  const siteRef = new Map<string, string>(); // id or lowercase name -> id
  for (const s of arr(raw.sites)) {
    if (!isObj(s)) continue;
    const kind = oneOf(s.kind, ['CLOUD_NETWORK', 'ON_PREM', 'SAAS', 'USERS'] as const, s.provider ? 'CLOUD_NETWORK' : 'ON_PREM');
    const site: CustomerSite = newSite(str(s.name, 'Customer network'), {
      id: str(s.id) || uid('st'),
      kind,
      cidr: str(s.cidr),
      accountRef: str(s.accountRef),
      workloads: str(s.workloads),
      notes: str(s.notes),
    });
    if (kind === 'CLOUD_NETWORK') {
      const r = fixRegion(`Site "${site.name}"`, s.provider, s.region);
      site.provider = r.provider;
      site.region = r.region;
    } else {
      site.provider = undefined;
      site.region = undefined;
    }
    design.sites.push(site);
    siteRef.set(site.id, site.id);
    siteRef.set(site.name.toLowerCase(), site.id);
  }
  const resolveSite = (ctx: string, v: unknown): string | undefined => {
    const k = str(v);
    const id = siteRef.get(k) ?? siteRef.get(k.toLowerCase());
    if (!id) notes.push(`${ctx}: site "${k}" not found — dropped.`);
    return id;
  };

  for (const l of arr(raw.siteLinks)) {
    if (!isObj(l)) continue;
    const from = resolveSite('Site link', l.from);
    const to = resolveSite('Site link', l.to);
    if (!from || !to) continue;
    design.siteLinks.push({
      id: str(l.id) || uid('sl'),
      from,
      to,
      type: oneOf(l.type, ['VPN', 'DIRECT_CONNECT', 'EXPRESSROUTE', 'CLOUD_INTERCONNECT', 'TRANSIT_GATEWAY', 'VPC_PEERING', 'INTERNET'] as const, 'VPN'),
      notes: str(l.notes),
    });
  }

  // ---------- projects
  for (const p of arr(raw.projects)) {
    if (!isObj(p)) continue;
    const proj: AtlasProject = newProject(str(p.name, 'Project'), {
      id: str(p.id) || uid('pj'),
      environment: oneOf(p.environment, ['PROD', 'STAGING', 'QA', 'DEV', 'DR', 'OTHER'] as const, 'PROD'),
      regionalizedPrivateEndpoints: bool(p.regionalizedPrivateEndpoints, false),
      notes: str(p.notes),
    });
    const ctxP = `Project "${proj.name}"`;

    for (const c of arr(p.clusters)) if (isObj(c)) proj.clusters.push(normCluster(c, `${ctxP} / cluster "${str(c.name, '?')}"`));

    for (const cn of arr(p.connections)) {
      if (!isObj(cn)) continue;
      const siteId = resolveSite(`${ctxP} connection`, cn.siteId ?? cn.site);
      if (!siteId) continue;
      const site = design.sites.find((s) => s.id === siteId)!;
      const type = oneOf(cn.type, ['PRIVATE_ENDPOINT', 'PEERING', 'PUBLIC'] as const, 'PRIVATE_ENDPOINT');
      const r = cn.region || cn.provider ? fixRegion(`${ctxP} connection`, cn.provider ?? site.provider, cn.region ?? site.region, site.provider ?? 'AWS') : { provider: site.provider ?? 'AWS', region: site.region ?? 'US_EAST_1' };
      proj.connections.push({ id: str(cn.id) || uid('cn'), type, siteId, provider: r.provider, region: r.region, notes: str(cn.notes) });
    }

    for (const e of arr(p.ipAccessList)) {
      if (typeof e === 'string') proj.ipAccessList.push({ id: uid('ip'), cidr: e, comment: '' });
      else if (isObj(e)) proj.ipAccessList.push({ id: str(e.id) || uid('ip'), cidr: str(e.cidr), comment: str(e.comment) });
    }
    for (const b of arr(p.atlasCidrs)) {
      if (!isObj(b)) continue;
      const prov = normProvider(b.provider) ?? 'AWS';
      const region = prov === 'GCP' ? '' : fixRegion(`${ctxP} Atlas CIDR`, prov, b.region).region;
      proj.atlasCidrs.push({ id: str(b.id) || uid('cidr'), provider: prov, region, cidr: str(b.cidr) });
    }

    const sec: Any = isObj(p.security) ? p.security : {};
    const auth = arr(sec.dbAuth)
      .map((a) => str(a).toUpperCase().replace(/[\s.-]+/g, '_').replace('X_509', 'X509'))
      .filter((a): a is AuthMethod => (AUTH as string[]).includes(a));
    proj.security = {
      dbAuth: auth.length ? auth : proj.security.dbAuth,
      encryptionAtRestCmk: bool(sec.encryptionAtRestCmk, false),
      cmkProvider: normProvider(sec.cmkProvider) ?? '',
      auditing: bool(sec.auditing, false),
      requireTls12: bool(sec.requireTls12, true),
      privateEndpointOnly: bool(sec.privateEndpointOnly, false),
      customRoles: bool(sec.customRoles, false),
      notes: str(sec.notes),
    };

    for (const s of arr(p.streams)) {
      if (!isObj(s)) continue;
      const r = fixRegion(`${ctxP} stream "${str(s.name)}"`, s.provider, s.region);
      proj.streams.push({ id: str(s.id) || uid('sp'), name: str(s.name, 'stream-processing'), provider: r.provider, region: r.region, tier: str(s.tier, 'SP10'), sources: str(s.sources), sinks: str(s.sinks) });
    }
    for (const f of arr(p.federation)) {
      if (!isObj(f)) continue;
      const r = fixRegion(`${ctxP} federation "${str(f.name)}"`, f.provider, f.region);
      proj.federation.push({ id: str(f.id) || uid('fd'), name: str(f.name, 'federated-db'), provider: r.provider, region: r.region, sources: str(f.sources) });
    }
    design.projects.push(proj);
  }

  if (!design.projects.length && !design.sites.length) notes.push('No projects or sites found in the input.');
  return { design, notes };

  // ---------- cluster
  function normRegionCfg(r: Any, ctx: string): RegionConfig {
    const { provider, region } = fixRegion(ctx, r.provider, r.region);
    const rc = newRegion(provider, region, num(r.electable, 0), num(r.readOnly, 0), num(r.analytics, 0));
    rc.searchNodes = num(r.searchNodes, 0);
    if (str(r.id)) rc.id = str(r.id);
    return rc;
  }

  function normCluster(c: Any, ctx: string): Cluster {
    const def = newCluster(str(c.name, 'Cluster0'));
    const type = oneOf(c.type, ['REPLICASET', 'SHARDED', 'GEOSHARDED'] as const, arr(c.zones).length ? 'GEOSHARDED' : 'REPLICASET');
    let tier = str(c.tier, def.tier).toUpperCase();
    if (!TIER_IDS.includes(tier)) {
      notes.push(`${ctx}: unknown tier "${c.tier}" — using M30.`);
      tier = 'M30';
    }
    const regions = arr(c.regions).filter(isObj).map((r) => normRegionCfg(r, ctx));
    const zones: GlobalZone[] = arr(c.zones)
      .filter(isObj)
      .map((z) => ({
        id: str(z.id) || uid('zn'),
        name: str(z.name, 'Zone'),
        locations: Array.isArray(z.locations) ? z.locations.map(String).join(', ') : str(z.locations),
        shards: Math.max(1, num(z.shards, 1)),
        regions: arr(z.regions).filter(isObj).map((r) => normRegionCfg(r, `${ctx} zone "${str(z.name)}"`)),
      }));
    if (type !== 'GEOSHARDED' && regions.length === 0) notes.push(`${ctx}: no regions given — defaulted to AWS us-east-1 ×3.`);
    const as: Any = isObj(c.autoScaling) ? c.autoScaling : {};
    const bk: Any = isObj(c.backup) ? c.backup : {};
    const se: Any = isObj(c.search) ? c.search : {};
    const ft: Any = isObj(c.features) ? c.features : {};
    const cls = oneOf(c.clusterClass, ['DEDICATED', 'FLEX', 'FREE'] as const, 'DEDICATED');
    return {
      ...def,
      id: str(c.id) || def.id,
      clusterClass: cls,
      type,
      mongoVersion: str(c.mongoVersion, def.mongoVersion),
      tier,
      analyticsTier: TIER_IDS.includes(str(c.analyticsTier).toUpperCase()) ? str(c.analyticsTier).toUpperCase() : '',
      numShards: Math.max(1, num(c.numShards, type === 'SHARDED' ? 2 : 1)),
      storageGb: num(c.storageGb, def.storageGb),
      volumeType: oneOf(c.volumeType, ['STANDARD', 'PROVISIONED'] as const, 'STANDARD'),
      provisionedIops: num(c.provisionedIops, def.provisionedIops),
      regions: regions.length ? regions : type === 'GEOSHARDED' ? [] : def.regions,
      zones,
      autoScaling: {
        compute: bool(as.compute, def.autoScaling.compute),
        computeScaleDown: bool(as.computeScaleDown, def.autoScaling.computeScaleDown),
        minTier: TIER_IDS.includes(str(as.minTier).toUpperCase()) ? str(as.minTier).toUpperCase() : tier,
        maxTier: TIER_IDS.includes(str(as.maxTier).toUpperCase()) ? str(as.maxTier).toUpperCase() : def.autoScaling.maxTier,
        storage: bool(as.storage, def.autoScaling.storage),
        analyticsCompute: bool(as.analyticsCompute, false),
      },
      backup: {
        enabled: bool(bk.enabled, def.backup.enabled),
        continuous: bool(bk.continuous, def.backup.continuous),
        pitWindowDays: num(bk.pitWindowDays, def.backup.pitWindowDays),
        copyRegions: arr(bk.copyRegions)
          .map((x) => {
            if (isObj(x)) {
              const r = fixRegion(`${ctx} backup copy`, x.provider, x.region);
              return `${r.provider}:${r.region}`;
            }
            const [pv, rg] = str(x).includes(':') ? str(x).split(':') : [undefined, str(x)];
            const r = fixRegion(`${ctx} backup copy`, pv, rg);
            return `${r.provider}:${r.region}`;
          })
          .filter(Boolean),
        hourlyRetentionDays: num(bk.hourlyRetentionDays, def.backup.hourlyRetentionDays),
        dailyRetentionDays: num(bk.dailyRetentionDays, def.backup.dailyRetentionDays),
        weeklyRetentionWeeks: num(bk.weeklyRetentionWeeks, def.backup.weeklyRetentionWeeks),
        monthlyRetentionMonths: num(bk.monthlyRetentionMonths, def.backup.monthlyRetentionMonths),
        yearlyRetentionYears: num(bk.yearlyRetentionYears, def.backup.yearlyRetentionYears),
      },
      search: {
        mode: oneOf(se.mode, ['NONE', 'COUPLED', 'DEDICATED'] as const, def.search.mode),
        tier: str(se.tier, def.search.tier),
        vectorSearch: bool(se.vectorSearch, false),
      },
      features: Object.fromEntries(Object.entries(def.features).map(([k, v]) => [k, bool(ft[k], v)])) as Cluster['features'],
      workload: str(c.workload),
      readPreference: str(c.readPreference, def.readPreference),
      writeConcern: str(c.writeConcern, def.writeConcern),
      notes: str(c.notes),
    };
  }
}
