"use client";

import { useActionState, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { LIVE_PLATFORMS } from "@/components/creator/SocialPlatformCard";
import { upsertSocialAccount, connectYoutubeChannel, updateVerifiedStats, type ActionState } from "./actions";

const YOUTUBE = "YouTube";
const SNAPCHAT = "Snapchat";
const TIKTOK = "TikTok";
// Platforms with a login that proves ownership and pulls the numbers in, plus the self-reported fallback.
const LOGIN_PLATFORMS: Record<string, { href: string }> = {
  [TIKTOK]: { href: "/api/auth/tiktok/connect" },
  X: { href: "/api/auth/x/connect" },
};
const OAUTH_PLATFORMS = new Set(["Instagram", "Facebook"]);

/** Connect flow for one platform (the platform card it was opened from). */
export function SocialForm({ platform, code, verified = false, onDone }: { platform: string; code: string; verified?: boolean; onDone?: () => void }) {
  const [copied, setCopied] = useState(false);
  const [manualState, manualAction, manualPending] = useActionState<ActionState, FormData>(upsertSocialAccount, undefined);
  const [ytState, ytAction, ytPending] = useActionState<ActionState, FormData>(connectYoutubeChannel, undefined);
  const [statsState, statsAction, statsPending] = useActionState<ActionState, FormData>(updateVerifiedStats, undefined);

  const isYoutube = platform === YOUTUBE;
  const isSnapchat = platform === SNAPCHAT;
  const login = LIVE_PLATFORMS.includes(platform) ? LOGIN_PLATFORMS[platform] : undefined;
  const isOauth = OAUTH_PLATFORMS.has(platform);
  // Snapchat verified by login: only its numbers are edited here.
  const snapStats = isSnapchat && verified;
  const state = isYoutube ? ytState : snapStats ? statsState : manualState;
  const pending = isYoutube ? ytPending : snapStats ? statsPending : manualPending;

  // Close the popup once a save succeeds — compared during render so it lands
  // in the same commit as the action's result. The card behind it updates.
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state?.success) onDone?.();
  }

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
      ) : login && verified ? (
        <div className="idn-panel">
          <div className="idn-panel-head">
            <span className="idn-ic sm">
              <Icon name="shield" size={16} />
            </span>
            <div>
              <b>Verified with {platform} login</b>
              <small>Your handle and follower count come straight from {platform}. Log in again to refresh them.</small>
            </div>
          </div>
          <a href={login.href} className="btn btn-secondary">
            <Icon name="refresh" size={14} /> Refresh from {platform}
          </a>
        </div>
      ) : snapStats ? (
        <form action={statsAction}>
          {state?.error && <div className="auth-error">{state.error}</div>}
          <input type="hidden" name="platform" value={platform} />
          <div className="idn-note">
            <Icon name="shield" size={14} />
            <span>
              <b>Verified with Snapchat login.</b> Snapchat doesn&apos;t share follower numbers, so add yours here — brands see them on your profile.
            </span>
          </div>
          <div className="input-row">
            <div className="field">
              <label htmlFor="snap_followers">Followers</label>
              <input id="snap_followers" name="followers" type="number" min="0" placeholder="15000" />
            </div>
            <div className="field">
              <label htmlFor="snap_engagement">Engagement %</label>
              <input id="snap_engagement" name="engagement" type="number" min="0" max="100" step="0.1" placeholder="5.4" />
            </div>
          </div>
          <div className="flex gap-8" style={{ flexWrap: "wrap", alignItems: "center" }}>
            <button className="btn btn-gold" type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save numbers"}
            </button>
            <a href="/api/auth/snapchat/connect" className="btn btn-secondary">
              <Icon name="refresh" size={14} /> Re-verify with Snapchat
            </a>
          </div>
        </form>
      ) : (
        <form action={isYoutube ? ytAction : manualAction}>
          {state?.error && <div className="auth-error">{state.error}</div>}
          {isSnapchat && (
            <div className="idn-panel mb-16">
              <div className="idn-panel-head">
                <span className="idn-ic sm">
                  <Icon name="shield" size={16} />
                </span>
                <div>
                  <b>Verify with Snapchat login</b>
                  <small>Log in with Snapchat to prove the account is yours — it gets a Verified owner badge and can&apos;t be linked to a second BrandGills profile.</small>
                </div>
              </div>
              <a href="/api/auth/snapchat/connect" className="btn btn-gold">
                <Icon name="shield" size={14} /> Verify &amp; connect Snapchat
              </a>
              <p className="text-xs text-muted" style={{ margin: "10px 0 0" }}>
                Or add it below as self-reported.
              </p>
            </div>
          )}
          {login && (
            <div className="idn-panel mb-16">
              <div className="idn-panel-head">
                <span className="idn-ic sm">
                  <Icon name="shield" size={16} />
                </span>
                <div>
                  <b>Verify with {platform} login</b>
                  <small>Log in with {platform} to prove the account is yours — your handle and followers are pulled in automatically, and it can&apos;t be linked to a second BrandGills profile.</small>
                </div>
              </div>
              <a href={login.href} className="btn btn-gold">
                <Icon name="shield" size={14} /> Verify &amp; connect {platform}
              </a>
              <p className="text-xs text-muted" style={{ margin: "10px 0 0" }}>
                Or add it below as self-reported.
              </p>
            </div>
          )}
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
                  {isSnapchat ? "Added by hand, Snapchat" : `${platform} can't be verified automatically, so it`} shows as <b>Self-reported</b>. The same handle can still only be used on one BrandGills account.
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
