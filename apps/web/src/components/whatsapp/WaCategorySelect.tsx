"use client";

import { useState } from "react";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { WA_BUSINESS_CATEGORIES } from "@/lib/whatsapp/types";

const OPTIONS = [{ value: "", label: "Select a category" }, ...WA_BUSINESS_CATEGORIES.map((c) => ({ value: c, label: c }))];

/** Business category in the site's own dropdown (not the browser's), posted with the form as `name`. */
export function WaCategorySelect({ name, defaultValue = "" }: { name: string; defaultValue?: string }) {
  const [value, setValue] = useState(defaultValue);
  return (
    <>
      <CustomSelect value={value} onChange={setValue} options={OPTIONS} ariaLabel="Business category" />
      <input type="hidden" name={name} value={value} />
    </>
  );
}
