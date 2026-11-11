import type { ReactElement, ReactNode } from "react";
import { STANDARD_AGREEMENT, type AgreementTemplate } from "@brandgills/shared";
import { fillAgreementText } from "@/lib/agreement-template";

// The agreement as a real, text-based PDF (selectable, searchable, sharp at
// any zoom) built in the browser with @react-pdf/renderer. AgreementDetailView
// shows this exact file in PdfViewer and downloads the same bytes, so what the
// user reads is what they save. Loaded lazily — the renderer is ~1 MB.

export interface AgreementPdfSigner {
  label: string;
  name: string;
  state: "signed" | "pending" | "declined";
  /** Pre-formatted, e.g. "15 Sept 2026, 10:42". */
  signedAt: string | null;
  signatureUrl: string | null;
}

export interface AgreementPdfData {
  /** Registered company printed under the logo. */
  company?: string;
  /** No fee: the creator gets a product or service. */
  barter?: boolean;
  contractId: string;
  campaignTitle: string;
  brandName: string;
  creatorName: string;
  createdAt: string;
  effectivePeriod: string;
  amount: string;
  statusLabel: string;
  scopeOfWork: string | null;
  campaignDescription: string | null;
  deliverablesText: string | null;
  paymentTerms: string | null;
  usageRights: string | null;
  additionalTerms: string | null;
  signers: AgreementPdfSigner[];
  /** Registered names and licence / permit numbers of both parties. */
  legal?: { brandName: string; brandLicense: string | null; creatorName: string; creatorPermit: string | null };
  /** Admin → Agreement Templates: sections in order, heading and footer. */
  layout?: AgreementTemplate;
  /** Pre-formatted deadline for the {deadline} auto-fill word. */
  deadline?: string | null;
}

/** The template sections this agreement prints (an empty "Additional terms" is left out). */
function printedSections(d: Pick<AgreementPdfData, "additionalTerms" | "layout">) {
  return (d.layout ?? STANDARD_AGREEMENT).sections.filter((s) => s.key !== "additional" || !!d.additionalTerms?.trim());
}

/** Section headings, in order — PdfViewer builds its outline from these. */
export function agreementSections(d: Pick<AgreementPdfData, "additionalTerms" | "layout">): string[] {
  return ["Parties & Legal Details", ...printedSections(d).map((s) => s.title), "Electronic Signatures"];
}

// The built-in PDF fonts only cover WinAnsi (Latin-1 + a few typographic
// marks). Map the rupee sign, drop anything else they can't draw (emoji,
// non-Latin scripts) rather than printing garbage glyphs.
const WIN_ANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
function pdfText(s: string): string {
  return s
    .replace(/₹\s?/g, "INR ")
    .replace(/[ ]/g, " ")
    .replace(/[^\n\t\x20-\x7E¡-ÿ]/g, (c) => (WIN_ANSI_EXTRA.includes(c) ? c : ""));
}

async function toDataUrl(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(typeof r.result === "string" ? r.result : null);
      r.onerror = () => resolve(null);
      r.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function buildAgreementPdf(data: AgreementPdfData): Promise<Blob> {
  const { Document, Page, View, Text, Image, StyleSheet, Font, pdf } = await import("@react-pdf/renderer");
  // Contracts read better unhyphenated.
  Font.registerHyphenationCallback((word) => [word]);
  const logo = await toDataUrl("/brand/logo-dark-text.png");

  // Signature URLs are short-lived signed URLs; inline them so a slow or
  // expired fetch drops just the image instead of failing the whole PDF.
  const signatures = await Promise.all(data.signers.map((s) => (s.state === "signed" ? toDataUrl(s.signatureUrl) : Promise.resolve(null))));

  const GOLD = "#A97A0C";
  const INK = "#1B1B1F";
  const MUTED = "#6B6B70";
  const LINE = "#E3E1DA";

  const st = StyleSheet.create({
    page: { paddingTop: 54, paddingBottom: 64, paddingHorizontal: 56, fontFamily: "Times-Roman", fontSize: 11, color: INK, lineHeight: 1.5 },
    runHead: { position: "absolute", top: 24, left: 56, right: 56, flexDirection: "row", justifyContent: "space-between", fontFamily: "Helvetica", fontSize: 7.5, color: MUTED },
    // top, not bottom: react-pdf drops bottom-anchored fixed nodes on padded pages. A4 is 842pt tall.
    foot: { position: "absolute", top: 798, left: 56, right: 56, flexDirection: "row", justifyContent: "space-between", borderTopWidth: 0.5, borderTopColor: LINE, paddingTop: 6, fontFamily: "Helvetica", fontSize: 7.5, color: MUTED },
    brand: { fontFamily: "Helvetica-Bold", fontSize: 8, color: GOLD, textAlign: "center", marginBottom: 8 },
    logo: { width: 134, height: 20, alignSelf: "center", marginBottom: 6, objectFit: "contain" },
    company: { fontFamily: "Helvetica", fontSize: 7.5, color: MUTED, textAlign: "center", marginBottom: 10 },
    title: { fontFamily: "Times-Bold", fontSize: 22, lineHeight: 1.2, textAlign: "center", marginBottom: 6 },
    subtitle: { fontSize: 11, textAlign: "center", color: MUTED },
    refLabel: { fontFamily: "Helvetica", fontSize: 7.5, color: MUTED, textAlign: "center", marginTop: 10 },
    ref: { fontFamily: "Helvetica-Bold", fontSize: 10, color: GOLD, textAlign: "center" },
    facts: { flexDirection: "row", marginTop: 18, marginBottom: 6, borderWidth: 0.5, borderColor: LINE, borderRadius: 4 },
    fact: { flex: 1, paddingVertical: 8, paddingHorizontal: 10, borderRightWidth: 0.5, borderRightColor: LINE },
    factLast: { flex: 1, paddingVertical: 8, paddingHorizontal: 10 },
    factLabel: { fontFamily: "Helvetica", fontSize: 6.5, color: MUTED, textTransform: "uppercase", marginBottom: 2 },
    factValue: { fontFamily: "Times-Bold", fontSize: 10 },
    rule: { borderBottomWidth: 1, borderBottomColor: LINE, marginTop: 14, marginBottom: 4 },
    section: { flexDirection: "row", paddingVertical: 14, borderBottomWidth: 0.5, borderBottomColor: LINE },
    num: { width: 34, fontFamily: "Helvetica-Bold", fontSize: 10, color: GOLD, paddingTop: 2 },
    body: { flex: 1 },
    h: { fontFamily: "Times-Bold", fontSize: 12.5, letterSpacing: 0.6, textTransform: "uppercase", marginBottom: 6 },
    tag: { fontFamily: "Helvetica", fontSize: 7.5, color: MUTED, marginBottom: 6 },
    p: { marginBottom: 6, textAlign: "justify" },
    b: { fontFamily: "Times-Bold" },
    signers: { flexDirection: "row", marginTop: 4 },
    signer: { flex: 1, borderWidth: 0.5, borderColor: LINE, borderRadius: 4, padding: 12, marginRight: 10, minHeight: 120 },
    signerLast: { flex: 1, borderWidth: 0.5, borderColor: LINE, borderRadius: 4, padding: 12, minHeight: 120 },
    signerLabel: { fontFamily: "Helvetica", fontSize: 7, color: MUTED, textTransform: "uppercase" },
    signerName: { fontFamily: "Times-Bold", fontSize: 12, marginTop: 2, marginBottom: 6 },
    sigBox: { height: 46, borderBottomWidth: 0.5, borderBottomColor: INK, justifyContent: "flex-end", marginBottom: 6 },
    sigImg: { height: 42, objectFit: "contain", objectPositionX: 0 },
    statusOk: { fontFamily: "Helvetica", fontSize: 8, color: "#1E7A52" },
    statusPending: { fontFamily: "Helvetica", fontSize: 8, color: MUTED },
    statusDeclined: { fontFamily: "Helvetica", fontSize: 8, color: "#B4382C" },
  });

  const sections = agreementSections(data);
  const n = (title: string) => String(sections.indexOf(title) + 1).padStart(2, "0");
  const layout = data.layout ?? STANDARD_AGREEMENT;
  const fill = (s: string) => fillAgreementText(s, { brand: data.brandName, creator: data.creatorName, campaign: data.campaignTitle, amount: data.amount, deadline: data.deadline ?? null });
  const paras = (s: string | null | undefined) =>
    pdfText(s ?? "")
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);

  const Section = ({ title, tag, children }: { title: string; tag?: string; children: ReactNode }) => (
    <View style={st.section} wrap={false} minPresenceAhead={60}>
      <Text style={st.num}>{n(title)}</Text>
      <View style={st.body}>
        <Text style={st.h}>{pdfText(title)}</Text>
        {tag && <Text style={st.tag}>{pdfText(tag)}</Text>}
        {children}
      </View>
    </View>
  );
  // Long sections may need to break across pages — only short ones stay whole.
  const FlowSection = ({ title, tag, children }: { title: string; tag?: string; children: ReactNode }) => (
    <View style={st.section} minPresenceAhead={60}>
      <Text style={st.num}>{n(title)}</Text>
      <View style={st.body}>
        <Text style={st.h} minPresenceAhead={40}>
          {pdfText(title)}
        </Text>
        {tag && <Text style={st.tag}>{pdfText(tag)}</Text>}
        {children}
      </View>
    </View>
  );

  const P = ({ children }: { children: string }) => <Text style={st.p}>{children}</Text>;

  const doc: ReactElement = (
    <Document title={`Agreement ${data.contractId}`} author="BrandGills" subject={pdfText(data.campaignTitle)} creator="BrandGills" producer="BrandGills">
      <Page size="A4" style={st.page}>
        <View style={st.runHead} fixed>
          <Text>{pdfText(`BrandGills · ${layout.title}`)}</Text>
          <Text>{data.contractId}</Text>
        </View>
        <View style={st.foot} fixed>
          <Text>{pdfText(`Agreement created ${data.createdAt} · ${data.company ?? "BrandGills Ventures F.Z.E."} · brandgills.ai`)}</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>

        {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image, not an HTML <img> */}
        {logo ? <Image src={logo} style={st.logo} /> : <Text style={st.brand}>BRANDGILLS AI</Text>}
        <Text style={st.company}>{pdfText(data.company ?? "BrandGills Ventures F.Z.E.")}</Text>
        <Text style={st.title}>{pdfText(layout.title)}</Text>
        <Text style={st.subtitle}>{pdfText(data.campaignTitle)}</Text>
        <Text style={st.refLabel}>Agreement Reference</Text>
        <Text style={st.ref}>{data.contractId}</Text>

        <View style={st.facts}>
          {(
            [
              ["Parties", `${data.brandName} × ${data.creatorName}`],
              ["Contract value", data.amount],
              ["Effective period", data.effectivePeriod],
              ["Status", data.statusLabel],
            ] as const
          ).map(([label, value], i, all) => (
            <View key={label} style={i === all.length - 1 ? st.factLast : st.fact}>
              <Text style={st.factLabel}>{label}</Text>
              <Text style={st.factValue}>{pdfText(value)}</Text>
            </View>
          ))}
        </View>
        <View style={st.rule} />

        <Section title="Parties & Legal Details" tag="From each party's verified profile and documents">
          <P>{`Brand: ${data.legal?.brandName ?? data.brandName}${data.legal?.brandLicense ? ` · ${data.legal.brandLicense}` : " · Licence number not provided"}`}</P>
          <P>{`Creator: ${data.legal?.creatorName ?? data.creatorName}${data.legal?.creatorPermit ? ` · ${data.legal.creatorPermit}` : " · Influencer permit number not provided"}`}</P>
        </Section>

        {printedSections(data).map((s) => {
          if (s.key === "scope")
            return (
              <FlowSection key={s.id} title={s.title}>
                {[...paras(data.scopeOfWork), ...paras(data.campaignDescription)].map((p, i) => (
                  <P key={i}>{p}</P>
                ))}
              </FlowSection>
            );
          if (s.key === "deliverables")
            return (
              <Section key={s.id} title={s.title}>
                <P>{paras(data.deliverablesText).join("\n") || "Deliverables to be confirmed between both parties."}</P>
              </Section>
            );
          if (s.key === "payment")
            return (
              <Section key={s.id} title={s.title}>
                {data.barter ? <P>Barter: no money changes hands under this agreement.</P> : paras(fill(s.text)).map((p, i) => <P key={`l${i}`}>{p}</P>)}
                {paras(data.paymentTerms).map((p, i) => (
                  <P key={i}>{p}</P>
                ))}
              </Section>
            );
          if (s.key === "usage")
            return (
              <Section key={s.id} title={s.title}>
                <P>{paras(data.usageRights).join("\n") || "Usage rights to be confirmed between both parties before content goes live."}</P>
              </Section>
            );
          if (s.key === "additional")
            return (
              <FlowSection key={s.id} title={s.title} tag={s.brand_edit ? `Added by ${data.brandName}` : undefined}>
                {paras(data.additionalTerms).map((p, i) => (
                  <P key={i}>{p}</P>
                ))}
              </FlowSection>
            );
          return (
            <FlowSection key={s.id} title={s.title} tag={s.brand_edit ? undefined : "BrandGills standard terms · fixed for every agreement"}>
              {paras(fill(s.text)).map((p, i) => (
                <P key={i}>{p}</P>
              ))}
            </FlowSection>
          );
        })}

        <Section title="Electronic Signatures">
          <View style={st.signers}>
            {data.signers.map((s, i) => (
              <View key={s.label} style={i === data.signers.length - 1 ? st.signerLast : st.signer}>
                <Text style={st.signerLabel}>{s.label}</Text>
                <Text style={st.signerName}>{pdfText(s.name)}</Text>
                <View style={st.sigBox}>
                  {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image, not an HTML <img> */}
                  {signatures[i] && <Image src={signatures[i]!} style={st.sigImg} />}
                </View>
                {s.state === "signed" ? (
                  <Text style={st.statusOk}>Signed electronically{s.signedAt ? ` · ${pdfText(s.signedAt)}` : ""}</Text>
                ) : s.state === "declined" ? (
                  <Text style={st.statusDeclined}>Declined</Text>
                ) : (
                  <Text style={st.statusPending}>Awaiting signature</Text>
                )}
              </View>
            ))}
          </View>
        </Section>
        {layout.footer && <Text style={st.p}>{pdfText(fill(layout.footer))}</Text>}
      </Page>
    </Document>
  );

  return pdf(doc as Parameters<typeof pdf>[0]).toBlob();
}
