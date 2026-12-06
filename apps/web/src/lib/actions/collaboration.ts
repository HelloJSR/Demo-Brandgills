"use server";

import { revalidatePath } from "next/cache";
import { CREATOR_REQUESTS_LINK } from "@/lib/notification-links";
import { contactDetailsError, hideIdentity } from "@/lib/creator-privacy";
import { summarizeContentRequirements } from "@/lib/chat-data";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyAdmins, notifyProfile } from "@/lib/notify";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { findCreatorByUsername, findPublicCreatorById } from "@/lib/collaboration-data";
import { buildCampaignBrief, CAMPAIGN_BRIEF_SELECT } from "@/lib/chat-data";
import { followerTierLabels } from "@/lib/follower-tiers";
import { getFollowerTiers } from "@/lib/follower-tiers-server";
import { MIN_CHARGE_INR, fmtCurrencyLocalized, inrToLocal, localToInr } from "@/lib/currency";
import { fmtForProfile } from "@/lib/profile-currency";
import { DELIVERABLE_BUCKET, MAX_DELIVERABLE_FILES, parseAttachments, parseDeliverableTypes, type DeliverableAttachment } from "@/lib/deliverables";
import { CAMPAIGN_CONTENT_FORMATS, CONTENT_FORMAT_FIELDS, accessCost, type Profile } from "@brandgills/shared";
import { brandFeePctFor, getPlatformSettings, platformFeeFor } from "@/lib/platform-settings";
import { refundBrandFee, settleBrandFee } from "@/lib/brand-fee";
import { gateActionFeature } from "@/lib/features";
import { checkPlanLimit } from "@/lib/plan-limits";
import { getAccessRule } from "@/lib/access";
import { isCreatorHiddenFromBrands } from "@/lib/creator-visibility";
import { loadAgreementLayout } from "@/lib/agreement-layout";
import { fillAgreementText } from "@/lib/agreement-template";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { fmtDate } from "@/lib/format";
import { setupPending } from "@/lib/setup-pending";

/** `topUpLocal`: too little in the wallet; pay this much (the user's own currency) to carry on. */
export type ActionState = { error?: string; success?: string; topUpLocal?: number } | undefined;

function revalidateCollab(id?: string) {
  revalidatePath("/creator/collaborations");
  revalidatePath("/creator/agreements");
  revalidatePath("/creator/wallet");
  revalidatePath("/brand/collaborations");
  revalidatePath("/brand/wallet");
  revalidatePath("/brand/dashboard");
  revalidatePath("/creator/dashboard");
  revalidatePath("/creator/chat");
  revalidatePath("/brand/chat");
  if (id) {
    revalidatePath(`/creator/collaborations/${id}`);
    revalidatePath(`/brand/collaborations/${id}`);
    revalidatePath(`/creator/chat/${id}`);
    revalidatePath(`/brand/chat/${id}`);
  }
}

// notifications RLS only allows a row's own owner to insert it — every call
// here targets the OTHER party (the caller notifying them), which can never
// satisfy that check, so this has to run on the service-role client.
async function notify(profileId: string, category: string, title: string, sub: string, linkRoute: string) {
  await notifyProfile(profileId, { category, title, sub, link: linkRoute });
}

// -----------------------------------------------------------------------
// Brand: invite a creator into a new collaboration. Spends credits the
// first time this brand works with this creator (see creator_unlocks).
// -----------------------------------------------------------------------
export async function createCollaboration(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand" && profile.account_type !== "agency") return { error: "Only brands can start a collaboration." };
  const supabase = await createClient();

  const creatorUsername = String(formData.get("creator_username") ?? "").trim().replace(/^@/, "");
  // Sent from a creator's card: the brand may not know the username until this offer unlocks them.
  const creatorIdFromCard = String(formData.get("creator_id") ?? "").trim();
  const platform = String(formData.get("platform") ?? "").trim();
  const amountRaw = String(formData.get("amount") ?? "").trim();
  const deadlineRaw = String(formData.get("deadline") ?? "").trim();

  // Content formats + their per-format fields (duration, count, etc.) are
  // collected structurally in the form, same pattern as createCampaign, then
  // composed here into the readable deliverables_text the agreement stores.
  const contentFormats = formData
    .getAll("content_formats")
    .map(String)
    .filter((f) => CAMPAIGN_CONTENT_FORMATS.includes(f as (typeof CAMPAIGN_CONTENT_FORMATS)[number]));
  const deliverablesNotes = String(formData.get("deliverables_notes") ?? "").trim();
  const formatSummaries = contentFormats.map((format) => {
    const fields = CONTENT_FORMAT_FIELDS[format as keyof typeof CONTENT_FORMAT_FIELDS] ?? [];
    const details = fields.map((f) => `${f.label}: ${formData.get(f.key) ?? f.defaultValue}`).join(", ");
    return details ? `${format} (${details})` : format;
  });
  const deliverablesText = [formatSummaries.join("; "), deliverablesNotes].filter(Boolean).join("\n\n");

  const paymentPreset = String(formData.get("payment_terms_preset") ?? "").trim();
  const paymentCustom = String(formData.get("payment_terms_custom") ?? "").trim();
  const paymentTerms = paymentPreset === "Custom" ? paymentCustom : paymentPreset;

  const usagePreset = String(formData.get("usage_rights_preset") ?? "").trim();
  const usageCustom = String(formData.get("usage_rights_custom") ?? "").trim();
  const usageRights = usagePreset === "Custom" ? usageCustom : usagePreset;

  const guidelines = String(formData.get("guidelines") ?? "").trim();
  const messageRaw = String(formData.get("message") ?? "").trim();
  const message = guidelines ? `${messageRaw}${messageRaw ? "\n\n" : ""}Content Guidelines:\n${guidelines}` : messageRaw;

  if (!creatorUsername && !creatorIdFromCard) return { error: "Enter the creator's username." };
  if (!platform) return { error: "Select a platform." };
  // Entered in the brand's own currency; stored in INR.
  const amount = localToInr(Number(amountRaw), profile.country);
  if (!amount || amount <= 0) return { error: "Enter a valid offer amount." };
  if (!deadlineRaw) return { error: "Choose a deadline." };
  if (deadlineRaw < new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)) return { error: "The deadline can't be in the past." };
  if (!deliverablesText) return { error: "Select at least one content format or add deliverable notes." };
  if (paymentPreset === "Custom" && !paymentCustom) return { error: "Describe your custom payment terms." };
  if (usagePreset === "Custom" && !usageCustom) return { error: "Describe the custom usage rights." };
  const inviteContactError = contactDetailsError({ Deliverables: deliverablesText, "Payment Terms": paymentTerms, "Content Usage Rights": usageRights });
  if (inviteContactError) return { error: inviteContactError };

  const creator = creatorIdFromCard ? await findPublicCreatorById(creatorIdFromCard) : await findCreatorByUsername(creatorUsername);
  if (!creator || (await isCreatorHiddenFromBrands(creator.id))) return { error: creatorIdFromCard ? "This creator isn't available." : `No creator found with username @${creatorUsername}.` };

  // Access Control: inviting a creator may be turned off or cost credits.
  const inviteGate = await gateActionFeature(profile.id, "brand.invite");
  if (!inviteGate.ok) return { error: inviteGate.error };

  const { data: existingUnlock } = await supabase
    .from("creator_unlocks")
    .select("brand_id")
    .eq("brand_id", profile.id)
    .eq("creator_id", creator.id)
    .maybeSingle();

  if (!existingUnlock) {
    const unlockLimit = await checkPlanLimit(profile.id, "rule.creator_profile");
    if (!unlockLimit.ok) return { error: unlockLimit.error };
    const unlockCost = accessCost(await getAccessRule("creator_profile", profile.id));
    if ((profile.credits ?? 0) < unlockCost) {
      return { error: `You need ${unlockCost} credits to start with a new creator — you have ${profile.credits ?? 0}. Top up from Wallet.` };
    }
    if (unlockCost > 0) {
      const { error: creditError } = await supabase.from("credit_transactions").insert({
        profile_id: profile.id,
        type: "unlock_creator",
        description: "Unlocked by sending an offer",
        amount: unlockCost,
        direction: "debit",
      });
      if (creditError) return { error: creditError.message };
    }
    await supabase.from("creator_unlocks").insert({ brand_id: profile.id, creator_id: creator.id });
  }

  const { data: collab, error: collabError } = await supabase
    .from("collaborations")
    .insert({
      brand_id: profile.id,
      creator_id: creator.id,
      stage: "invitation",
      amount,
      deadline: deadlineRaw || null,
      platform: platform || null,
    })
    .select("id")
    .single();
  if (collabError || !collab) return { error: collabError?.message ?? "Could not create the collaboration." };

  await supabase.from("agreements").insert({
    collaboration_id: collab.id,
    amount,
    status: "draft",
    deliverables_text: deliverablesText || null,
    payment_terms: paymentTerms || null,
    usage_rights: usageRights || null,
  });

  const { data: thread } = await supabase
    .from("chat_threads")
    .insert({ collaboration_id: collab.id, brand_id: profile.id, creator_id: creator.id })
    .select("id")
    .single();
  if (thread && message) {
    await supabase.from("chat_messages").insert({ thread_id: thread.id, sender_id: profile.id, type: "text", body: message });
  }

  await notify(
    creator.id,
    "collaboration",
    "New collaboration invitation",
    `${profile.business_name || profile.full_name || "A brand"} invited you to collaborate.`,
    CREATOR_REQUESTS_LINK,
  );

  revalidateCollab(collab.id);
  redirect(`/brand/collaborations/${collab.id}`);
}

// -----------------------------------------------------------------------
// Creator: accept or decline an invitation.
// -----------------------------------------------------------------------
export async function respondToInvitation(collaborationId: string, accept: boolean) {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const { data: collab } = await supabase
    .from("collaborations")
    .select("id, brand_id, creator_id, stage")
    .eq("id", collaborationId)
    .eq("creator_id", profile.id)
    .single();
  if (!collab || collab.stage !== "invitation") return;

  const nextStage = accept ? "agreement" : "declined";
  await supabase.from("collaborations").update({ stage: nextStage }).eq("id", collaborationId);

  // Stage changes don't reach an open chat; a message does, and it records the answer in the conversation.
  const { data: thread } = await supabase.from("chat_threads").select("id").eq("collaboration_id", collaborationId).maybeSingle();
  if (thread) {
    // The answer settles the deal, so an offer still waiting can't change the terms later.
    const { data: offers } = await supabase.from("chat_messages").select("id, offer").eq("thread_id", thread.id).eq("type", "offer");
    for (const m of offers ?? []) {
      const o = m.offer as ChatOffer | null;
      if (o?.status === "pending") await supabase.from("chat_messages").update({ offer: { ...o, status: "superseded" } }).eq("id", m.id);
    }
    await supabase.from("chat_messages").insert({
      thread_id: thread.id,
      sender_id: null,
      type: "system",
      body: accept ? "The creator accepted the invitation." : "The creator declined the invitation.",
    });
  }

  await notify(
    collab.brand_id,
    "collaboration",
    accept ? "Invitation accepted" : "Invitation declined",
    accept ? "The creator accepted — you can now send the agreement from the chat." : "The creator declined this invitation.",
    `/brand/chat/${collaborationId}`,
  );
  revalidateCollab(collaborationId);
  revalidatePath("/creator/campaigns");
}

// -----------------------------------------------------------------------
// Either party: e-sign the agreement with a captured signature (typed or
// hand-drawn PNG from SignaturePad). Advances to escrow once both have
// signed. A creator can only reach this once they've accepted a sent
// agreement (see rejectAgreement for the other branch of that decision).
// -----------------------------------------------------------------------
export async function signAgreement(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const collaborationId = String(formData.get("collaboration_id") ?? "");
  const { data: collab } = await supabase
    .from("collaborations")
    .select("id, brand_id, creator_id, stage, amount")
    .eq("id", collaborationId)
    .single();
  if (!collab || (collab.brand_id !== profile.id && collab.creator_id !== profile.id)) return { error: "Collaboration not found." };
  const isBrand = collab.brand_id === profile.id;
  if (collab.stage === "invitation") return { error: "The invitation has to be accepted before the agreement can be signed." };

  const { data: agreement } = await supabase
    .from("agreements")
    .select("id, status, signed_brand_at, signed_creator_at")
    .eq("collaboration_id", collaborationId)
    .single();
  if (!agreement) return { error: "Agreement not found." };
  if (agreement.status === "rejected") return { error: "This agreement was rejected — the brand needs to revise and resend it." };
  if (isBrand ? agreement.signed_brand_at : agreement.signed_creator_at) return { error: "You have already signed this agreement." };

  const signatureFile = formData.get("signature");
  if (!(signatureFile instanceof File) || signatureFile.size === 0) return { error: "Draw or type your signature first." };

  const path = `${collaborationId}/${isBrand ? "brand" : "creator"}-${Date.now()}.png`;
  const { error: uploadError } = await supabase.storage.from("agreement-signatures").upload(path, signatureFile, { contentType: "image/png" });
  if (uploadError) return { error: uploadError.message };

  const bothSigned = isBrand ? !!agreement.signed_creator_at : !!agreement.signed_brand_at;
  const update: Record<string, unknown> = isBrand
    ? { signed_brand_at: new Date().toISOString(), signature_brand_url: path }
    : { signed_creator_at: new Date().toISOString(), signature_creator_url: path };
  if (bothSigned) update.status = "signed";
  const { error } = await supabase.from("agreements").update(update).eq("id", agreement.id);
  if (error) return { error: error.message };

  const otherParty = isBrand ? collab.creator_id : collab.brand_id;
  const otherPartyRoute = isBrand ? "/creator/agreements" : "/brand/agreements";
  const paid = Number(collab.amount ?? 0) > 0;
  if (bothSigned) {
    await supabase.from("collaborations").update({ stage: "scheduling" }).eq("id", collaborationId);
    // A paid deal's chat opens only once the brand secures the payment; a barter deal opens now.
    await postSystemNote(
      supabase,
      collaborationId,
      paid
        ? "The agreement is signed by both the brand and the creator. The chat opens as soon as the brand secures the payment with BrandGills."
        : "The agreement is signed by both the brand and the creator — the chat is now open. You can discuss deliverables, timeline and next steps here.",
    );
    const brandChat = `/brand/chat/${collaborationId}`;
    if (paid) {
      // The brand always hears it has to pay; the creator that it's waiting on the brand.
      await notify(collab.brand_id, "payment", "Secure the payment to start", "The agreement is signed by both sides. Secure the payment to open the chat and let the creator start.", brandChat);
      if (otherParty === collab.creator_id) await notify(collab.creator_id, "collaboration", "Agreement fully signed", "Both parties have signed. The chat opens once the brand secures the payment.", `/creator/chat/${collaborationId}`);
    } else {
      await notify(otherParty, "collaboration", "Agreement fully signed", "Both parties have signed — the chat is now open.", isBrand ? `/creator/chat/${collaborationId}` : brandChat);
    }
  } else {
    await notify(otherParty, "collaboration", "Agreement signed by the other party", "Your signature is needed to finalize it.", otherPartyRoute);
  }
  revalidateCollab(collaborationId);
  return { success: bothSigned && paid && isBrand ? "Agreement signed. Secure the payment to open the chat." : "Agreement signed." };
}

// -----------------------------------------------------------------------
// Brand only: undo their own signature before the agreement has been sent
// — lets them redo it (e.g. picked the wrong style, or want to re-edit
// terms first). Once sent, the signature is part of the dispatched
// document and can no longer be pulled back; only the creator's decision
// (accept/sign or reject) moves it forward from there.
// -----------------------------------------------------------------------
export async function removeSignature(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const collaborationId = String(formData.get("collaboration_id") ?? "");
  const { data: collab } = await supabase.from("collaborations").select("id, brand_id").eq("id", collaborationId).single();
  if (!collab || collab.brand_id !== profile.id) return { error: "Only the brand can remove their own signature." };

  const { data: agreement } = await supabase
    .from("agreements")
    .select("id, sent_at, signed_brand_at, signature_brand_url")
    .eq("collaboration_id", collaborationId)
    .single();
  if (!agreement) return { error: "Agreement not found." };
  if (agreement.sent_at) return { error: "This agreement has already been sent — the signature can no longer be changed." };
  if (!agreement.signed_brand_at) return { error: "Nothing to remove." };

  if (agreement.signature_brand_url) await supabase.storage.from("agreement-signatures").remove([agreement.signature_brand_url]);
  const { error } = await supabase.from("agreements").update({ signed_brand_at: null, signature_brand_url: null }).eq("id", agreement.id);
  if (error) return { error: error.message };

  revalidateCollab(collaborationId);
  return { success: "Signature removed — sign again below." };
}

// -----------------------------------------------------------------------
// Creator only: decline a sent agreement outright. Distinct from signing —
// the brand has to revise terms and resend before the creator can sign.
// -----------------------------------------------------------------------
export async function rejectAgreement(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const collaborationId = String(formData.get("collaboration_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();

  const { data: collab } = await supabase
    .from("collaborations")
    .select("id, brand_id, creator_id")
    .eq("id", collaborationId)
    .eq("creator_id", profile.id)
    .single();
  if (!collab) return { error: "Collaboration not found." };

  const { data: agreement } = await supabase.from("agreements").select("id, status").eq("collaboration_id", collaborationId).single();
  if (!agreement || agreement.status !== "pending_signature") return { error: "This agreement isn't awaiting your response." };

  const { error } = await supabase
    .from("agreements")
    .update({ status: "rejected", rejected_at: new Date().toISOString(), rejected_by: profile.id, rejection_reason: reason || null })
    .eq("id", agreement.id);
  if (error) return { error: error.message };

  const { data: thread } = await supabase.from("chat_threads").select("id").eq("collaboration_id", collaborationId).maybeSingle();
  if (thread) {
    await supabase.from("chat_messages").insert({
      thread_id: thread.id,
      sender_id: null,
      type: "system",
      body: reason ? `The agreement was declined: "${reason}"` : "The agreement was declined.",
    });
  }

  await notify(collab.brand_id, "collaboration", "Agreement declined", reason || "The creator declined the agreement — revise and resend.", "/brand/agreements");
  revalidateCollab(collaborationId);
  return { success: "Agreement declined." };
}

// -----------------------------------------------------------------------
// Creator: close a finalized deal before the content is approved. If the
// brand had already secured the funds for it, they go straight back to the
// brand's wallet (the same "escrow_refund" ledger entry an admin cancel
// writes). Not available once the content is approved — from there the
// brand releases the payout — or after the deal is paid out.
// -----------------------------------------------------------------------
// Before the brand secures the payment either side can cancel (with a reason).
const CANCELLABLE_STAGES = ["agreement", "scheduling"];
const CREATOR_CLOSABLE_STAGES = CANCELLABLE_STAGES;
// After it nobody cancels directly: the creator can ask BrandGills (a support ticket) in an emergency.
const CANCEL_REQUEST_STAGES = ["escrow_funded", "content_creation", "content_submission", "review", "revision"];

export async function closeDealByCreator(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const collaborationId = String(formData.get("collaboration_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!reason) return { error: "Tell the brand why you're closing this deal." };

  const { data: collab } = await supabase
    .from("collaborations")
    .select("id, brand_id, creator_id, stage, amount")
    .eq("id", collaborationId)
    .eq("creator_id", profile.id)
    .maybeSingle();
  if (!collab) return { error: "Collaboration not found." };
  if (!CREATOR_CLOSABLE_STAGES.includes(collab.stage)) {
    return {
      error: CANCEL_REQUEST_STAGES.includes(collab.stage)
        ? "The brand has secured the payment, so this collaboration can't be cancelled directly. Send BrandGills a cancellation request instead."
        : "This collaboration can't be cancelled at this stage.",
    };
  }
  const closeGate = await gateActionFeature(profile.id, "creator.close_deal");
  if (!closeGate.ok) return { error: closeGate.error };

  // The conditional update is the lock: only one request can move the deal
  // out of this stage, so the refund below can't be issued twice.
  const { data: moved } = await supabase
    .from("collaborations")
    .update({ stage: "cancelled" })
    .eq("id", collaborationId)
    .eq("stage", collab.stage)
    .select("id");
  if (!moved?.length) return { error: "This deal was just updated — refresh and try again." };

  // Refund what the brand actually had secured for this deal.
  let refunded = 0;
  const admin = createAdminClient();
  const { data: ledger } = await admin
    .from("wallet_transactions")
    .select("type, amount")
    .eq("collaboration_id", collaborationId)
    .eq("profile_id", collab.brand_id)
    .in("type", ["escrow_hold", "escrow_refund"]);
  const held = (ledger ?? []).filter((t) => t.type === "escrow_hold").reduce((s, t) => s + Number(t.amount), 0);
  const alreadyRefunded = (ledger ?? []).filter((t) => t.type === "escrow_refund").reduce((s, t) => s + Number(t.amount), 0);
  const toRefund = held - alreadyRefunded;
  if (toRefund > 0) {
    const { error: refundError } = await admin.from("wallet_transactions").insert({
      profile_id: collab.brand_id,
      type: "escrow_refund",
      description: `Secured funds refunded — the creator closed this deal (${reason})`,
      amount: toRefund,
      direction: "credit",
      collaboration_id: collaborationId,
    });
    if (refundError) {
      // Put the deal back so nothing is closed without the refund going out.
      await supabase.from("collaborations").update({ stage: collab.stage }).eq("id", collaborationId);
      return { error: "We couldn't return the brand's funds, so the deal was left open. Please try again." };
    }
    refunded = toRefund;
  }

  if (refunded > 0) refunded += await refundBrandFee(collaborationId, collab.brand_id, "the creator closed this deal");

  const { data: thread } = await supabase.from("chat_threads").select("id").eq("collaboration_id", collaborationId).maybeSingle();
  if (thread) {
    await supabase.from("chat_messages").insert({
      thread_id: thread.id,
      sender_id: null,
      type: "system",
      body: `The creator closed this deal: "${reason}"${refunded > 0 ? " The secured funds were refunded to the brand." : ""}`,
    });
  }

  const brandSub = refunded > 0
    ? `${reason} — ${await fmtForProfile(collab.brand_id, refunded)} was refunded to your wallet.`
    : reason;
  await notify(collab.brand_id, "collaboration", "The creator closed a deal", brandSub, `/brand/collaborations/${collaborationId}`);
  revalidateCollab(collaborationId);
  return { success: refunded > 0 ? "Deal closed — the brand's funds were refunded." : "Deal closed." };
}

// -----------------------------------------------------------------------
// Brand: cancel before securing the payment, with a reason the creator sees.
// Once the payment is secured the brand can't cancel (Refund or dispute goes to BrandGills).
// -----------------------------------------------------------------------
export async function cancelCollaborationByBrand(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const collaborationId = String(formData.get("collaboration_id") ?? "");
  const reason = String(formData.get("reason") ?? "").replace(/\s+/g, " ").trim().slice(0, 500);
  if (reason.length < 5) return { error: "Tell the creator why you're cancelling." };
  const privacy = contactDetailsError({ "the reason": reason });
  if (privacy) return { error: privacy };

  const { data: collab } = await supabase.from("collaborations").select("id, brand_id, creator_id, stage").eq("id", collaborationId).eq("brand_id", profile.id).maybeSingle();
  if (!collab) return { error: "Collaboration not found." };
  if (!CANCELLABLE_STAGES.includes(collab.stage)) {
    return {
      error: CANCEL_REQUEST_STAGES.includes(collab.stage)
        ? "You've secured the payment, so this collaboration can't be cancelled. For a problem, use Refund or dispute."
        : "This collaboration can't be cancelled at this stage.",
    };
  }
  const { data: moved } = await supabase.from("collaborations").update({ stage: "cancelled" }).eq("id", collaborationId).eq("stage", collab.stage).select("id");
  if (!moved?.length) return { error: "This collaboration was just updated — refresh and try again." };

  await postSystemNote(supabase, collaborationId, `The brand cancelled this collaboration: "${reason}"`);
  await notify(collab.creator_id, "collaboration", "The brand cancelled a collaboration", reason, `/creator/collaborations/${collaborationId}`);
  revalidateCollab(collaborationId);
  return { success: "Collaboration cancelled." };
}

// -----------------------------------------------------------------------
// Creator: after the payment is secured, ask BrandGills to cancel (emergencies).
// Opens a high-priority support ticket on this collaboration; nothing changes until the team decides.
// -----------------------------------------------------------------------
export async function requestCollaborationCancel(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const collaborationId = String(formData.get("collaboration_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 2000);
  if (reason.length < 10) return { error: "Explain what happened, so the team can help (at least a sentence)." };

  const { data: collab } = await supabase.from("collaborations").select("id, brand_id, creator_id, stage").eq("id", collaborationId).eq("creator_id", profile.id).maybeSingle();
  if (!collab) return { error: "Collaboration not found." };
  if (!CANCEL_REQUEST_STAGES.includes(collab.stage)) return { error: "A cancellation request isn't needed at this stage." };

  // One open request per collaboration.
  const { data: open } = await supabase
    .from("support_tickets")
    .select("id")
    .eq("collaboration_id", collaborationId)
    .eq("profile_id", profile.id)
    .like("subject", "Cancellation request%")
    .in("status", ["open", "in_progress"])
    .limit(1);
  if (open?.length) return { error: "You've already sent a cancellation request for this collaboration. The team will reply in your support ticket." };

  const { data: brandRow } = await supabase.from("profiles").select("business_name, full_name").eq("id", collab.brand_id).maybeSingle();
  const brandName = brandRow?.business_name || brandRow?.full_name || "the brand";
  const subject = `Cancellation request: ${brandName}`.slice(0, 150);
  const { data: ticket, error } = await supabase
    .from("support_tickets")
    .insert({ profile_id: profile.id, subject, category: "collaboration", collaboration_id: collaborationId, priority: "high" })
    .select("id")
    .single();
  if (error || !ticket) return { error: "Couldn't send the request right now. Please try again." };
  await supabase.from("support_messages").insert({ ticket_id: ticket.id, sender_id: profile.id, is_staff: false, body: `I'd like to cancel this collaboration.\n\nReason: ${reason}` });

  const who = profile.full_name || profile.username || "A creator";
  await notifyAdmins({
    category: "support",
    title: `Cancellation request: ${who} × ${brandName}`,
    sub: "The brand has secured the payment. Review the request and decide on a refund.",
    link: `/admin/support/${ticket.id}`,
    emailSubject: `Cancellation request: ${who} × ${brandName}`,
    emailBody: reason.length > 600 ? `${reason.slice(0, 600)}…` : reason,
    details: [
      { label: "Creator", value: who },
      { label: "Brand", value: brandName },
      { label: "Priority", value: "High" },
    ],
    ctaLabel: "Open the ticket",
  });
  await postSystemNote(supabase, collaborationId, "The creator asked BrandGills to cancel this collaboration. The team will review it and contact you both.");
  await notify(collab.brand_id, "collaboration", "Cancellation requested", "The creator asked BrandGills to cancel this collaboration. Our team will review it and contact you.", `/brand/collaborations/${collaborationId}`);
  revalidatePath("/creator/support");
  revalidateCollab(collaborationId);
  return { success: `Request sent. Our team will review it — follow it in Support (ticket ${String(ticket.id).slice(0, 8)}).` };
}

// -----------------------------------------------------------------------
// Brand only: edit the agreement's core terms and, once signed, send it to
// the creator — the scope/deliverables/payment/usage fields are fully
// editable here (previously fixed at creation time), and a signature is
// mandatory the first time an agreement is sent: if the brand hasn't
// signed yet, the form must include a captured signature PNG or the send
// is rejected. Resending after edits (or after a creator rejection) skips
// re-signing since the brand's signature already stands.
// -----------------------------------------------------------------------
async function creatorSentCounterOffer(supabase: Awaited<ReturnType<typeof createClient>>, collaborationId: string, creatorId: string): Promise<boolean> {
  const { data: thread } = await supabase.from("chat_threads").select("id").eq("collaboration_id", collaborationId).maybeSingle();
  if (!thread) return false;
  const { count } = await supabase.from("chat_messages").select("id", { count: "exact", head: true }).eq("thread_id", thread.id).eq("type", "offer").eq("sender_id", creatorId);
  return (count ?? 0) > 0;
}

export async function sendAgreement(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const collaborationId = String(formData.get("collaboration_id") ?? "");
  const { data: collab } = await supabase
    .from("collaborations")
    .select("id, brand_id, creator_id, campaign_id, stage, deadline")
    .eq("id", collaborationId)
    .maybeSingle();
  if (!collab || collab.brand_id !== profile.id) return { error: "Only the brand can send this agreement." };
  // The offer comes first: the agreement can only follow once the terms are accepted.
  if (collab.stage === "invitation") return { error: "The creator hasn't accepted yet. You can send the agreement once the offer is accepted." };

  const { data: agreement } = await supabase
    .from("agreements")
    .select("id, amount, status, signed_brand_at, signed_creator_at, deliverables_text")
    .eq("collaboration_id", collaborationId)
    .maybeSingle();
  if (!agreement) return { error: "No agreement found for this collaboration yet." };
  if (agreement.status === "signed") return { error: "This agreement is already fully signed." };
  const agreementGate = await gateActionFeature(profile.id, "brand.agreement_send");
  if (!agreementGate.ok) return { error: agreementGate.error };

  const amountRaw = String(formData.get("amount") ?? "").trim();
  // A barter has no fee: the creator gets the product or service instead.
  const { data: campaignRow } = collab.campaign_id ? await supabase.from("campaigns").select("campaign_type, title").eq("id", collab.campaign_id).maybeSingle() : { data: null };
  const isBarter = campaignRow?.campaign_type === "barter";
  // A typed fee is in the brand's own currency; stored in INR.
  const amount = isBarter ? 0 : amountRaw ? localToInr(Number(amountRaw), profile.country) : Number(agreement.amount);
  if (!isBarter && (!amount || amount <= 0)) return { error: "Enter a valid contract amount." };
  // Admin → Agreement Templates: parts the brand may not change keep the template's text.
  const layout = await loadAgreementLayout(supabase, agreement, { campaign_id: collab.campaign_id, campaignType: campaignRow?.campaign_type });
  const creatorPublic = (await getPublicProfilesByIds([collab.creator_id])).get(collab.creator_id);
  const fill = (text: string) =>
    fillAgreementText(text, {
      brand: profile.business_name || profile.full_name || "Brand",
      creator: creatorPublic?.full_name || creatorPublic?.username || "Creator",
      campaign: campaignRow?.title ?? null,
      amount: isBarter ? "Barter" : fmtCurrencyLocalized(amount, profile.country),
      deadline: collab.deadline ? fmtDate(collab.deadline) : null,
    });
  const part = (key: string) => layout.sections.find((x) => x.key === key);
  const typed = (key: string, field: string) => {
    const s = part(key);
    if (!s) return "";
    return s.brand_edit ? String(formData.get(field) ?? "").trim() : key === "payment" ? "" : fill(s.text).trim();
  };
  const scopeOfWork = typed("scope", "scope_of_work");
  const customParts = layout.sections
    .filter((x) => x.key === "custom")
    .map((x) => ({ ...x, text: x.brand_edit ? String(formData.get(`custom_${x.id}`) ?? "").trim().slice(0, 6000) : x.text }));
  // Deliverables aren't typed here: they are what the brand offered and the creator accepted.
  let deliverablesText = (agreement.deliverables_text ?? "").trim();
  if (!deliverablesText && collab.campaign_id) {
    const { data: campaign } = await supabase.from("campaigns").select("deliverables, content_requirements").eq("id", collab.campaign_id).maybeSingle();
    deliverablesText = summarizeContentRequirements(campaign?.deliverables ?? [], campaign?.content_requirements ?? []);
  }
  const paymentTerms = typed("payment", "payment_terms");
  const usageRights = typed("usage", "usage_rights");
  const additionalTerms = typed("additional", "additional_terms");
  const contactError = contactDetailsError({
    "Scope of Work": scopeOfWork,
    "Payment Terms": paymentTerms,
    "Content Usage Rights": usageRights,
    "Additional Terms": additionalTerms,
    ...Object.fromEntries(customParts.filter((x) => x.brand_edit).map((x) => [x.title, x.text])),
  });
  if (contactError) return { error: contactError };

  const update: Record<string, unknown> = {
    amount,
    scope_of_work: scopeOfWork || null,
    deliverables_text: hideIdentity(deliverablesText, []) || null,
    payment_terms: paymentTerms || null,
    usage_rights: usageRights || null,
    additional_terms: additionalTerms || null,
    sent_at: new Date().toISOString(),
  };

  if (!agreement.signed_brand_at) {
    const signatureFile = formData.get("signature");
    if (!(signatureFile instanceof File) || signatureFile.size === 0) return { error: "Please sign the agreement before sending it to the creator." };
    const path = `${collaborationId}/brand-${Date.now()}.png`;
    const { error: uploadError } = await supabase.storage.from("agreement-signatures").upload(path, signatureFile, { contentType: "image/png" });
    if (uploadError) return { error: uploadError.message };
    update.signature_brand_url = path;
    update.signed_brand_at = new Date().toISOString();
  }

  if (agreement.status === "draft" || agreement.status === "rejected") {
    update.status = "pending_signature";
    update.rejected_at = null;
    update.rejected_by = null;
    update.rejection_reason = null;
  }
  const { error } = await supabase.from("agreements").update(update).eq("id", agreement.id);
  if (error) return { error: error.message };
  // Keep the layout it was sent with, so later template changes don't alter it
  // (best-effort: before migration 0084 the column doesn't exist yet).
  await supabase
    .from("agreements")
    .update({ template: { ...layout, sections: layout.sections.map((x) => (x.key === "custom" ? customParts.find((y) => y.id === x.id) ?? x : x)) } })
    .eq("id", agreement.id);

  // Version history: snapshot the terms exactly as sent (best-effort — a
  // missing table only means no history is kept).
  const { data: lastVersion } = await supabase
    .from("agreement_versions")
    .select("version")
    .eq("agreement_id", agreement.id)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  await supabase.from("agreement_versions").insert({
    agreement_id: agreement.id,
    version: (lastVersion?.version ?? 0) + 1,
    amount,
    scope_of_work: update.scope_of_work,
    deliverables_text: update.deliverables_text,
    payment_terms: update.payment_terms,
    usage_rights: update.usage_rights,
    additional_terms: update.additional_terms,
    sent_by: profile.id,
  });

  let { data: thread } = await supabase.from("chat_threads").select("id").eq("collaboration_id", collaborationId).maybeSingle();
  if (!thread) {
    const { data: created } = await supabase
      .from("chat_threads")
      .insert({ collaboration_id: collaborationId, campaign_id: collab.campaign_id, brand_id: collab.brand_id, creator_id: collab.creator_id })
      .select("id")
      .single();
    thread = created ?? null;
  }
  if (thread) {
    await supabase.from("chat_messages").insert({
      thread_id: thread.id,
      sender_id: null,
      type: "agreement",
      agreement_id: agreement.id,
      // Both parties read this message (possibly in different currencies), so
      // the amount lives on the agreement card rather than in the text.
      body: "Collaboration agreement sent for review.",
    });
  }

  await notify(collab.creator_id, "collaboration", "Agreement sent for signature", "Review the terms, then accept and sign to move this collaboration forward.", "/creator/agreements");
  revalidateCollab(collaborationId);
  revalidatePath("/brand/agreements");
  revalidatePath("/creator/agreements");
  return { success: undefined };
}

// -----------------------------------------------------------------------
// Brand: fund escrow from their wallet balance. Work can start once funded.
// -----------------------------------------------------------------------
type SecuringCollab = { campaign_id: string | null };
type SecuringPlan = { fromCampaign: number; feeFromCampaign: number; walletFee: number; brandFee: number; feePctShown: number; fromWallet: number };
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * What securing a deal's funds takes (fundEscrow, and the review shown before
 * it): the part already secured by its campaign, the platform fee and what
 * leaves the wallet now.
 */
async function securingPlan(collab: SecuringCollab, profile: Profile, amount: number): Promise<SecuringPlan> {
  const admin = createAdminClient();
  const brandFeePct = brandFeePctFor(await getPlatformSettings(), profile);

  // The campaign's budget was already secured when the brief was posted — and,
  // since the brand fee moved there, its platform fee too (the lock row's
  // platform_fee). This collaboration is paid from that first; the wallet is
  // only debited for what the campaign's secured amount doesn't cover any more.
  let fromCampaign = 0;
  let feeFromCampaign = 0;
  let campaignPct: number | null = null;
  if (collab.campaign_id) {
    const { data: rows } = await admin
      .from("wallet_transactions")
      .select("type, amount, platform_fee")
      .eq("campaign_id", collab.campaign_id)
      .eq("profile_id", profile.id)
      .in("type", ["campaign_escrow_lock", "campaign_escrow_release", "campaign_escrow_release_undo", "campaign_fee_release", "campaign_fee_release_undo", "campaign_escrow_refund"]);
    const list = (rows ?? []) as { type: string; amount: number; platform_fee: number | null }[];
    const sumOf = (type: string) => list.filter((r) => r.type === type).reduce((s, r) => s + Number(r.amount), 0);
    const locks = list.filter((r) => r.type === "campaign_escrow_lock");
    if (locks.length) {
      const lockedFee = locks.reduce((s, r) => s + Number(r.platform_fee ?? 0), 0);
      const lockedBudget = sumOf("campaign_escrow_lock") - lockedFee;
      // Money already returned to the wallet (campaign closed) can't fund anything any more.
      const feeRemaining = lockedFee - sumOf("campaign_fee_release") + sumOf("campaign_fee_release_undo");
      const budgetRemaining = lockedBudget - sumOf("campaign_escrow_release") + sumOf("campaign_escrow_release_undo");
      const totalLeft = Math.max(0, budgetRemaining + feeRemaining - sumOf("campaign_escrow_refund"));
      const budgetLeft = Math.min(budgetRemaining, totalLeft);
      fromCampaign = round2(Math.max(0, Math.min(amount, budgetLeft)));
      if (lockedFee > 0 && lockedBudget > 0) {
        campaignPct = (lockedFee / lockedBudget) * 100;
        const feeLeft = Math.min(feeRemaining, totalLeft - fromCampaign);
        feeFromCampaign = round2(Math.max(0, Math.min(feeLeft, platformFeeFor(fromCampaign, campaignPct))));
      }
    }
  }
  // The brand fee on whatever the campaign doesn't cover is paid from the wallet now
  // (for a campaign posted before the fee was secured with it: on the whole amount).
  const walletFee =
    campaignPct !== null
      ? round2(platformFeeFor(amount - fromCampaign, brandFeePct) + Math.max(0, platformFeeFor(fromCampaign, campaignPct) - feeFromCampaign))
      : platformFeeFor(amount, brandFeePct);
  const brandFee = round2(feeFromCampaign + walletFee);
  const feePctShown = amount > 0 ? Math.round((brandFee / amount) * 1000) / 10 : brandFeePct;
  const fromWallet = round2(amount - fromCampaign + walletFee);
  return { fromCampaign, feeFromCampaign, walletFee, brandFee, feePctShown, fromWallet };
}

/** The brand's review before securing a deal's funds: the amount, the platform fee and what leaves the wallet. */
export type SecureFundsReview = {
  title: string;
  lines: { label: string; value: string; muted?: boolean }[];
  total: string;
  wallet: string;
  /** Set when the wallet doesn't cover it: what is added by card first. */
  topUp: string | null;
};

export async function previewSecureFunds(collaborationId: string): Promise<SecureFundsReview | { error: string }> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const { data: collab } = await supabase.from("collaborations").select("id, amount, stage, campaign_id, campaigns(title)").eq("id", collaborationId).eq("brand_id", profile.id).maybeSingle();
  if (!collab) return { error: "Collaboration not found." };
  if (collab.stage !== "scheduling") return { error: "This collaboration isn't ready for securing funds yet." };
  const amount = Number(collab.amount ?? 0);
  if (amount <= 0) return { error: "This is a barter: there is nothing to secure." };
  const plan = await securingPlan(collab, profile, amount);
  const money = (inr: number) => fmtCurrencyLocalized(inr, profile.country);
  const covered = round2(plan.fromCampaign + plan.feeFromCampaign);
  const balance = Number(profile.wallet_balance ?? 0);
  const short = round2(plan.fromWallet - balance);
  const title = (collab.campaigns as unknown as { title: string } | null)?.title;
  return {
    title: title ?? "Collaboration",
    lines: [
      { label: "Collaboration amount", value: money(amount) },
      { label: `Platform fee (${plan.feePctShown}%)`, value: money(plan.brandFee) },
      ...(covered > 0 ? [{ label: "Already secured with your campaign", value: `−${money(covered)}`, muted: true }] : []),
    ],
    total: money(plan.fromWallet),
    wallet: money(balance),
    topUp: short > 0 ? money(Math.max(short, MIN_CHARGE_INR)) : null,
  };
}

export async function fundEscrow(collaborationId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const { data: collab } = await supabase
    .from("collaborations")
    .select("id, brand_id, creator_id, amount, stage, campaign_id")
    .eq("id", collaborationId)
    .eq("brand_id", profile.id)
    .single();
  if (!collab) return { error: "Collaboration not found." };
  if (collab.stage !== "scheduling") return { error: "This collaboration isn't ready for securing funds yet." };

  const amount = Number(collab.amount ?? 0);
  if (amount <= 0) {
    await supabase.from("collaborations").update({ stage: "escrow_funded" }).eq("id", collaborationId);
    await postSystemNote(supabase, collaborationId, "The brand is ready — the creator can start on the content.");
    await notify(collab.creator_id, "collaboration", "You can start", "The brand is ready — you can start creating content.", `/creator/collaborations/${collaborationId}`);
    revalidateCollab(collaborationId);
    return { success: "The creator can start. Nothing was taken from your wallet." };
  }
  const admin = createAdminClient();
  const { fromCampaign, feeFromCampaign, walletFee, brandFee, feePctShown, fromWallet } = await securingPlan(collab, profile, amount);
  if ((profile.wallet_balance ?? 0) < fromWallet) {
    // Whole units, never below what a card can be charged, so the payment always covers the gap.
    const short = fromWallet - (profile.wallet_balance ?? 0);
    const topUpLocal = Math.ceil(inrToLocal(Math.max(short, MIN_CHARGE_INR), profile.country));
    return {
      topUpLocal,
      error: `Your wallet is short by ${fmtCurrencyLocalized(short, profile.country)}. Taking you to payment…`,
    };
  }

  // wallet_transactions is admin-insert-only under RLS — this action has
  // already validated ownership and balance above, so route the actual
  // ledger writes through the service-role client. PostgREST gives no
  // transaction across them, so each written row is reversed by hand if a
  // later one fails.
  type Tx = { type: string; amount: number; direction: "credit" | "debit"; description: string; campaign?: boolean };
  const done: Tx[] = [];
  const write = async (t: Tx) => {
    const { error } = await admin.from("wallet_transactions").insert({
      profile_id: profile.id,
      collaboration_id: collaborationId,
      type: t.type,
      description: t.description,
      amount: t.amount,
      direction: t.direction,
      ...(t.campaign ? { campaign_id: collab.campaign_id } : {}),
    });
    if (!error) done.push(t);
    return error;
  };
  const undo = async () => {
    for (const t of done.reverse()) {
      if (t.type === "brand_fee_hold") {
        await refundBrandFee(collaborationId, profile.id, "funding did not complete");
        continue;
      }
      await admin.from("wallet_transactions").insert({
        profile_id: profile.id,
        collaboration_id: collaborationId,
        type: `${t.type}_undo`,
        description: "Reversed — securing the funds did not complete",
        amount: t.amount,
        direction: t.direction === "credit" ? "debit" : "credit",
        ...(t.campaign ? { campaign_id: collab.campaign_id } : {}),
      });
    }
  };

  const steps: Tx[] = [
    // Moves that part of the campaign's secured budget (and its fee) onto this collaboration — wallet unchanged.
    ...(fromCampaign > 0 ? [{ type: "campaign_escrow_release", amount: fromCampaign, direction: "credit" as const, description: "Released from the campaign's secured budget for a collaboration", campaign: true }] : []),
    ...(feeFromCampaign > 0 ? [{ type: "campaign_fee_release", amount: feeFromCampaign, direction: "credit" as const, description: "Platform fee moved from the campaign's secured amount to this collaboration", campaign: true }] : []),
    ...(brandFee > 0 ? [{ type: "brand_fee_hold", amount: brandFee, direction: "debit" as const, description: `Platform fee (${feePctShown}%) secured — paid to BrandGills when the work is complete` }] : []),
    {
      type: "escrow_hold",
      amount,
      direction: "debit",
      description: fromCampaign > 0 ? "Funds secured for collaboration (from the campaign's secured budget)" : "Funds secured for collaboration",
    },
  ];
  for (const step of steps) {
    const error = await write(step);
    if (error) {
      await undo();
      return { error: error.message };
    }
  }

  await supabase.from("collaborations").update({ stage: "escrow_funded" }).eq("id", collaborationId);
  await postSystemNote(supabase, collaborationId, "The brand secured the payment with BrandGills — the chat is now open. You can discuss deliverables, timeline and next steps here.");
  await notify(
    collab.creator_id,
    "payment",
    "Payment Received from Brand",
    "Your payment is secured at BrandGills. Complete your deliverables before the deadline and withdraw your payment.",
    `/creator/collaborations/${collaborationId}`,
  );
  revalidateCollab(collaborationId);
  return {
    success:
      fromCampaign >= amount && amount > 0
        ? walletFee > 0
          ? `Funds secured from your campaign's secured amount. Only ${fmtCurrencyLocalized(walletFee, profile.country)} more was taken from your wallet.`
          : "Funds secured from your campaign's secured amount — nothing extra was deducted."
        : "Funds secured.",
  };
}

// -----------------------------------------------------------------------
// Creator: submit a deliverable (link to the posted/finished content).
// -----------------------------------------------------------------------
// One deliverable TYPE at a time — each type gets its own box in the UI
// with its own submit button, since a creator rarely finishes everything
// agreed in one sitting (the Reel today, the photos tomorrow). Reuses an
// existing 'pending'/'revision_requested' row for this exact type if one
// exists (its updated_at trigger stamps the real submission time);
// otherwise inserts a new row — covers both a first-ever submission and
// an extra deliverable added beyond what was originally agreed.
// Before migration 0039 the creator_notes / attachments columns don't exist.
function deliverableSaveError(message: string): string {
  return /creator_notes|attachments/.test(message) ? setupPending("Deliverable uploads aren't set up yet (run migration 0039).") : message;
}

export async function submitDeliverable(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const collaborationId = String(formData.get("collaboration_id") ?? "");
  const type = String(formData.get("type") ?? "").trim();
  const submissionUrl = String(formData.get("submission_url") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim().slice(0, 2000);
  if (!type) return { error: "Choose the deliverable type." };
  if (submissionUrl && !/^https?:\/\//i.test(submissionUrl)) return { error: "The link must start with http:// or https://." };

  // Files were uploaded from the browser into deliverable-files/<collaboration_id>/…;
  // only URLs that point there are accepted.
  let attachments: DeliverableAttachment[] = [];
  try {
    attachments = parseAttachments(JSON.parse(String(formData.get("attachments") ?? "[]")));
  } catch {
    return { error: "Couldn't read the uploaded files — please try again." };
  }
  const filePrefix = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${DELIVERABLE_BUCKET}/${collaborationId}/`;
  if (attachments.some((a) => !a.url.startsWith(filePrefix))) return { error: "One of the files isn't from this collaboration." };
  if (attachments.length > MAX_DELIVERABLE_FILES) return { error: `Attach up to ${MAX_DELIVERABLE_FILES} files.` };
  if (!submissionUrl && attachments.length === 0) return { error: "Add a link to the live post, or upload the content files." };

  const { data: collab } = await supabase
    .from("collaborations")
    .select("id, brand_id, creator_id, stage")
    .eq("id", collaborationId)
    .eq("creator_id", profile.id)
    .single();
  if (!collab) return { error: "Collaboration not found." };
  const OPEN_STAGES = new Set(["escrow_funded", "content_submission", "revision"]);
  if (!OPEN_STAGES.has(collab.stage)) {
    return { error: "This collaboration isn't ready for a deliverable submission." };
  }

  const { data: existing } = await supabase
    .from("deliverables")
    .select("id")
    .eq("collaboration_id", collaborationId)
    .eq("type", type)
    .in("status", ["pending", "revision_requested"])
    .order("created_at", { ascending: false })
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from("deliverables")
      .update({ submission_url: submissionUrl || null, creator_notes: notes || null, attachments, feedback: null, status: "submitted" })
      .eq("id", existing.id);
    if (error) return { error: deliverableSaveError(error.message) };
  } else {
    const { error } = await supabase.from("deliverables").insert({
      collaboration_id: collaborationId,
      type,
      status: "submitted",
      submission_url: submissionUrl || null,
      creator_notes: notes || null,
      attachments,
    });
    if (error) return { error: deliverableSaveError(error.message) };
  }

  if (collab.stage === "escrow_funded" || collab.stage === "revision") {
    await supabase.from("collaborations").update({ stage: "content_submission" }).eq("id", collaborationId);
  }
  await notify(collab.brand_id, "collaboration", "Deliverable submitted", `The creator submitted "${type}" for review.`, "/brand/collaborations");
  revalidateCollab(collaborationId);
  revalidatePath(`/creator/collaborations/${collaborationId}/submit`);
  revalidatePath(`/brand/collaborations/${collaborationId}/review`);
  return { success: `"${type}" submitted.` };
}

// -----------------------------------------------------------------------
// Brand: approve the latest deliverable, or send it back for revision.
// -----------------------------------------------------------------------
export async function reviewDeliverable(deliverableId: string, decision: "approve" | "revise", feedback?: string) {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const { data: deliverable } = await supabase
    .from("deliverables")
    .select("id, collaboration_id")
    .eq("id", deliverableId)
    .single();
  if (!deliverable) return;

  const { data: collab } = await supabase
    .from("collaborations")
    .select("id, brand_id, creator_id")
    .eq("id", deliverable.collaboration_id)
    .eq("brand_id", profile.id)
    .single();
  if (!collab) return;

  await supabase
    .from("deliverables")
    .update({ status: decision === "approve" ? "approved" : "revision_requested", feedback: feedback || null })
    .eq("id", deliverableId);

  if (decision === "approve") {
    // Only advance the whole collaboration to "approval" (which
    // releasePayout gates on) once every deliverable the agreement actually
    // requires has been submitted AND approved — checking only the rows
    // submitted so far let approving the 1st of 3 required deliverables
    // mark the collaboration fully approved, since "every submitted row is
    // approved" is trivially true when only one row exists yet.
    const [{ data: siblings }, { data: agreement }] = await Promise.all([
      supabase.from("deliverables").select("type, status").eq("collaboration_id", collab.id),
      supabase.from("agreements").select("deliverables_text").eq("collaboration_id", collab.id).maybeSingle(),
    ]);
    const rows = siblings ?? [];
    const expectedTypes = parseDeliverableTypes(agreement?.deliverables_text ?? null);
    const allApproved =
      expectedTypes.length > 0
        ? expectedTypes.every((t) => rows.some((d) => d.type === t && d.status === "approved"))
        : rows.length > 0 && rows.every((d) => d.status === "approved");
    if (allApproved) {
      await supabase.from("collaborations").update({ stage: "approval" }).eq("id", collab.id);
    }
  } else {
    await supabase.from("collaborations").update({ stage: "revision" }).eq("id", collab.id);
  }

  await notify(
    collab.creator_id,
    "collaboration",
    decision === "approve" ? "Deliverable approved" : "Revision requested",
    decision === "approve" ? "Your content was approved." : feedback || "The brand requested changes.",
    "/creator/collaborations",
  );
  revalidateCollab(collab.id);
  revalidatePath(`/brand/collaborations/${collab.id}/review`);
  revalidatePath(`/creator/collaborations/${collab.id}/submit`);
}

// -----------------------------------------------------------------------
// Brand: release the payout — the creator's wallet gets the whole agreed
// amount (their platform fee is taken when they withdraw), and the brand fee
// secured with the deal goes to BrandGills.
// -----------------------------------------------------------------------
export async function releasePayout(collaborationId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const { data: collab } = await supabase
    .from("collaborations")
    .select("id, brand_id, creator_id, amount, stage, campaigns(campaign_type)")
    .eq("id", collaborationId)
    .eq("brand_id", profile.id)
    .single();
  if (!collab) return { error: "Collaboration not found." };
  if (collab.stage !== "approval") return { error: "Content must be approved before releasing payout." };

  const payout = Number(collab.amount ?? 0);
  if (payout <= 0) {
    await supabase.from("collaborations").update({ stage: "completion" }).eq("id", collaborationId);
    await notify(collab.creator_id, "collaboration", "Collaboration completed", "The brand marked this collaboration as complete.", `/creator/collaborations/${collaborationId}`);
    revalidateCollab(collaborationId);
    return { success: "Collaboration completed." };
  }

  // Crediting the CREATOR's wallet while the BRAND is the caller — this can
  // never satisfy an owner-only RLS check, so it has to go through the
  // service-role client (business rules are already enforced above).
  const { error: payoutError } = await createAdminClient().from("wallet_transactions").insert({
    profile_id: collab.creator_id,
    type: "collaboration_payout",
    description: "Payout for collaboration",
    amount: payout,
    direction: "credit",
    collaboration_id: collaborationId,
  });
  if (payoutError) return { error: payoutError.message };
  await settleBrandFee(collaborationId, collab.brand_id);

  await supabase.from("collaborations").update({ stage: "completion" }).eq("id", collaborationId);
  await notify(collab.creator_id, "payment", "Payout released", `You received ${await fmtForProfile(collab.creator_id, payout)} for this collaboration.`, "/creator/wallet");
  revalidateCollab(collaborationId);
  return { success: "Payout released." };
}

// -----------------------------------------------------------------------
// Either party: rate the other after completion.
// -----------------------------------------------------------------------
export async function rateCollaboration(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const collaborationId = String(formData.get("collaboration_id") ?? "");
  const ratingRaw = String(formData.get("rating") ?? "");
  const comment = String(formData.get("comment") ?? "").trim();
  const rating = Number(ratingRaw);
  if (!rating || rating < 1 || rating > 5) return { error: "Choose a rating from 1 to 5." };

  const { data: collab } = await supabase
    .from("collaborations")
    .select("id, brand_id, creator_id, stage")
    .eq("id", collaborationId)
    .single();
  if (!collab || (collab.brand_id !== profile.id && collab.creator_id !== profile.id)) return { error: "Collaboration not found." };

  const revieweeId = collab.brand_id === profile.id ? collab.creator_id : collab.brand_id;
  const rateGate = await gateActionFeature(profile.id, collab.brand_id === profile.id ? "brand.rate_collab" : "creator.rate_collab");
  if (!rateGate.ok) return { error: rateGate.error };

  const { error } = await supabase.from("reviews").insert({
    collaboration_id: collaborationId,
    reviewer_id: profile.id,
    reviewee_id: revieweeId,
    rating,
    comment: comment || null,
  });
  if (error) return { error: error.message };

  await supabase.from("collaborations").update({ stage: "rating" }).eq("id", collaborationId);
  revalidateCollab(collaborationId);
  const basePath = collab.brand_id === profile.id ? "/brand/collaborations" : "/creator/collaborations";
  redirect(`${basePath}/${collaborationId}`);
}

// Chat opens only once the collaboration's agreement carries both signatures —
// until then the brand sends the agreement and both sides sign it. Applies to
// every message type (text, files, voice, offers, shared campaign details).
const CHAT_LOCKED_MESSAGE = "Messaging opens once the agreement is signed by both the brand and the creator.";
const CHAT_PAYMENT_MESSAGE = "Messaging opens once the brand secures the payment for this collaboration.";
// From here on the brand's payment is secured with BrandGills (or the deal is over).
const FUNDED_STAGES = new Set(["escrow_funded", "content_creation", "content_submission", "review", "revision", "approval", "payment", "completion", "rating"]);

/** Why the chat is still closed for this collaboration, or null when it's open:
 *  both signatures first, then, for a paid deal, the brand securing the payment. A barter deal opens on signing. */
async function chatLockReason(supabase: Awaited<ReturnType<typeof createClient>>, collaborationId: string): Promise<string | null> {
  const [{ data: agreements }, { data: collab }] = await Promise.all([
    supabase.from("agreements").select("signed_brand_at, signed_creator_at").eq("collaboration_id", collaborationId),
    supabase.from("collaborations").select("stage, amount").eq("id", collaborationId).maybeSingle(),
  ]);
  if (!(agreements ?? []).some((a) => a.signed_brand_at && a.signed_creator_at)) return CHAT_LOCKED_MESSAGE;
  if (Number(collab?.amount ?? 0) > 0 && !FUNDED_STAGES.has(String(collab?.stage))) return CHAT_PAYMENT_MESSAGE;
  return null;
}

/** A note from BrandGills in the deal's chat (no sender). */
async function postSystemNote(supabase: Awaited<ReturnType<typeof createClient>>, collaborationId: string, body: string) {
  const { data: thread } = await supabase.from("chat_threads").select("id").eq("collaboration_id", collaborationId).maybeSingle();
  if (thread) await supabase.from("chat_messages").insert({ thread_id: thread.id, sender_id: null, type: "system", body });
}

// -----------------------------------------------------------------------
// Either party: send a chat message tied to this collaboration.
// -----------------------------------------------------------------------
export async function sendCollabMessage(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const collaborationId = String(formData.get("collaboration_id") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  const replyToId = String(formData.get("reply_to_id") ?? "").trim() || null;
  if (!body) return { error: "Write a message first." };

  const { data: collab } = await supabase
    .from("collaborations")
    .select("id, brand_id, creator_id, stage")
    .eq("id", collaborationId)
    .single();
  if (!collab || (collab.brand_id !== profile.id && collab.creator_id !== profile.id)) return { error: "Collaboration not found." };
  if (["completion", "rating", "declined", "cancelled"].includes(collab.stage)) return { error: "This collaboration is closed — chat is read-only." };
  const lock = await chatLockReason(supabase, collaborationId);
  if (lock) return { error: lock };

  let { data: thread } = await supabase.from("chat_threads").select("id").eq("collaboration_id", collaborationId).maybeSingle();
  if (!thread) {
    const { data: created } = await supabase
      .from("chat_threads")
      .insert({ collaboration_id: collaborationId, brand_id: collab.brand_id, creator_id: collab.creator_id })
      .select("id")
      .single();
    thread = created ?? null;
  }
  if (!thread) return { error: "Could not open the chat thread." };

  const { error } = await supabase
    .from("chat_messages")
    .insert({ thread_id: thread.id, sender_id: profile.id, type: "text", body, reply_to_id: replyToId });
  if (error) return { error: error.message };

  const callerIsBrand = collab.brand_id === profile.id;
  const otherParty = callerIsBrand ? collab.creator_id : collab.brand_id;
  await notify(otherParty, "message", "New message", body.slice(0, 80), callerIsBrand ? "/creator/collaborations" : "/brand/collaborations");
  revalidateCollab(collaborationId);
  return { success: undefined };
}

// -----------------------------------------------------------------------
// Either party: soft-delete a message they sent. Soft, not a hard delete,
// so a "reply to" quote elsewhere in the thread never dangles — the row
// stays, its content is cleared, and the UI renders it as "This message
// was deleted" (same convention as WhatsApp).
// -----------------------------------------------------------------------
export async function deleteChatMessage(messageId: string): Promise<void> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const { data: message } = await supabase.from("chat_messages").select("id, thread_id, sender_id, type, body, file, offer, created_at").eq("id", messageId).maybeSingle();
  if (!message || message.sender_id !== profile.id) return;

  // Admins can still review the full deal conversation: keep the original
  // (admin-only table, migration 0056) before it is blanked for both parties.
  try {
    await createAdminClient()
      .from("chat_message_archive")
      .upsert({ message_id: message.id, thread_id: message.thread_id, sender_id: message.sender_id, type: message.type, body: message.body, file: message.file, offer: message.offer, original_created_at: message.created_at });
  } catch {
    /* archive is best-effort until migration 0056 has run */
  }

  const { data: thread } = await supabase.from("chat_threads").select("collaboration_id").eq("id", message.thread_id).maybeSingle();

  await supabase.from("chat_messages").update({ deleted_at: new Date().toISOString(), body: null, offer: null, file: null }).eq("id", messageId);
  revalidateCollab(thread?.collaboration_id ?? undefined);
}

// -----------------------------------------------------------------------
// Either party: post the linked campaign brief's key terms into the chat
// as a rich "campaign_details" message, so the other side has the full
// picture in the conversation itself instead of a link they have to leave
// the thread to open.
// -----------------------------------------------------------------------
export async function shareCampaignSnapshot(collaborationId: string): Promise<void> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const { data: collab } = await supabase.from("collaborations").select("id, campaign_id, brand_id, creator_id").eq("id", collaborationId).maybeSingle();
  if (!collab || !collab.campaign_id || (collab.brand_id !== profile.id && collab.creator_id !== profile.id)) return;
  if (await chatLockReason(supabase, collaborationId)) return;

  const { data: campaign } = await supabase.from("campaigns").select(CAMPAIGN_BRIEF_SELECT).eq("id", collab.campaign_id).maybeSingle();
  if (!campaign) return;

  let { data: thread } = await supabase.from("chat_threads").select("id").eq("collaboration_id", collaborationId).maybeSingle();
  if (!thread) {
    const { data: created } = await supabase
      .from("chat_threads")
      .insert({ collaboration_id: collaborationId, campaign_id: collab.campaign_id, brand_id: collab.brand_id, creator_id: collab.creator_id })
      .select("id")
      .single();
    thread = created ?? null;
  }
  if (!thread) return;

  const brief = buildCampaignBrief(campaign);
  // Saved with the tier's name, so the chat card reads the same later.
  const snapshot = brief.followerTier ? { ...brief, followerTier: followerTierLabels(await getFollowerTiers())[brief.followerTier] ?? brief.followerTier } : brief;
  await supabase.from("chat_messages").insert({ thread_id: thread.id, sender_id: profile.id, type: "campaign_details", campaign_snapshot: snapshot });

  const callerIsBrand = collab.brand_id === profile.id;
  const otherParty = callerIsBrand ? collab.creator_id : collab.brand_id;
  await notify(otherParty, "message", "Campaign details shared", snapshot.title, callerIsBrand ? "/creator/chat" : "/brand/chat");
  revalidateCollab(collaborationId);
}

// -----------------------------------------------------------------------
// Either party: share a file (brief, mockup, contract, etc.) directly in
// the chat thread — stored under chat-files/<collaboration_id>/... so the
// storage RLS policy can check collaboration membership from the path.
// -----------------------------------------------------------------------
export interface ChatFile {
  url: string;
  name: string;
  size: number;
  type: string;
}

const MAX_CHAT_FILE_BYTES = 20 * 1024 * 1024;
const MAX_VOICE_NOTE_BYTES = 10 * 1024 * 1024;

export async function sendChatFile(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const collaborationId = String(formData.get("collaboration_id") ?? "");
  const kind = String(formData.get("kind") ?? "file");
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: kind === "voice" ? "No voice note recorded." : "Choose a file to share." };

  if (kind === "voice") {
    if (!file.type.startsWith("audio/")) return { error: "That doesn't look like a voice recording." };
    if (file.size > MAX_VOICE_NOTE_BYTES) return { error: "Voice note is too long (max 10MB)." };
  } else {
    if (!file.type.startsWith("image/") && file.type !== "application/pdf") return { error: "Only image or PDF files can be shared here." };
    if (file.size > MAX_CHAT_FILE_BYTES) return { error: "File is too large (max 20MB)." };
  }

  const { data: collab } = await supabase
    .from("collaborations")
    .select("id, brand_id, creator_id, stage")
    .eq("id", collaborationId)
    .single();
  if (!collab || (collab.brand_id !== profile.id && collab.creator_id !== profile.id)) return { error: "Collaboration not found." };
  if (["completion", "rating", "declined", "cancelled"].includes(collab.stage)) return { error: "This collaboration is closed — chat is read-only." };
  const lock = await chatLockReason(supabase, collaborationId);
  if (lock) return { error: lock };
  if (kind !== "voice") {
    const fileGate = await gateActionFeature(profile.id, collab.brand_id === profile.id ? "brand.chat_file" : "creator.chat_file");
    if (!fileGate.ok) return { error: fileGate.error };
  }

  let { data: thread } = await supabase.from("chat_threads").select("id").eq("collaboration_id", collaborationId).maybeSingle();
  if (!thread) {
    const { data: created } = await supabase
      .from("chat_threads")
      .insert({ collaboration_id: collaborationId, brand_id: collab.brand_id, creator_id: collab.creator_id })
      .select("id")
      .single();
    thread = created ?? null;
  }
  if (!thread) return { error: "Could not open the chat thread." };

  const safeName = file.name.replace(/[^a-zA-Z0-9.\-_]/g, "_");
  const path = `${collaborationId}/${Date.now()}-${safeName}`;
  const { error: uploadError } = await supabase.storage.from("chat-files").upload(path, file, { contentType: file.type });
  if (uploadError) return { error: uploadError.message };
  const { data: publicUrlData } = supabase.storage.from("chat-files").getPublicUrl(path);

  const chatFile: ChatFile = { url: publicUrlData.publicUrl, name: file.name, size: file.size, type: file.type };
  const { error } = await supabase.from("chat_messages").insert({ thread_id: thread.id, sender_id: profile.id, type: "file", file: chatFile });
  if (error) return { error: error.message };

  const callerIsBrand = collab.brand_id === profile.id;
  const otherParty = callerIsBrand ? collab.creator_id : collab.brand_id;
  await notify(
    otherParty,
    "message",
    kind === "voice" ? "New voice message" : "New file shared",
    kind === "voice" ? "Sent you a voice message" : file.name,
    callerIsBrand ? "/creator/collaborations" : "/brand/collaborations",
  );
  revalidateCollab(collaborationId);
  return { success: undefined };
}

// -----------------------------------------------------------------------
// Either party: propose (or counter-propose) budget/deliverables/deadline
// terms as a structured message in the chat thread, instead of a plain
// text message. Sending a new offer implicitly supersedes any earlier
// pending offer in the same thread (only the latest one is respondable).
// -----------------------------------------------------------------------
export interface ChatOffer {
  amount: number;
  deliverables: string;
  deadline: string | null;
  status: "pending" | "accepted" | "rejected" | "superseded";
  by: string;
}

export async function sendChatOffer(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const collaborationId = String(formData.get("collaboration_id") ?? "");
  // Entered in the sender's own currency; stored in INR.
  const amount = localToInr(Number(formData.get("amount") ?? ""), profile.country);
  const deliverables = String(formData.get("deliverables") ?? "").trim();
  const deadline = String(formData.get("deadline") ?? "").trim() || null;
  if (!amount || amount <= 0) return { error: "Enter a valid budget amount." };
  if (!deliverables) return { error: "Describe what's included in this offer." };
  const offerContactError = contactDetailsError({ Deliverables: deliverables });
  if (offerContactError) return { error: offerContactError };

  const { data: collab } = await supabase
    .from("collaborations")
    .select("id, brand_id, creator_id, stage")
    .eq("id", collaborationId)
    .single();
  if (!collab || (collab.brand_id !== profile.id && collab.creator_id !== profile.id)) return { error: "Collaboration not found." };
  if (["completion", "rating", "declined", "cancelled"].includes(collab.stage)) return { error: "This collaboration is already closed." };
  // Before the agreement, offers are the negotiation: the creator counters first, then the brand may answer with a new one.
  const isNegotiating = collab.stage === "invitation" && (collab.creator_id === profile.id || (await creatorSentCounterOffer(supabase, collaborationId, collab.creator_id)));
  if (!isNegotiating) {
    const lock = await chatLockReason(supabase, collaborationId);
    if (lock) return { error: lock };
  }
  const offerGate = await gateActionFeature(profile.id, collab.brand_id === profile.id ? "brand.chat_offer" : "creator.chat_offer");
  if (!offerGate.ok) return { error: offerGate.error };

  let { data: thread } = await supabase.from("chat_threads").select("id").eq("collaboration_id", collaborationId).maybeSingle();
  if (!thread) {
    const { data: created } = await supabase
      .from("chat_threads")
      .insert({ collaboration_id: collaborationId, brand_id: collab.brand_id, creator_id: collab.creator_id })
      .select("id")
      .single();
    thread = created ?? null;
  }
  if (!thread) return { error: "Could not open the chat thread." };

  // Mark any earlier still-pending offer in this thread as superseded —
  // only the newest offer should ever be actionable.
  const { data: pendingOffers } = await supabase
    .from("chat_messages")
    .select("id, offer")
    .eq("thread_id", thread.id)
    .eq("type", "offer");
  for (const m of pendingOffers ?? []) {
    const o = m.offer as ChatOffer | null;
    if (o?.status === "pending") {
      await supabase.from("chat_messages").update({ offer: { ...o, status: "superseded" } }).eq("id", m.id);
    }
  }

  const offer: ChatOffer = { amount, deliverables, deadline, status: "pending", by: profile.id };
  const { error } = await supabase.from("chat_messages").insert({ thread_id: thread.id, sender_id: profile.id, type: "offer", offer });
  if (error) return { error: error.message };

  const callerIsBrand = collab.brand_id === profile.id;
  const otherParty = callerIsBrand ? collab.creator_id : collab.brand_id;
  await notify(otherParty, "message", "New offer sent", `${await fmtForProfile(otherParty, amount)} — ${deliverables.slice(0, 60)}`, callerIsBrand ? `/creator/chat/${collaborationId}` : `/brand/chat/${collaborationId}`);
  revalidateCollab(collaborationId);
  return { success: undefined };
}

// -----------------------------------------------------------------------
// Either party: accept or reject the latest offer sent by the OTHER party.
// Accepting locks the terms into the collaboration + its draft agreement
// and, if this is still the first-ever offer, advances the collaboration
// out of "invitation" the same way respondToInvitation's accept path does.
// -----------------------------------------------------------------------
export async function respondToChatOffer(messageId: string, decision: "accept" | "reject") {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const { data: message } = await supabase
    .from("chat_messages")
    .select("id, thread_id, sender_id, type, offer")
    .eq("id", messageId)
    .single();
  if (!message || message.type !== "offer") return;
  const offer = message.offer as ChatOffer | null;
  if (!offer || offer.status !== "pending" || offer.by === profile.id) return;

  const { data: thread } = await supabase.from("chat_threads").select("collaboration_id, brand_id, creator_id").eq("id", message.thread_id).single();
  if (!thread || (thread.brand_id !== profile.id && thread.creator_id !== profile.id)) return;

  const { data: collab } = await supabase.from("collaborations").select("id, stage").eq("id", thread.collaboration_id).single();
  if (collab && ["completion", "rating", "declined", "cancelled"].includes(collab.stage)) return;

  await supabase.from("chat_messages").update({ offer: { ...offer, status: decision === "accept" ? "accepted" : "rejected" } }).eq("id", messageId);

  const otherParty = offer.by;
  const otherPartyIsBrand = otherParty === thread.brand_id;
  if (decision === "reject") {
    await notify(otherParty, "message", "Offer declined", "Your offer was not accepted — you can send a new one.", otherPartyIsBrand ? "/brand/chat" : "/creator/chat");
    revalidateCollab(thread.collaboration_id);
    return;
  }

  await supabase.from("collaborations").update({ amount: offer.amount, deadline: offer.deadline }).eq("id", thread.collaboration_id);
  await supabase
    .from("agreements")
    .update({ amount: offer.amount, deliverables_text: offer.deliverables })
    .eq("collaboration_id", thread.collaboration_id);
  if (collab?.stage === "invitation") {
    await supabase.from("collaborations").update({ stage: "agreement" }).eq("id", thread.collaboration_id);
  }

  await notify(
    otherParty,
    "message",
    "Offer accepted",
    otherPartyIsBrand ? "Terms agreed — you can now send the agreement from the chat." : "Terms agreed — the brand will now send the agreement.",
    `/${otherPartyIsBrand ? "brand" : "creator"}/chat/${thread.collaboration_id}`,
  );
  revalidateCollab(thread.collaboration_id);
}
