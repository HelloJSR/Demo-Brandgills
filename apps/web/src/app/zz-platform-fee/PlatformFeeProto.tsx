"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icons/Icon";

type Status = "draft" | "live" | "done";
interface Campaign {
  id: number;
  title: string;
  value: number;
  /** Brand platform fee and its %, locked when the campaign goes live. */
  fee: number | null;
  pct: number | null;
  status: Status;
}
interface Entry {
  n: number;
  text: string;
  from: string;
  to: string;
  amount: number;
  /** Which filter tab it shows under. */
  tags: ("admin" | "secured")[];
  tone: "gold" | "green" | "blue" | "grey";
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const rs = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

const STATUS_LABEL: Record<Status, string> = { draft: "Draft", live: "Live · amount secured", done: "Completed" };

export function PlatformFeeProto() {
  const [dark, setDark] = useState(true);
  useEffect(() => {
    if (dark) document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", "light");
  }, [dark]);

  // Set by the admin (Admin → Settings): one % for brands, one for creators.
  const [brandPct, setBrandPct] = useState(10);
  const [creatorPct, setCreatorPct] = useState(10);

  // The five places money can sit.
  const [brandWallet, setBrandWallet] = useState(10000);
  const [secured, setSecured] = useState(0);
  const [creatorWallet, setCreatorWallet] = useState(0);
  const [creatorBank, setCreatorBank] = useState(0);
  const [adminBrandFee, setAdminBrandFee] = useState(0);
  const [adminCreatorFee, setAdminCreatorFee] = useState(0);

  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [ledger, setLedger] = useState<Entry[]>([]);
  const [tab, setTab] = useState<"all" | "admin" | "secured">("all");
  const [msg, setMsg] = useState<{ tone: "err" | "ok"; text: string } | null>(null);

  const [title, setTitle] = useState("Summer reel campaign");
  const [valueText, setValueText] = useState("1000");
  const [payoutText, setPayoutText] = useState("");

  const value = Math.max(0, Number(valueText) || 0);
  const feeFor = (v: number, pct: number) => round2((v * pct) / 100);
  const payout = Math.max(0, Number(payoutText) || 0);

  const log = (list: Omit<Entry, "n">[]) =>
    setLedger((l) => {
      // Numbered in the order they happened; newest first.
      const start = l.length ? l[0].n : 0;
      const added = list.map((e, i) => ({ ...e, n: start + i + 1 }));
      return [...added.reverse(), ...l];
    });

  function createCampaign() {
    if (!title.trim() || value <= 0) return setMsg({ tone: "err", text: "Give the campaign a name and a value." });
    setCampaigns((c) => [{ id: (c[0]?.id ?? 0) + 1, title: title.trim(), value, fee: null, pct: null, status: "draft" }, ...c]);
    setMsg(null);
  }

  // Campaign goes live: value + brand fee leave the brand wallet and are held as "secured amount".
  function goLive(c: Campaign) {
    const fee = feeFor(c.value, brandPct);
    const total = round2(c.value + fee);
    if (brandWallet < total) return setMsg({ tone: "err", text: `Brand wallet has ${rs(brandWallet)}, this campaign needs ${rs(total)} (${rs(c.value)} + ${rs(fee)} platform fee). Top up the wallet first.` });
    setBrandWallet((w) => round2(w - total));
    setSecured((s) => round2(s + total));
    setCampaigns((list) => list.map((x) => (x.id === c.id ? { ...x, fee, pct: brandPct, status: "live" } : x)));
    log([{ text: `“${c.title}” went live: ${rs(c.value)} + ${rs(fee)} platform fee secured`, from: "Brand wallet", to: "Secured amount", amount: total, tags: ["secured"], tone: "gold" }]);
    setMsg({ tone: "ok", text: `${rs(total)} moved from the brand wallet to Secured amount.` });
  }

  // Work finished: the creator gets the value, the admin gets the brand's fee.
  function complete(c: Campaign) {
    const fee = c.fee ?? 0;
    setSecured((s) => round2(s - c.value - fee));
    setCreatorWallet((w) => round2(w + c.value));
    setAdminBrandFee((a) => round2(a + fee));
    setCampaigns((list) => list.map((x) => (x.id === c.id ? { ...x, status: "done" } : x)));
    log([
      { text: `“${c.title}” completed: creator's payment`, from: "Secured amount", to: "Creator wallet", amount: c.value, tags: ["secured"], tone: "green" },
      { text: `“${c.title}” completed: brand platform fee (${c.pct ?? brandPct}%)`, from: "Secured amount", to: "Admin account", amount: fee, tags: ["secured", "admin"], tone: "blue" },
    ]);
    setMsg({ tone: "ok", text: `Creator got ${rs(c.value)}; ${rs(fee)} went to the admin account.` });
  }

  // Creator withdraws: the creator's fee is cut from the payout and goes to the admin.
  function withdraw() {
    if (payout <= 0) return setMsg({ tone: "err", text: "Enter the amount to withdraw." });
    if (payout > creatorWallet) return setMsg({ tone: "err", text: `The creator wallet has only ${rs(creatorWallet)}.` });
    const fee = feeFor(payout, creatorPct);
    const net = round2(payout - fee);
    setCreatorWallet((w) => round2(w - payout));
    setCreatorBank((b) => round2(b + net));
    setAdminCreatorFee((a) => round2(a + fee));
    setPayoutText("");
    log([
      { text: `Creator payout of ${rs(payout)}: bank transfer`, from: "Creator wallet", to: "Creator's bank", amount: net, tags: [], tone: "green" },
      { text: `Creator payout of ${rs(payout)}: platform fee (${creatorPct}%)`, from: "Creator wallet", to: "Admin account", amount: fee, tags: ["admin"], tone: "blue" },
    ]);
    setMsg({ tone: "ok", text: `Creator receives ${rs(net)}; ${rs(fee)} platform fee went to the admin account.` });
  }

  function reset() {
    setBrandWallet(10000);
    setSecured(0);
    setCreatorWallet(0);
    setCreatorBank(0);
    setAdminBrandFee(0);
    setAdminCreatorFee(0);
    setCampaigns([]);
    setLedger([]);
    setMsg(null);
    setPayoutText("");
  }

  const adminTotal = round2(adminBrandFee + adminCreatorFee);
  const shown = ledger.filter((e) => tab === "all" || e.tags.includes(tab));
  const previewFee = feeFor(value, brandPct);

  return (
    <div className="pfx">
      <header className="pfx-head">
        <div>
          <span className="pfx-proto">PROTOTYPE · sample money, nothing is saved</span>
          <h2>Platform fee</h2>
          <p>How the fee is taken from brands when a campaign goes live, and from creators every time they withdraw.</p>
        </div>
        <div className="pfx-seg" role="group" aria-label="Theme">
          <button type="button" className={dark ? "on" : ""} onClick={() => setDark(true)}>
            Dark
          </button>
          <button type="button" className={!dark ? "on" : ""} onClick={() => setDark(false)}>
            Light
          </button>
        </div>
      </header>

      {/* 1. What the admin decides */}
      <section className="pfx-card">
        <div className="pfx-card-head">
          <span className="pfx-step">1</span>
          <div>
            <h3>Admin sets the fee</h3>
            <p>Admin → Settings. One percentage for brands, one for creators. Change them and every example below updates.</p>
          </div>
        </div>
        <div className="pfx-settings">
          <label>
            <span>Brand platform fee</span>
            <div className="pfx-pct">
              <input type="number" min={0} max={50} step={0.5} value={brandPct} onChange={(e) => setBrandPct(Math.min(50, Math.max(0, Number(e.target.value) || 0)))} />
              <b>%</b>
            </div>
            <small>Added on top of the campaign value, taken when the campaign goes live.</small>
          </label>
          <label>
            <span>Creator platform fee</span>
            <div className="pfx-pct">
              <input type="number" min={0} max={50} step={0.5} value={creatorPct} onChange={(e) => setCreatorPct(Math.min(50, Math.max(0, Number(e.target.value) || 0)))} />
              <b>%</b>
            </div>
            <small>Cut from the payout every time the creator withdraws.</small>
          </label>
          <div className="pfx-example">
            <div className="pfx-ex-title">Example · a campaign of {rs(value || 0)}</div>
            <div className="pfx-ex-row">
              <span>
                Brand pays <em>({rs(value || 0)} + {rs(previewFee)} fee)</em>
              </span>
              <strong>{rs(round2((value || 0) + previewFee))}</strong>
            </div>
            <div className="pfx-ex-row">
              <span>Creator gets</span>
              <strong>{rs(value || 0)}</strong>
            </div>
            <div className="pfx-ex-row">
              <span>Admin gets from the brand</span>
              <strong className="gold">{rs(previewFee)}</strong>
            </div>
            <div className="pfx-ex-note">+ {creatorPct}% of every creator payout</div>
          </div>
        </div>
      </section>

      {/* Where the money is */}
      <section className="pfx-accounts" aria-label="Accounts">
        <div className="pfx-acc">
          <span className="pfx-acc-ic">
            <Icon name="wallet" size={16} />
          </span>
          <small>Brand wallet</small>
          <b>{rs(brandWallet)}</b>
          <button type="button" className="pfx-link" onClick={() => setBrandWallet((w) => w + 5000)}>
            + Top up ₹5,000
          </button>
        </div>
        <div className="pfx-acc secured">
          <span className="pfx-acc-ic">
            <Icon name="lock" size={16} />
          </span>
          <small>Secured amount</small>
          <b>{rs(secured)}</b>
          <em>Held for live campaigns · admin can see it</em>
        </div>
        <div className="pfx-acc">
          <span className="pfx-acc-ic">
            <Icon name="creators" size={16} />
          </span>
          <small>Creator wallet</small>
          <b>{rs(creatorWallet)}</b>
          <em>{rs(creatorBank)} paid out to the bank so far</em>
        </div>
        <div className="pfx-acc admin">
          <span className="pfx-acc-ic">
            <Icon name="admin" size={16} />
          </span>
          <small>Admin account · platform fees</small>
          <b>{rs(adminTotal)}</b>
          <em>
            {rs(adminBrandFee)} from brands · {rs(adminCreatorFee)} from creators
          </em>
        </div>
      </section>

      {msg && (
        <div className={`pfx-msg ${msg.tone}`} role="status">
          <Icon name={msg.tone === "ok" ? "check" : "info"} size={14} /> {msg.text}
        </div>
      )}

      <div className="pfx-cols">
        {/* 2. Brand side */}
        <section className="pfx-card">
          <div className="pfx-card-head">
            <span className="pfx-step">2</span>
            <div>
              <h3>Brand: campaign goes live</h3>
              <p>Campaign value + brand fee leave the brand wallet and wait in Secured amount. When the work is done, the creator and the admin are paid from it.</p>
            </div>
          </div>
          <div className="pfx-form">
            <label>
              Campaign
              <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} />
            </label>
            <label>
              Value (₹)
              <input type="number" min={1} value={valueText} onChange={(e) => setValueText(e.target.value)} />
            </label>
            <button type="button" className="pfx-btn" onClick={createCampaign}>
              <Icon name="plus" size={13} /> Add
            </button>
          </div>

          {campaigns.length === 0 ? (
            <p className="pfx-empty">No campaign yet. Add one above (try ₹1,000).</p>
          ) : (
            <ul className="pfx-camps">
              {campaigns.map((c) => {
                const fee = c.fee ?? feeFor(c.value, brandPct);
                return (
                  <li key={c.id} className={`st-${c.status}`}>
                    <div className="pfx-camp-top">
                      <b>{c.title}</b>
                      <span className={`pfx-badge ${c.status}`}>{STATUS_LABEL[c.status]}</span>
                    </div>
                    <div className="pfx-camp-nums">
                      <span>
                        Value <b>{rs(c.value)}</b>
                      </span>
                      <span>
                        Platform fee <b>{rs(fee)}</b>
                        {c.fee === null && <em> (locked when live)</em>}
                      </span>
                      <span>
                        Brand pays <b>{rs(round2(c.value + fee))}</b>
                      </span>
                    </div>
                    {c.status === "draft" && (
                      <button type="button" className="pfx-btn gold" onClick={() => goLive(c)}>
                        Go live · secure {rs(round2(c.value + fee))}
                      </button>
                    )}
                    {c.status === "live" && (
                      <button type="button" className="pfx-btn gold" onClick={() => complete(c)}>
                        Work completed · release payment
                      </button>
                    )}
                    {c.status === "done" && (
                      <p className="pfx-done">
                        Creator got {rs(c.value)} · admin got {rs(c.fee ?? 0)}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* 3. Creator side */}
        <section className="pfx-card">
          <div className="pfx-card-head">
            <span className="pfx-step">3</span>
            <div>
              <h3>Creator: payout from Brand Deals</h3>
              <p>Every time the creator withdraws, the creator fee is cut from that payout and goes straight to the admin account.</p>
            </div>
          </div>
          <div className="pfx-form two">
            <label>
              Withdraw (₹)
              <input type="number" min={0} placeholder={`up to ${rs(creatorWallet)}`} value={payoutText} onChange={(e) => setPayoutText(e.target.value)} />
            </label>
            <button type="button" className="pfx-btn" onClick={() => setPayoutText(String(creatorWallet))} disabled={creatorWallet <= 0}>
              All
            </button>
          </div>
          <dl className="pfx-break">
            <dt>Payout requested</dt>
            <dd>{rs(payout)}</dd>
            <dt>Platform fee ({creatorPct}%)</dt>
            <dd className="neg">− {rs(feeFor(payout, creatorPct))}</dd>
            <dt className="strong">Creator receives in bank</dt>
            <dd className="strong">{rs(round2(payout - feeFor(payout, creatorPct)))}</dd>
          </dl>
          <button type="button" className="pfx-btn gold wide" onClick={withdraw} disabled={creatorWallet <= 0}>
            Withdraw
          </button>
          {creatorWallet <= 0 && <p className="pfx-empty">The creator wallet is empty. Complete a campaign first.</p>}
        </section>
      </div>

      {/* 4. What the admin sees */}
      <section className="pfx-card">
        <div className="pfx-card-head">
          <span className="pfx-step">4</span>
          <div>
            <h3>Admin sees every movement</h3>
            <p>Secured amounts show what is held for brands; the Admin account shows every fee that arrived.</p>
          </div>
          <div className="pfx-tabs" role="tablist">
            {(["all", "secured", "admin"] as const).map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
                {t === "all" ? "All" : t === "secured" ? "Secured amount" : "Admin account"}
              </button>
            ))}
          </div>
        </div>
        {shown.length === 0 ? (
          <p className="pfx-empty">Nothing here yet.</p>
        ) : (
          <div className="pfx-table">
            <div className="pfx-row head">
              <span>#</span>
              <span>What happened</span>
              <span>From → To</span>
              <span className="r">Amount</span>
            </div>
            {shown.map((e) => (
              <div className="pfx-row" key={e.n}>
                <span className="mut">{e.n}</span>
                <span>{e.text}</span>
                <span className="route">
                  {e.from} <Icon name="arrowRight" size={11} /> <i className={e.tone}>{e.to}</i>
                </span>
                <b className="r">{rs(e.amount)}</b>
              </div>
            ))}
          </div>
        )}
        <div className="pfx-foot">
          <button type="button" className="pfx-link" onClick={reset}>
            Reset the demo
          </button>
        </div>
      </section>
    </div>
  );
}
