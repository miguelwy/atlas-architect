import type { Draft } from 'immer';
import type { AtlasProject, AuthMethod, CustomerSite, Design, Provider, Selection, SiteKind, SiteLink } from '../model/types';
import { AUTH_METHODS, ENVIRONMENTS, PROVIDERS, SITE_LINK_TYPES, STREAM_TIERS, providerInfo, regionsFor } from '../model/catalog';
import { allRegions, newCidr, newCluster, newConnection, newFederation, newRegion, newSiteLink, newStream, uid } from '../model/defaults';
import type { Update } from '../model/store';
import { RegionPicker } from './ClusterEditor';
import { Btn, Field, Grid, Note, Num, Section, Select, Text, Toggle } from './ui';

type Sel = (s: Selection) => void;

// ---------------------------------------------------------------- Design
export function DesignEditor({ design, update }: { design: Design; update: Update }) {
  const m = design.meta;
  const r = m.requirements;
  return (
    <div className="editor">
      <div className="editor-title">
        <div>
          <div className="eyebrow">Design</div>
          <h3>{m.title}</h3>
        </div>
      </div>
      <Section title="Engagement">
        <Grid>
          <Field label="Title" wide>
            <Text value={m.title} onChange={(v) => update((d) => void (d.meta.title = v))} />
          </Field>
          <Field label="Customer">
            <Text value={m.customer} onChange={(v) => update((d) => void (d.meta.customer = v))} />
          </Field>
          <Field label="Prepared by">
            <Text value={m.author} onChange={(v) => update((d) => void (d.meta.author = v))} placeholder="Solutions Architect" />
          </Field>
          <Field label="State">
            <Select
              value={m.status}
              onChange={(v) => update((d) => void (d.meta.status = v))}
              options={[
                { value: 'CURRENT_STATE', label: 'Current state' },
                { value: 'INTERIM', label: 'Interim / migration phase' },
                { value: 'TARGET_STATE', label: 'Target end state' },
              ]}
            />
          </Field>
        </Grid>
      </Section>
      <Section title="Requirements (drive the design)">
        <Grid>
          <Field label="RPO (minutes)" hint="0 = no data loss on failover → w:majority + multi-region">
            <Num nullable value={r.rpoMinutes} min={0} onChange={(v) => update((d) => void (d.meta.requirements.rpoMinutes = v))} />
          </Field>
          <Field label="RTO (minutes)" hint="Atlas automatic failover is typically seconds; region outage needs 3+ regions">
            <Num nullable value={r.rtoMinutes} min={0} onChange={(v) => update((d) => void (d.meta.requirements.rtoMinutes = v))} />
          </Field>
          <Field label="Availability target">
            <Select
              value={r.availabilityTarget}
              onChange={(v) => update((d) => void (d.meta.requirements.availabilityTarget = v))}
              options={['99.9%', '99.95%', '99.99%', '99.995%', '99.999%']}
            />
          </Field>
          <Field label="Compliance">
            <Text value={r.compliance} onChange={(v) => update((d) => void (d.meta.requirements.compliance = v))} placeholder="PCI-DSS, HIPAA, SOC2, GDPR, DORA…" />
          </Field>
          <Field label="Data residency" wide>
            <Text value={r.dataResidency} onChange={(v) => update((d) => void (d.meta.requirements.dataResidency = v))} placeholder="e.g. EU personal data stays in EU" />
          </Field>
          <Field label="Peak ops/sec">
            <Text value={r.peakOpsPerSec} onChange={(v) => update((d) => void (d.meta.requirements.peakOpsPerSec = v))} placeholder="e.g. 25k reads / 5k writes" />
          </Field>
          <Field label="Data size">
            <Text value={r.dataSizeGb} onChange={(v) => update((d) => void (d.meta.requirements.dataSizeGb = v))} placeholder="e.g. 3 TB, working set 200 GB" />
          </Field>
          <Field label="Growth" wide>
            <Text value={r.growth} onChange={(v) => update((d) => void (d.meta.requirements.growth = v))} placeholder="e.g. 40%/yr" />
          </Field>
        </Grid>
      </Section>
      <Section title="Notes">
        <Text multiline value={m.notes} onChange={(v) => update((d) => void (d.meta.notes = v))} placeholder="Context, assumptions, decisions, open questions…" />
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------- Org
export function OrgEditor({ design, update }: { design: Design; update: Update }) {
  const o = design.org;
  return (
    <div className="editor">
      <div className="editor-title">
        <div>
          <div className="eyebrow">Atlas organization</div>
          <h3>{o.name}</h3>
        </div>
      </div>
      <Section title="Organization">
        <Grid>
          <Field label="Org name" wide>
            <Text value={o.name} onChange={(v) => update((d) => void (d.org.name = v))} />
          </Field>
          <Toggle checked={o.federatedAuthSso} onChange={(v) => update((d) => void (d.org.federatedAuthSso = v))} label="Federated authentication (SSO)" hint="SAML SSO to the Atlas UI with role mapping from IdP groups." />
          {o.federatedAuthSso && (
            <Field label="Identity provider">
              <Text value={o.idp} onChange={(v) => update((d) => void (d.org.idp = v))} placeholder="Okta, Entra ID, Ping…" />
            </Field>
          )}
          <Toggle checked={o.apiAccessListRequired} onChange={(v) => update((d) => void (d.org.apiAccessListRequired = v))} label="Require IP access list for Admin API" />
          <Field label="Support plan">
            <Select
              value={o.supportPlan}
              onChange={(v) => update((d) => void (d.org.supportPlan = v))}
              options={[
                { value: '', label: 'TBD' },
                { value: 'BASIC', label: 'Basic' },
                { value: 'DEVELOPER', label: 'Developer' },
                { value: 'PREMIUM', label: 'Premium' },
                { value: 'ENTERPRISE', label: 'Enterprise' },
              ]}
            />
          </Field>
          <Field label="Billing">
            <Select
              value={o.billing}
              onChange={(v) => update((d) => void (d.org.billing = v))}
              options={[
                { value: '', label: 'TBD' },
                { value: 'INVOICE', label: 'Invoice / commit' },
                { value: 'CREDIT_CARD', label: 'Credit card' },
                { value: 'MARKETPLACE_AWS', label: 'AWS Marketplace' },
                { value: 'MARKETPLACE_AZURE', label: 'Azure Marketplace' },
                { value: 'MARKETPLACE_GCP', label: 'GCP Marketplace' },
              ]}
            />
          </Field>
          <Field label="Monitoring integrations" wide>
            <Text value={o.monitoringIntegrations} onChange={(v) => update((d) => void (d.org.monitoringIntegrations = v))} placeholder="Datadog, Prometheus, PagerDuty, Splunk…" />
          </Field>
        </Grid>
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------- Site
export function SiteEditor({ design, update, id, onSelect }: { design: Design; update: Update; id: string; onSelect: Sel }) {
  const s = design.sites.find((x) => x.id === id);
  if (!s) return <Note>Site not found.</Note>;
  const mut = (fn: (x: Draft<CustomerSite>) => void) =>
    update((d) => {
      const x = d.sites.find((y) => y.id === id);
      if (x) fn(x);
    });
  const links = design.siteLinks.filter((l) => l.from === id || l.to === id);
  const conns = design.projects.flatMap((p) => p.connections.filter((c) => c.siteId === id).map((c) => ({ p, c })));
  return (
    <div className="editor">
      <div className="editor-title">
        <div>
          <div className="eyebrow">Customer network</div>
          <h3>{s.name}</h3>
        </div>
        <Btn
          kind="danger"
          small
          onClick={() => {
            if (!confirm(`Delete ${s.name}? Its connections and links are removed too.`)) return;
            update((d) => {
              d.sites = d.sites.filter((x) => x.id !== id);
              d.siteLinks = d.siteLinks.filter((l) => l.from !== id && l.to !== id);
              for (const p of d.projects) p.connections = p.connections.filter((c) => c.siteId !== id);
            });
            onSelect({ kind: 'design' });
          }}
        >
          Delete
        </Btn>
      </div>
      <Section title="Details">
        <Grid>
          <Field label="Name" wide>
            <Text value={s.name} onChange={(v) => mut((x) => void (x.name = v))} />
          </Field>
          <Field label="Kind">
            <Select<SiteKind>
              value={s.kind}
              onChange={(v) =>
                mut((x) => {
                  x.kind = v;
                  if (v === 'CLOUD_NETWORK') {
                    x.provider = x.provider ?? 'AWS';
                    x.region = x.region ?? 'US_EAST_1';
                  } else {
                    x.provider = undefined;
                    x.region = undefined;
                  }
                })
              }
              options={[
                { value: 'CLOUD_NETWORK', label: 'Cloud VPC / VNet' },
                { value: 'ON_PREM', label: 'On-prem data center' },
                { value: 'SAAS', label: 'SaaS / 3rd party (Kafka, BI…)' },
                { value: 'USERS', label: 'End users / internet' },
              ]}
            />
          </Field>
          <Field label="CIDR">
            <Text value={s.cidr} onChange={(v) => mut((x) => void (x.cidr = v))} placeholder="10.0.0.0/16" />
          </Field>
          {s.kind === 'CLOUD_NETWORK' && (
            <Field label="Provider / region" wide>
              <RegionPicker provider={s.provider ?? 'AWS'} region={s.region ?? 'US_EAST_1'} onChange={(p, r) => mut((x) => void ((x.provider = p), (x.region = r)))} />
            </Field>
          )}
          <Field label={s.kind === 'CLOUD_NETWORK' ? (s.provider === 'AZURE' ? 'Subscription' : s.provider === 'GCP' ? 'GCP project' : 'AWS account') : 'Location / owner'}>
            <Text value={s.accountRef} onChange={(v) => mut((x) => void (x.accountRef = v))} />
          </Field>
          <Field label="Workloads" wide>
            <Text value={s.workloads} onChange={(v) => mut((x) => void (x.workloads = v))} placeholder="EKS, Lambda, Tableau, Spark…" />
          </Field>
          <Field label="Notes" wide>
            <Text multiline value={s.notes} onChange={(v) => mut((x) => void (x.notes = v))} />
          </Field>
        </Grid>
      </Section>
      <Section title="Connections to Atlas">
        {conns.length === 0 && <div className="muted">None yet. Add from a project's Networking panel or below.</div>}
        <ul className="plain-list">
          {conns.map(({ p, c }) => (
            <li key={c.id}>
              <a onClick={() => onSelect({ kind: 'networking', projectId: p.id })}>{p.name}</a> · {c.type === 'PRIVATE_ENDPOINT' ? providerInfo(c.provider).peName : c.type === 'PEERING' ? providerInfo(c.provider).peeringName : 'Public'} ({c.region})
            </li>
          ))}
        </ul>
        {design.projects.length > 0 && (
          <div className="inline-row wrap">
            {design.projects.map((p) => (
              <Btn
                key={p.id}
                small
                onClick={() =>
                  update((d) => {
                    const pp = d.projects.find((x) => x.id === p.id)!;
                    const isCloud = s.kind === 'CLOUD_NETWORK';
                    pp.connections.push(
                      newConnection({
                        siteId: s.id,
                        type: isCloud && !!s.provider ? 'PRIVATE_ENDPOINT' : 'PUBLIC',
                        provider: s.provider ?? 'AWS',
                        region: s.region ?? 'US_EAST_1',
                      }),
                    );
                  })
                }
              >
                + Connect to {p.name}
              </Btn>
            ))}
          </div>
        )}
      </Section>
      <Section title="Interconnects to other customer networks">
        <ul className="plain-list">
          {links.map((l) => {
            const other = design.sites.find((x) => x.id === (l.from === id ? l.to : l.from));
            return (
              <li key={l.id}>
                <a onClick={() => onSelect({ kind: 'siteLink', id: l.id })}>
                  {other?.name} · {SITE_LINK_TYPES.find((t) => t.id === l.type)?.label}
                </a>
              </li>
            );
          })}
        </ul>
        <div className="inline-row wrap">
          {design.sites
            .filter((x) => x.id !== id && !links.some((l) => l.from === x.id || l.to === x.id))
            .map((x) => (
              <Btn key={x.id} small onClick={() => update((d) => void d.siteLinks.push(newSiteLink(id, x.id, s.kind === 'ON_PREM' ? (x.provider === 'AZURE' ? 'EXPRESSROUTE' : x.provider === 'GCP' ? 'CLOUD_INTERCONNECT' : 'DIRECT_CONNECT') : 'TRANSIT_GATEWAY')))}>
                + Link {x.name}
              </Btn>
            ))}
        </div>
      </Section>
    </div>
  );
}

export function SiteLinkEditor({ design, update, id, onSelect }: { design: Design; update: Update; id: string; onSelect: Sel }) {
  const l = design.siteLinks.find((x) => x.id === id);
  if (!l) return <Note>Link not found.</Note>;
  const a = design.sites.find((s) => s.id === l.from);
  const b = design.sites.find((s) => s.id === l.to);
  const mut = (fn: (x: Draft<SiteLink>) => void) =>
    update((d) => {
      const x = d.siteLinks.find((y) => y.id === id);
      if (x) fn(x);
    });
  return (
    <div className="editor">
      <div className="editor-title">
        <div>
          <div className="eyebrow">Interconnect</div>
          <h3>
            {a?.name} ↔ {b?.name}
          </h3>
        </div>
        <Btn
          kind="danger"
          small
          onClick={() => {
            update((d) => void (d.siteLinks = d.siteLinks.filter((x) => x.id !== id)));
            onSelect({ kind: 'design' });
          }}
        >
          Delete
        </Btn>
      </div>
      <Section title="Link">
        <Grid>
          <Field label="Type">
            <Select value={l.type} onChange={(v) => mut((x) => void (x.type = v))} options={SITE_LINK_TYPES.map((t) => ({ value: t.id as typeof l.type, label: t.label }))} />
          </Field>
          <Field label="Notes" wide>
            <Text multiline value={l.notes} onChange={(v) => mut((x) => void (x.notes = v))} placeholder="Bandwidth, redundancy, BGP, latency…" />
          </Field>
        </Grid>
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------- Project
function useProjectMut(update: Update, id: string) {
  return (fn: (p: Draft<AtlasProject>) => void) =>
    update((d) => {
      const p = d.projects.find((x) => x.id === id);
      if (p) fn(p);
    });
}

export function ProjectEditor({ design, update, id, onSelect }: { design: Design; update: Update; id: string; onSelect: Sel }) {
  const p = design.projects.find((x) => x.id === id);
  const mut = useProjectMut(update, id);
  if (!p) return <Note>Project not found.</Note>;
  return (
    <div className="editor">
      <div className="editor-title">
        <div>
          <div className="eyebrow">Atlas project</div>
          <h3>{p.name}</h3>
        </div>
        <Btn
          kind="danger"
          small
          onClick={() => {
            if (!confirm(`Delete project ${p.name} and all its clusters?`)) return;
            update((d) => void (d.projects = d.projects.filter((x) => x.id !== id)));
            onSelect({ kind: 'design' });
          }}
        >
          Delete
        </Btn>
      </div>
      <Note>Projects isolate network access, database users, alerts, encryption keys and private endpoints. Typical split: one project per environment (and per app/team for large orgs).</Note>
      <Section title="Project">
        <Grid>
          <Field label="Name">
            <Text value={p.name} onChange={(v) => mut((x) => void (x.name = v))} />
          </Field>
          <Field label="Environment">
            <Select value={p.environment} onChange={(v) => mut((x) => void (x.environment = v))} options={[...ENVIRONMENTS]} />
          </Field>
          <Field label="Notes" wide>
            <Text multiline value={p.notes} onChange={(v) => mut((x) => void (x.notes = v))} />
          </Field>
        </Grid>
      </Section>
      <Section title="Clusters">
        <ul className="plain-list">
          {p.clusters.map((c) => (
            <li key={c.id}>
              <a onClick={() => onSelect({ kind: 'cluster', projectId: id, id: c.id })}>{c.name}</a> <span className="muted">· {c.tier}</span>
            </li>
          ))}
        </ul>
        <Btn
          small
          kind="primary"
          onClick={() => {
            const c = newCluster(`Cluster${p.clusters.length}`, {
              regions: [newRegion(p.clusters[0]?.regions[0]?.provider ?? 'AWS', p.clusters[0]?.regions[0]?.region ?? 'US_EAST_1', 3)],
            });
            mut((x) => void x.clusters.push(c));
            onSelect({ kind: 'cluster', projectId: id, id: c.id });
          }}
        >
          + Add cluster
        </Btn>
      </Section>
      <div className="inline-row wrap">
        <Btn small onClick={() => onSelect({ kind: 'networking', projectId: id })}>
          Networking →
        </Btn>
        <Btn small onClick={() => onSelect({ kind: 'security', projectId: id })}>
          Security →
        </Btn>
        <Btn small onClick={() => onSelect({ kind: 'services', projectId: id })}>
          Data services →
        </Btn>
      </div>
    </div>
  );
}

export function NetworkingEditor({ design, update, id }: { design: Design; update: Update; id: string }) {
  const p = design.projects.find((x) => x.id === id);
  const mut = useProjectMut(update, id);
  if (!p) return <Note>Project not found.</Note>;
  const cloudSites = design.sites;
  const clusterRegions = [...new Map(p.clusters.flatMap(allRegions).map((r) => [`${r.provider}:${r.region}`, r])).values()];
  return (
    <div className="editor">
      <div className="editor-title">
        <div>
          <div className="eyebrow">Networking · {p.name}</div>
          <h3>Network access</h3>
        </div>
      </div>
      <Section title="Connections from customer networks">
        {p.connections.length === 0 && <div className="muted">No connections. Add one per customer network that needs database access.</div>}
        {p.connections.map((c, i) => {
          const site = design.sites.find((s) => s.id === c.siteId);
          return (
            <div key={c.id} className="conn-card">
              <div className="conn-head">
                <Select value={c.siteId} onChange={(v) => mut((x) => void (x.connections[i].siteId = v))} options={cloudSites.map((s) => ({ value: s.id, label: s.name }))} />
                <span className="arrow">→</span>
                <Select
                  value={c.type}
                  onChange={(v) => mut((x) => void (x.connections[i].type = v))}
                  options={[
                    { value: 'PRIVATE_ENDPOINT', label: 'Private endpoint' },
                    { value: 'PEERING', label: 'Network peering' },
                    { value: 'PUBLIC', label: 'Public (IP access list + TLS)' },
                  ]}
                />
                <button className="icon-btn" title="Remove" onClick={() => mut((x) => void x.connections.splice(i, 1))}>
                  ✕
                </button>
              </div>
              {c.type !== 'PUBLIC' && (
                <div className="conn-body">
                  <span className="muted">Atlas side:</span>
                  <RegionPicker provider={c.provider} region={c.region} onChange={(pv, rg) => mut((x) => void ((x.connections[i].provider = pv), (x.connections[i].region = rg)))} />
                  {site?.provider && (site.provider !== c.provider || site.region !== c.region) && (
                    <button className="chip-btn" onClick={() => mut((x) => void ((x.connections[i].provider = site.provider!), (x.connections[i].region = site.region!)))}>
                      match site region
                    </button>
                  )}
                  <div className="muted small">{c.type === 'PRIVATE_ENDPOINT' ? providerInfo(c.provider).peName : providerInfo(c.provider).peeringName}</div>
                </div>
              )}
            </div>
          );
        })}
        {cloudSites.length > 0 ? (
          <Btn
            small
            onClick={() => {
              const s = cloudSites.find((x) => x.kind === 'CLOUD_NETWORK') ?? cloudSites[0];
              mut((x) => void x.connections.push(newConnection({ siteId: s.id, provider: s.provider ?? 'AWS', region: s.region ?? 'US_EAST_1', type: s.kind === 'CLOUD_NETWORK' ? 'PRIVATE_ENDPOINT' : 'PUBLIC' })));
            }}
          >
            + Add connection
          </Btn>
        ) : (
          <Note>Add a customer network first (left panel → Customer networks).</Note>
        )}
        <div className="subhead">Private endpoint mode</div>
        <Toggle
          checked={p.regionalizedPrivateEndpoints}
          onChange={(v) => mut((x) => void (x.regionalizedPrivateEndpoints = v))}
          label="Regionalized private endpoints (multi-region sharded)"
          hint="Required when a multi-region sharded/global cluster is reached through private endpoints in several regions. Connection strings become region-specific."
        />
      </Section>
      <Section title="Atlas network containers (peering CIDRs)" defaultOpen={p.atlasCidrs.length > 0 || p.connections.some((c) => c.type === 'PEERING')}>
        <Note>Peering needs a non-overlapping Atlas CIDR per provider (per region for AWS/Azure, one global VPC per project for GCP). Defaults: AWS 192.168.248.0/21, GCP 192.168.0.0/18, Azure 192.168.248.0/21.</Note>
        {p.atlasCidrs.map((b, i) => (
          <div key={b.id} className="inline-row">
            <Select<Provider> value={b.provider} onChange={(v) => mut((x) => void ((x.atlasCidrs[i].provider = v), (x.atlasCidrs[i].region = v === 'GCP' ? '' : regionsFor(v)[0].atlas)))} options={PROVIDERS.map((pp) => ({ value: pp.id, label: pp.label }))} />
            {b.provider !== 'GCP' && (
              <Select value={b.region} onChange={(v) => mut((x) => void (x.atlasCidrs[i].region = v))} options={regionsFor(b.provider).map((r) => ({ value: r.atlas, label: r.native, group: r.geo }))} />
            )}
            <input type="text" value={b.cidr} onChange={(e) => mut((x) => void (x.atlasCidrs[i].cidr = e.target.value))} />
            <button className="icon-btn" onClick={() => mut((x) => void x.atlasCidrs.splice(i, 1))}>
              ✕
            </button>
          </div>
        ))}
        <Btn
          small
          onClick={() => {
            const r = clusterRegions[0];
            const prov = r?.provider ?? 'AWS';
            mut((x) => void x.atlasCidrs.push(newCidr(prov, prov === 'GCP' ? '' : (r?.region ?? 'US_EAST_1'), prov === 'GCP' ? '192.168.0.0/18' : '192.168.248.0/21')));
          }}
        >
          + Add Atlas CIDR
        </Btn>
      </Section>
      <Section title="IP access list" defaultOpen={p.ipAccessList.length > 0}>
        {p.ipAccessList.map((e, i) => (
          <div key={e.id} className="inline-row">
            <input type="text" value={e.cidr} placeholder="203.0.113.10/32" onChange={(ev) => mut((x) => void (x.ipAccessList[i].cidr = ev.target.value))} />
            <input type="text" value={e.comment} placeholder="comment" onChange={(ev) => mut((x) => void (x.ipAccessList[i].comment = ev.target.value))} />
            <button className="icon-btn" onClick={() => mut((x) => void x.ipAccessList.splice(i, 1))}>
              ✕
            </button>
          </div>
        ))}
        <Btn small onClick={() => mut((x) => void x.ipAccessList.push({ id: uid('ip'), cidr: '', comment: '' }))}>
          + Add entry
        </Btn>
      </Section>
    </div>
  );
}

export function SecurityEditor({ design, update, id }: { design: Design; update: Update; id: string }) {
  const p = design.projects.find((x) => x.id === id);
  const mut = useProjectMut(update, id);
  if (!p) return <Note>Project not found.</Note>;
  const s = p.security;
  return (
    <div className="editor">
      <div className="editor-title">
        <div>
          <div className="eyebrow">Security · {p.name}</div>
          <h3>Security controls</h3>
        </div>
      </div>
      <Section title="Database authentication">
        <div className="checks">
          {AUTH_METHODS.map((m) => (
            <Toggle
              key={m.id}
              label={m.label}
              checked={s.dbAuth.includes(m.id as AuthMethod)}
              onChange={(v) => mut((x) => void (x.security.dbAuth = v ? [...x.security.dbAuth, m.id as AuthMethod] : x.security.dbAuth.filter((a) => a !== m.id)))}
            />
          ))}
        </div>
        <Toggle checked={s.customRoles} onChange={(v) => mut((x) => void (x.security.customRoles = v))} label="Custom database roles (least privilege)" />
      </Section>
      <Section title="Encryption & audit">
        <Note>Always on in Atlas: TLS in transit, storage encryption at rest. Below are the optional customer-controlled layers.</Note>
        <Grid>
          <Toggle checked={s.encryptionAtRestCmk} onChange={(v) => mut((x) => void (x.security.encryptionAtRestCmk = v))} label="Encryption at rest with Customer Key Management" />
          {s.encryptionAtRestCmk && (
            <Field label="KMS provider">
              <Select
                value={s.cmkProvider}
                onChange={(v) => mut((x) => void (x.security.cmkProvider = v))}
                options={[{ value: '' as const, label: 'Select…' }, ...PROVIDERS.map((pp) => ({ value: pp.id as Provider | '', label: pp.id === 'AWS' ? 'AWS KMS' : pp.id === 'AZURE' ? 'Azure Key Vault' : 'Google Cloud KMS' }))]}
              />
            </Field>
          )}
          <Toggle checked={s.auditing} onChange={(v) => mut((x) => void (x.security.auditing = v))} label="Database auditing" />
          <Toggle checked={s.requireTls12} onChange={(v) => mut((x) => void (x.security.requireTls12 = v))} label="Minimum TLS 1.2" />
          <Toggle checked={s.privateEndpointOnly} onChange={(v) => mut((x) => void (x.security.privateEndpointOnly = v))} label="Policy: private connectivity only" />
        </Grid>
        <Field label="Notes" wide>
          <Text multiline value={s.notes} onChange={(v) => mut((x) => void (x.security.notes = v))} placeholder="Secrets manager, key rotation, Resource Policies, Atlas Admin API keys/service accounts…" />
        </Field>
      </Section>
    </div>
  );
}

export function ServicesEditor({ design, update, id }: { design: Design; update: Update; id: string }) {
  const p = design.projects.find((x) => x.id === id);
  const mut = useProjectMut(update, id);
  if (!p) return <Note>Project not found.</Note>;
  return (
    <div className="editor">
      <div className="editor-title">
        <div>
          <div className="eyebrow">Data services · {p.name}</div>
          <h3>Streams & Federation</h3>
        </div>
      </div>
      <Section title="Atlas Stream Processing">
        {p.streams.map((s, i) => (
          <div key={s.id} className="conn-card">
            <div className="conn-head">
              <input type="text" value={s.name} onChange={(e) => mut((x) => void (x.streams[i].name = e.target.value))} />
              <Select value={s.tier} onChange={(v) => mut((x) => void (x.streams[i].tier = v))} options={STREAM_TIERS} />
              <button className="icon-btn" onClick={() => mut((x) => void x.streams.splice(i, 1))}>
                ✕
              </button>
            </div>
            <div className="conn-body">
              <RegionPicker provider={s.provider} region={s.region} onChange={(pv, rg) => mut((x) => void ((x.streams[i].provider = pv), (x.streams[i].region = rg)))} />
            </div>
            <Grid>
              <Field label="Sources">
                <Text value={s.sources} onChange={(v) => mut((x) => void (x.streams[i].sources = v))} />
              </Field>
              <Field label="Sinks">
                <Text value={s.sinks} onChange={(v) => mut((x) => void (x.streams[i].sinks = v))} />
              </Field>
            </Grid>
          </div>
        ))}
        <Btn small onClick={() => mut((x) => void x.streams.push(newStream({ provider: x.clusters[0]?.regions[0]?.provider === 'GCP' ? 'AWS' : (x.clusters[0]?.regions[0]?.provider ?? 'AWS'), region: x.clusters[0]?.regions[0]?.provider === 'GCP' ? 'US_EAST_1' : (x.clusters[0]?.regions[0]?.region ?? 'US_EAST_1') })))}>
          + Add stream processing instance
        </Btn>
      </Section>
      <Section title="Atlas Data Federation">
        {p.federation.map((f, i) => (
          <div key={f.id} className="conn-card">
            <div className="conn-head">
              <input type="text" value={f.name} onChange={(e) => mut((x) => void (x.federation[i].name = e.target.value))} />
              <button className="icon-btn" onClick={() => mut((x) => void x.federation.splice(i, 1))}>
                ✕
              </button>
            </div>
            <div className="conn-body">
              <RegionPicker provider={f.provider} region={f.region} onChange={(pv, rg) => mut((x) => void ((x.federation[i].provider = pv), (x.federation[i].region = rg)))} />
            </div>
            <Field label="Sources" wide>
              <Text value={f.sources} onChange={(v) => mut((x) => void (x.federation[i].sources = v))} />
            </Field>
          </div>
        ))}
        <Btn small onClick={() => mut((x) => void x.federation.push(newFederation({ provider: x.clusters[0]?.regions[0]?.provider ?? 'AWS', region: x.clusters[0]?.regions[0]?.region ?? 'US_EAST_1' })))}>
          + Add federated database
        </Btn>
      </Section>
    </div>
  );
}
