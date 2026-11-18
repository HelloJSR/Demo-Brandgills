// Shapes handed from the My Team page (server) to its client board, plus a
// tiny display helper they share.

export type AgentStatus = "active" | "invited" | "inactive";

export interface TeamSaleRow {
  id: string;
  customer: string;
  item: string;
  /** Stored in INR, formatted for the viewer's country. */
  amount: number;
  date: string;
  /** Formatted on the server, so server and browser render the same text. */
  dateLabel: string;
  status: string;
}

export interface TeamAgent {
  id: string;
  name: string;
  code: string | null;
  /** The viewer's id for their direct recruits. */
  sponsorId: string;
  depth: number;
  joined: string;
  joinedLabel: string;
  status: AgentStatus;
  email: string | null;
  phone: string | null;
  photo: string | null;
  city: string | null;
  territory: string | null;
  engagement: string | null;
  /** Their effective commission rate (their own, or the standard rate). */
  commissionPct: number;
  month: number;
  total: number;
  target: number | null;
  /** Last 6 months of live sales, oldest first. */
  history: number[];
  sales: TeamSaleRow[];
  /** Team overrides the viewer earned on this agent's sales. */
  earnedFrom: number;
  loginSentLabel: string | null;
}

export interface TeamViewer {
  id: string;
  name: string;
  code: string | null;
  link: string | null;
  commissionPct: number;
  country: string | null;
}

/** The person the viewer reports to. Only how to reach them is handed over. */
export interface TeamSponsor {
  id: string;
  name: string;
  code: string | null;
  email: string | null;
  phone: string | null;
  /** "City, Country" (or just the country). */
  location: string | null;
  photo?: string | null;
  joinedLabel?: string | null;
  territory?: string | null;
  engagement?: string | null;
}

export const initials = (name: string) =>
  name
    .split(" ")
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
