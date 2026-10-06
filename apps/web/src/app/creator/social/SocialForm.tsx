"use client";

import { useActionState, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { upsertSocialAccount, connectYoutubeChannel, type ActionState } from "./actions";

const PLATFORMS = ["Instagram", "Facebook", "YouTube", "LinkedIn", "TikTok", "X", "Pinterest", "Snapchat", "Website"];
const YOUTUBE = "YouTube";
const OAUTH_PLATFORMS = new Set(["Instagram", "Facebook"]);

function optionLabel(p: string) {
  if (p === YOUTUBE || OAUTH_PLATFORMS.has(p)) return `${p} — verified`;
  return p;
}

export function SocialForm({ code }: { code: string }) {
  const [platform, setPlatform] = useState("Instagram");
  const [copied, setCopied] = useState(false);
  const [manualState, manualAction, manualPending] = useActionState<ActionState, FormData>(upsertSocialAccount, undefined);
  const [ytState, ytAction, ytPending] = useActionState<ActionState, FormData>(connectYoutubeChannel, undefined);

  const isYoutube = platform === YOUTUBE;
  const isOauth = OAUTH_PLATFORMS.has(platform);
  const state = isYoutube ? ytState : manualState;
  const pending = isYoutube ? ytPending : manualPending;

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked — the code is on screen to copy by hand */
    }
  }

  return (
    <div className="idn-form">
      <div className="field">
        <label htmlFor="platform">Platform</label>
        <select id="platform" value={platform} onChange={(e) => setPlatform(e.target.value)} autoComplete="off">
          {PLATFORMS.map((p) => (
            <option key={p} value={p}>
              {optionLabel(p)}
            </option>
          ))}
        </select>
      </div>

      {isOauth ? (
        <div className="idn-panel">
          <div className="idn-panel-head">
            <span className="idn-ic sm">
              <Icon name="shield" size={16} />
            </span>
            <div>
              <b>Verified login required</b>
              <small>Log in with the account itself — it proves the channel is yours and can&apos;t be linked to a second BrandGills profile.</small>
            </div>
          </div>
          {platform === "Instagram" ? (
            <>
              <p className="text-sm text-muted">
                Log in directly with your Instagram Business or Creator account — no Facebook Page needed. Since the Meta app is still in Development mode, this only works for accounts added as Testers in the BrandGills Meta App
                Dashboard until App Review passes.
              </p>
              <a href="/api/auth/instagram/connect" className="btn btn-gold">
                <Icon name="shield" size={14} /> Verify &amp; connect Instagram
              </a>
            </>
          ) : (
            <>
              <p className="text-sm text-muted">
                Connects a Facebook Page you manage, via Meta&apos;s official login. Same Development-mode limitation applies — only Testers added in the Meta App Dashboard can connect for now.
              </p>
              <a href="/api/auth/meta/connect" className="btn btn-gold">
                <Icon name="shield" size={14} /> Verify &amp; connect via Facebook
              </a>
            </>
          )}
        </div>
      ) : (
        <form action={isYoutube ? ytAction : manualAction}>
          {state?.error && <div className="auth-error">{state.error}</div>}
          {state?.success && (
            <div className="badge badge-success mb-16" style={{ display: "flex" }}>
              {state.success}
            </div>
          )}

          <input type="hidden" name="platform" value={platform} />

          {isYoutube ? (
            <>
              <div className="idn-panel">
                <div className="idn-panel-head">
                  <span className="idn-ic sm">
                    <Icon name="shield" size={16} />
                  </span>
                  <div>
                    <b>Prove this channel is yours</b>
                    <small>Takes about a minute. Only the channel owner can edit its description.</small>
                  </div>
                </div>
                <ol className="idn-steps">
                  <li>
                    <span>1</span> Copy your code
                    <button type="button" className="idn-code" onClick={copyCode} title="Copy code">
                      <code>{code}</code>
                      <Icon name={copied ? "check" : "copy"} size={13} />
                    </button>
                  </li>
                  <li>
                    <span>2</span> Paste it anywhere in your YouTube channel description (YouTube Studio → Customization → Basic info) and save
                  </li>
                  <li>
                    <span>3</span> Enter your channel below and press <b>Verify &amp; Connect</b> — you can remove the code afterwards
                  </li>
                </ol>
              </div>
              <div className="field">
                <label htmlFor="channel_input">Channel Handle or URL</label>
                <input id="channel_input" name="channel_input" type="text" placeholder="@yourchannel or youtube.com/@yourchannel" required />
                <div className="hint">Followers and engagement are fetched automatically from YouTube — no manual entry.</div>
              </div>
            </>
          ) : (
            <>
              <div className="idn-note">
                <Icon name="info" size={14} />
                <span>
                  {platform} can&apos;t be verified automatically, so it shows as <b>Self-reported</b>. The same handle can still only be used on one BrandGills account.
                </span>
              </div>
              <div className="field">
                <label htmlFor="handle">Handle / URL</label>
                <input id="handle" name="handle" type="text" placeholder="@yourhandle" required />
              </div>
              <div className="input-row">
                <div className="field">
                  <label htmlFor="followers">Followers</label>
                  <input id="followers" name="followers" type="number" min="0" placeholder="15000" />
                </div>
                <div className="field">
                  <label htmlFor="engagement">Engagement %</label>
                  <input id="engagement" name="engagement" type="number" min="0" step="0.1" placeholder="5.4" />
                </div>
              </div>
            </>
          )}

          <button className="btn btn-gold" type="submit" disabled={pending}>
            {pending ? (isYoutube ? "Verifying…" : "Saving…") : isYoutube ? "Verify & Connect" : "Connect / Update"}
          </button>
        </form>
      )}
    </div>
  );
}
