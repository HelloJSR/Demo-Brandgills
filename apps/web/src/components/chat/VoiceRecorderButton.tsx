"use client";

import { useRef, useState, useTransition } from "react";
import { sendChatFile } from "@/lib/actions/collaboration";
import { Icon } from "@/components/icons/Icon";

function fmtTime(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function VoiceRecorderButton({ collaborationId }: { collaborationId: string }) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  function stopStreamAndTimer() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
  }

  function uploadVoiceNote(blob: Blob) {
    startTransition(async () => {
      const file = new File([blob], `voice-message-${Date.now()}.webm`, { type: blob.type || "audio/webm" });
      const formData = new FormData();
      formData.set("collaboration_id", collaborationId);
      formData.set("kind", "voice");
      formData.set("file", file);
      const result = await sendChatFile(undefined, formData);
      if (result?.error) setError(result.error);
    });
  }

  async function startRecording() {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        stopStreamAndTimer();
        if (blob.size > 0) uploadVoiceNote(blob);
      };
      recorder.start();
      recorderRef.current = recorder;
      setSeconds(0);
      setRecording(true);
      timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch {
      setError("Microphone access is needed to record a voice message.");
    }
  }

  function stopAndSend() {
    setRecording(false);
    recorderRef.current?.stop();
  }

  function cancelRecording() {
    setRecording(false);
    if (recorderRef.current) {
      recorderRef.current.onstop = () => stopStreamAndTimer();
      recorderRef.current.stop();
    }
  }

  if (recording) {
    return (
      <div className="voice-recorder">
        <span className="voice-recorder-dot" />
        <span className="voice-recorder-time">{fmtTime(seconds)}</span>
        <button type="button" className="icon-btn" style={{ width: 26, height: 26 }} title="Cancel" onClick={cancelRecording}>
          <Icon name="close" size={12} />
        </button>
        <button type="button" className="icon-btn voice-recorder-stop" style={{ width: 26, height: 26 }} title="Stop and send" onClick={stopAndSend}>
          <Icon name="stopCircle" size={13} />
        </button>
      </div>
    );
  }

  return (
    <div style={{ position: "relative" }}>
      <button
        type="button"
        className="icon-btn chat-quick-action"
        style={{ width: 32, height: 32 }}
        title="Record a voice message"
        disabled={pending}
        onClick={startRecording}
      >
        <Icon name="mic" size={15} />
      </button>
      {error && <div className="unlock-error">{error}</div>}
    </div>
  );
}
