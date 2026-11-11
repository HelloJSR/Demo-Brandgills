"use client";

import { useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { COUNTRY_OPTIONS } from "@/lib/currency";
import { STATES_BY_COUNTRY, countryName } from "@/lib/geo-regions";
import { FRANCHISE_LABEL, type FranchiseKind } from "@brandgills/shared";

/** Someone who already holds a franchise area (to warn before it moves to this member). */
export interface FranchiseHolder {
  profileId: string;
  name: string;
  kind: FranchiseKind;
  country: string;
  state: string | null;
  pct: number;
}

type Role = "member" | FranchiseKind;

const ROLES: { id: Role; title: string; sub: string }[] = [
  { id: "member", title: "Sales member", sub: "Only their own commission." },
  { id: "state", title: "State Franchise Partner", sub: "Plus a % on all sales in one state." },
  { id: "country", title: "Country Franchise Partner", sub: "Plus a % on all sales in one country." },
];

/**
 * The Role section of the sales member forms: Sales member (as today), State Franchise
 * Partner or Country Franchise Partner, with the area and the franchise %. Their own
 * commission is a separate field and doesn't change. Read by parseFranchiseForm.
 */
export function FranchiseRoleFields({
  selfId,
  role: initialRole,
  country: initialCountry,
  state: initialState,
  pct: initialPct,
  holders,
  members,
  hideMember,
  lockRole,
}: {
  /** The member being edited (their own sales don't count toward their area). */
  selfId?: string | null;
  role?: FranchiseKind | null;
  country?: string | null;
  state?: string | null;
  pct?: number | null;
  holders: FranchiseHolder[];
  /** Where every sales member is based, to count who the area covers. */
  members: { id: string; country: string | null; state: string | null }[];
  /** On the Franchise Partners pages the role is always a partner. */
  hideMember?: boolean;
  /** The page already decides State or Country — show only the area and the %. */
  lockRole?: boolean;
}) {
  const [role, setRole] = useState<Role>(initialRole ?? (hideMember ? "state" : "member"));
  const [country, setCountry] = useState(initialCountry ?? "");
  const [state, setState] = useState(initialState ?? "");
  const [pct, setPct] = useState(initialPct != null ? String(initialPct) : "");

  const isPartner = role !== "member";
  const states = country ? (STATES_BY_COUNTRY[country] ?? []) : [];
  // A State partner needs a country that has a state list (the same list member locations use).
  const stateCountries = COUNTRY_OPTIONS.filter((c) => (STATES_BY_COUNTRY[c.code] ?? []).length > 0);
  const countries = role === "state" ? stateCountries : COUNTRY_OPTIONS;
  const areaReady = isPartner && !!country && (role === "country" || !!state);
  const area = role === "state" ? `${state}, ${countryName(country)}` : countryName(country);
  const covered = areaReady ? members.filter((m) => m.id !== selfId && m.country === country && (role === "country" || m.state === state)).length : 0;
  const holder = areaReady ? holders.find((h) => h.profileId !== selfId && h.kind === role && h.country === country && (role === "country" || h.state === state)) : undefined;
  const pctNum = Number(pct);

  const pick = (next: Role) => {
    setRole(next);
    if (next === "state" && country && !(STATES_BY_COUNTRY[country] ?? []).length) setCountry("");
    if (next !== "state") setState("");
  };

  return (
    <div className="fr-role-fields">
      <input type="hidden" name="franchise_role" value={role} />
      {!lockRole && (
      <div className="fr-roles" role="radiogroup" aria-label="Role">
        {ROLES.filter((r) => !hideMember || r.id !== "member").map((r) => (
          <button type="button" key={r.id} role="radio" aria-checked={role === r.id} className={`fr-role${role === r.id ? " is-on" : ""}`} onClick={() => pick(r.id)}>
            <b>{r.title}</b>
            <span>{r.sub}</span>
          </button>
        ))}
      </div>
      )}

      {isPartner && (
        <>
          <div className="adm-fields-2">
            <div className="field">
              <label htmlFor="franchise_country">{role === "state" ? "Country" : "Country they cover"}</label>
              <select
                id="franchise_country"
                name="franchise_country"
                value={country}
                required
                onChange={(e) => {
                  setCountry(e.target.value);
                  setState("");
                }}
              >
                <option value="">Choose…</option>
                {countries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            {role === "state" ? (
              <div className="field">
                <label htmlFor="franchise_state">State they cover</label>
                <select id="franchise_state" name="franchise_state" value={state} required disabled={!country} onChange={(e) => setState(e.target.value)}>
                  <option value="">{country ? "Choose…" : "Pick a country first"}</option>
                  {states.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div />
            )}
          </div>
          <div className="field" style={{ maxWidth: 240 }}>
            <label htmlFor="franchise_pct">Franchise commission %</label>
            <input id="franchise_pct" name="franchise_pct" type="number" min="0.01" max="100" step="0.01" required value={pct} onChange={(e) => setPct(e.target.value)} placeholder={role === "state" ? "e.g. 2" : "e.g. 1"} />
            <div className="hint">You can change this % any time. It applies to sales from now on.</div>
          </div>
          {areaReady && (
            <div className="fr-preview">
              <span className="fr-preview-ic">
                <Icon name={role === "state" ? "flag" : "globe"} size={16} />
              </span>
              <div>
                <b>
                  Earns {pctNum > 0 ? `${pctNum}%` : "—%"} on every sale by the {covered} other sales member{covered === 1 ? "" : "s"} in {area}
                </b>
                <span>On top of their own commission, which stays as it is. Paid through Sales Payouts like any commission.</span>
              </div>
            </div>
          )}
          {holder && (
            <div className="alert-banner fr-warn">
              <Icon name="warning" size={15} />
              <span>
                {area} already has a {FRANCHISE_LABEL[holder.kind]} — {holder.name} ({holder.pct}%). Saving moves the role here; {holder.name} stays a sales member and keeps what they earned.
              </span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
