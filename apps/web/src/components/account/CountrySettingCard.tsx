"use client";

import { useActionState } from "react";
import { updateCountry, type ActionState } from "@/lib/actions/account";
import { COUNTRY_OPTIONS } from "@/lib/currency";

export function CountrySettingCard({ country }: { country: string | null }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(updateCountry, undefined);

  return (
    <div className="card">
      <div className="card-header">
        <h3>Regional Settings</h3>
      </div>
      <form action={formAction}>
        {state?.error && <div className="auth-error">{state.error}</div>}
        {state?.success && (
          <div className="badge badge-success mb-16" style={{ display: "flex" }}>
            {state.success}
          </div>
        )}
        <div className="field">
          <label htmlFor="country">Country</label>
          <select id="country" name="country" defaultValue={country ?? "IN"}>
            {COUNTRY_OPTIONS.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </select>
          <div className="hint">All amounts are shown converted to this country&apos;s currency.</div>
        </div>
        <button className="btn btn-secondary" type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
      </form>
    </div>
  );
}
