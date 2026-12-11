import { PERSON_RESULT, type DetailPerson, type SummaryChannel } from "@/lib/campaigns-summary/types";

// A campaign's people as a CSV file the browser downloads (Excel opens it, accents included).

const pad = (n: number) => String(n).padStart(2, "0");
const at = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export function downloadPeopleCsv(name: string, channel: SummaryChannel, people: DetailPerson[], suffix = "report") {
  const email = channel === "email";
  const rows: string[][] = [
    ["Name", email ? "Email" : "Phone", "Result", "Sent", "Delivered", email ? "Opened" : "Read", email ? "Clicked" : "Replied", "Error"],
    ...people.map((x) => [x.name ?? "", x.contact, PERSON_RESULT[x.result].label, at(x.sentAt), at(x.deliveredAt), at(x.seenAt), at(x.clickedAt), x.error ?? ""]),
  ];
  const text = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([`\uFEFF${text}`], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name.replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || "campaign"}-${suffix}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
