"use client";

import { useActionState, useState } from "react";
import { upsertSocialAccount, connectYoutubeChannel, type ActionState } from "./actions";

const PLATFORMS = ["Instagram", "Facebook", "YouTube", "LinkedIn", "TikTok", "X", "Pinterest", "Snapchat", "Website"];
const AUTO_SYNCED_PLATFORMS = new Set(["YouTube"]);
const OAUTH_PLATFORMS = new Set(["Instagram", "Facebook"]);

export function SocialForm() {
  const [platform, setPlatform] = useState("Instagram");
  const [manualState, manualAction, manualPending] = useActionState<ActionState, FormData>(upsertSocialAccount, undefined);
  const [ytState, ytAction, ytPending] = useActionState<ActionState, FormData>(connectYoutubeChannel, undefined);

  const isAutoSynced = AUTO_SYNCED_PLATFORMS.has(platform);
  const isOauth = OAUTH_PLATFORMS.has(platform);
  const state = isAutoSynced ? ytState : manualState;
  const pending = isAutoSynced ? ytPending : manualPending;

  return (
    <div>
      <div className="field">
        <label htmlFor="platform">Platform</label>
        <select id="platform" value={platform} onChange={(e) => setPlatform(e.target.value)} autoComplete="off">
          {PLATFORMS.map((p) => (
            <option key={p} value={p}>
              {p}
              {AUTO_SYNCED_PLATFORMS.has(p) || OAUTH_PLATFORMS.has(p) ? " (auto-synced)" : ""}
            </option>
          ))}
        </select>
      </div>

      {isOauth ? (
        <div>
          {platform === "Instagram" ? (
            <>
              <p className="text-sm text-muted mb-16">
                Log in directly with your Instagram Business or Creator account — no Facebook Page needed.
                Since the Meta app is still in Development mode, this only works for accounts added as
                Testers in the BrandGills Meta App Dashboard until App Review passes.
              </p>
              <a href="/api/auth/instagram/connect" className="btn btn-gold">
                Connect Instagram
              </a>
            </>
          ) : (
            <>
              <p className="text-sm text-muted mb-16">
                Connects a Facebook Page you manage, via Meta&apos;s official login. Same Development-mode
                limitation applies — only Testers added in the Meta App Dashboard can connect for now.
              </p>
              <a href="/api/auth/meta/connect" className="btn btn-gold">
                Connect via Facebook
              </a>
            </>
          )}
        </div>
      ) : (
        <form action={isAutoSynced ? ytAction : manualAction}>
          {state?.error && <div className="auth-error">{state.error}</div>}
          {state?.success && (
            <div className="badge badge-success mb-16" style={{ display: "flex" }}>
              {state.success}
            </div>
          )}

          <input type="hidden" name="platform" value={platform} />

          {isAutoSynced ? (
            <div className="field">
              <label htmlFor="channel_input">Channel Handle or URL</label>
              <input
                id="channel_input"
                name="channel_input"
                type="text"
                placeholder="@yourchannel or youtube.com/@yourchannel"
                required
              />
              <div className="hint">
                Followers and engagement are fetched automatically from YouTube — no manual entry.
              </div>
            </div>
          ) : (
            <>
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
              <div className="hint mb-16">Self-reported for now — {platform} doesn&apos;t offer public follower/engagement APIs.</div>
            </>
          )}

          <button className="btn btn-gold" type="submit" disabled={pending}>
            {pending ? "Connecting…" : isAutoSynced ? "Fetch & Connect" : "Connect / Update"}
          </button>
        </form>
      )}
    </div>
  );
}
