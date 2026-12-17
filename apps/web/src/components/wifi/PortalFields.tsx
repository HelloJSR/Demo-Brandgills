"use client";

import type { WifiField } from "@/lib/wifi/types";
import { PIcon } from "@/components/wifi/PortalHero";
import { mobilePlaceholderForDial } from "@/lib/phone";

const FIELD_ICON: Record<string, string> = {
  name: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  email: "M3 5h18v14H3zM3 7l9 6 9-6",
  birthday: "M20 21V11a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v10M2 21h20M7 9V6M12 9V5M17 9V6M4 15c2 1.5 4 1.5 6 0s4-1.5 6 0 3 1 4 .5",
  number: "M4 9h16M4 15h16M10 3 8 21M16 3l-2 18",
  date: "M3 4h18v18H3zM16 2v4M8 2v4M3 10h18",
  text: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z",
};

// The guest form fields, used by the real login page and by the live preview
// on the brand's "WiFi login page" screen.

export type PortalValues = Record<string, string | string[]>;

export function PortalFields({
  fields,
  dial,
  values,
  onChange,
  preview = false,
  errorField,
}: {
  fields: WifiField[];
  dial: string;
  values: PortalValues;
  onChange?: (id: string, value: string | string[]) => void;
  preview?: boolean;
  errorField?: string;
}) {
  const set = (id: string, v: string | string[]) => onChange?.(id, v);
  const str = (id: string) => (typeof values[id] === "string" ? (values[id] as string) : "");
  const arr = (id: string) => (Array.isArray(values[id]) ? (values[id] as string[]) : []);

  return (
    <>
      {fields
        .filter((f) => f.mode !== "Off")
        .map((f) => {
          const id = `wpf_${f.id}`;
          const bad = errorField === f.id;
          const opt = f.mode === "Optional" && f.id !== "mobile" ? <i> (optional)</i> : null;
          const label = (
            <label htmlFor={id}>
              {f.label}
              {opt}
            </label>
          );
          const common = { id, disabled: preview, "aria-invalid": bad || undefined };
          let input: React.ReactNode = null;
          if (f.type === "phone") {
            input = (
              <div className={`wp-in wp-phone${bad ? " bad" : ""}`}>
                {dial && <span>{dial}</span>}
                <input {...common} type="tel" inputMode="tel" autoComplete="tel-national" placeholder={mobilePlaceholderForDial(dial)} value={str(f.id)} onChange={(e) => set(f.id, e.target.value)} />
              </div>
            );
          } else if (f.type === "long") {
            input = <textarea {...common} className={bad ? "bad" : ""} placeholder="Your answer" value={str(f.id)} onChange={(e) => set(f.id, e.target.value)} maxLength={500} />;
          } else if (f.type === "dropdown") {
            input = (
              <select {...common} className={bad ? "bad" : ""} value={str(f.id)} onChange={(e) => set(f.id, e.target.value)}>
                <option value="">Choose</option>
                {(f.options ?? []).map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            );
          } else if (f.type === "choice" || f.type === "checks") {
            const multi = f.type === "checks";
            return (
              <fieldset className={`wp-f${bad ? " bad" : ""}`} key={f.id}>
                <legend>
                  {f.label}
                  {opt}
                </legend>
                <div className="wp-choice">
                  {(f.options ?? []).map((o) => {
                    const on = multi ? arr(f.id).includes(o) : str(f.id) === o;
                    return (
                      <label key={o} className={on ? "on" : ""}>
                        <input
                          type={multi ? "checkbox" : "radio"}
                          name={id}
                          disabled={preview}
                          checked={on}
                          onChange={() => (multi ? set(f.id, on ? arr(f.id).filter((x) => x !== o) : [...arr(f.id), o]) : set(f.id, o))}
                        />
                        {on && <PIcon d="M20 6 9 17l-5-5" size={13} />}
                        {o}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            );
          } else if (f.type === "yesno") {
            return (
              <fieldset className={`wp-f${bad ? " bad" : ""}`} key={f.id}>
                <legend>
                  {f.label}
                  {opt}
                </legend>
                <div className="wp-yn">
                  {["Yes", "No"].map((o) => (
                    <button type="button" key={o} disabled={preview} className={str(f.id) === o ? "on" : ""} aria-pressed={str(f.id) === o} onClick={() => set(f.id, o)}>
                      {o}
                    </button>
                  ))}
                </div>
              </fieldset>
            );
          } else {
            const extra =
              f.id === "name"
                ? { autoComplete: "name", placeholder: "Your name" }
                : f.id === "email"
                  ? { autoComplete: "email", placeholder: "you@email.com", type: "email", inputMode: "email" as const }
                  : f.id === "birthday"
                    ? { autoComplete: "bday", placeholder: "Day / month, e.g. 16/11", inputMode: "numeric" as const }
                    : f.type === "number"
                      ? { inputMode: "decimal" as const, placeholder: "0" }
                      : f.type === "date"
                        ? { type: "date" }
                        : { placeholder: "Your answer" };
            input = (
              <div className="wp-in has-ic">
                <PIcon d={FIELD_ICON[f.id] ?? (f.type === "number" ? FIELD_ICON.number : f.type === "date" ? FIELD_ICON.date : FIELD_ICON.text)} size={17} />
                <input type="text" {...common} className={bad ? "bad" : ""} {...extra} value={str(f.id)} onChange={(e) => set(f.id, e.target.value)} maxLength={120} />
              </div>
            );
          }
          return (
            <div className="wp-f" key={f.id}>
              {label}
              {input}
            </div>
          );
        })}
    </>
  );
}
