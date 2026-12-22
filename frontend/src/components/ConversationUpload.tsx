import { useState, useCallback } from "react";
import { api } from "../api/client";
import type { Lead } from "../types/sales";
import { MicIcon, CloudIcon, CheckIcon, RefreshIcon, UserIcon } from "./Icons";

interface ConversationUploadProps {
  leads: Lead[];
  onNotify: (msg: string) => void;
}

export function ConversationUpload({
  leads,
  onNotify,
}: ConversationUploadProps) {
  const [selectedLeadId, setSelectedLeadId] = useState<number | null>(
    leads.length > 0 ? leads[0].id : null
  );
  const [meetingTitle, setMeetingTitle] = useState("");
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [transcript, setTranscript] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (!file) { setAudioFile(null); return; }
    const ext = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
    if (![".mp3", ".wav", ".m4a", ".flac"].includes(ext)) {
      setError("Invalid file type. Allowed: .mp3, .wav, .m4a, .flac");
      setAudioFile(null);
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setError("File size exceeds 25 MB limit.");
      setAudioFile(null);
      return;
    }
    setError(null);
    setAudioFile(file);
  }, []);

  const handleUpload = useCallback(async () => {
    if (!selectedLeadId) { setError("Please select a prospect."); return; }
    if (!meetingTitle.trim()) { setError("Please enter a meeting title."); return; }
    if (!audioFile) { setError("Please select an audio file."); return; }
    setError(null);
    setUploading(true);
    try {
      const res = await api.uploadConversation(selectedLeadId, meetingTitle.trim(), audioFile);
      setConversationId(res.conversation_id);
      setTranscript(null);
      onNotify("Conversation audio uploaded successfully.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload conversation.");
    } finally {
      setUploading(false);
    }
  }, [selectedLeadId, meetingTitle, audioFile, onNotify]);

  const handleTranscribe = useCallback(async () => {
    if (!conversationId) return;
    setError(null);
    setTranscribing(true);
    try {
      const res = await api.transcribeConversation(conversationId);
      setTranscript(res.transcript);
      onNotify("Transcription completed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Transcription failed.");
    } finally {
      setTranscribing(false);
    }
  }, [conversationId, onNotify]);

  return (
    <section className="panel" aria-label="Conversation upload & transcription">
      <div className="panel-header">
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <MicIcon size={18} style={{ color: "var(--accent-ink)" }} />
          <div>
            <h3 className="panel-title">Conversation Upload & Transcription</h3>
            <p className="panel-subtitle">
              Upload a sales call or meeting audio file and generate a searchable
              transcript with Groq Whisper.
            </p>
          </div>
        </div>
      </div>

      <div className="panel-body" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 18 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="form-field">
            <span className="form-label">Prospect</span>
            <select
              className="form-select"
              value={String(selectedLeadId ?? "")}
              onChange={(e) => setSelectedLeadId(Number(e.target.value) || null)}
            >
              <option value="">Select a prospect...</option>
              {leads.map((lead) => (
                <option key={lead.id} value={lead.id}>
                  {lead.company_name} ({lead.industry})
                </option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <span className="form-label">Meeting title</span>
            <input
              className="form-input"
              type="text"
              placeholder="Q3 Discovery Call with Acme Corp"
              value={meetingTitle}
              onChange={(e) => setMeetingTitle(e.target.value)}
            />
          </div>

          <div className="form-field">
            <span className="form-label">Audio file (MP3, WAV, M4A, FLAC)</span>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <input
                type="file"
                accept=".mp3,.wav,.m4a,.flac"
                className="form-input"
                style={{ padding: 0, height: "auto", background: "transparent", border: "none", flex: 1 }}
                onChange={handleFileChange}
              />
              {audioFile && (
                <span style={{ fontSize: "var(--text-xs)", color: "var(--signal-positive)", fontWeight: 600 }}>
                  {audioFile.name} ({(audioFile.size / 1024 / 1024).toFixed(2)} MB)
                </span>
              )}
            </div>
            <span style={{ fontSize: "var(--text-xs)", color: "var(--ink-muted)" }}>Max 25 MB</span>
          </div>

          {error && (
            <div className="alert-banner alert-error" role="alert">
              <span>{error}</span>
            </div>
          )}

          <div style={{ display: "flex", gap: 10 }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={uploading || !selectedLeadId || !meetingTitle.trim() || !audioFile}
              onClick={handleUpload}
            >
              {uploading ? (
                <>
                  <RefreshIcon size={14} style={{ animation: "spin 1s linear infinite" }} />
                  Uploading...
                </>
              ) : (
                <>
                  <CloudIcon size={15} />
                  Upload Conversation
                </>
              )}
            </button>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {conversationId ? (
            <>
              <div className="alert-banner alert-info" role="alert">
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <CheckIcon size={15} />
                  <span>
                    Conversation <strong>#{conversationId}</strong> ready for transcription
                  </span>
                </div>
              </div>

              <button
                type="button"
                className="btn btn-primary"
                disabled={transcribing}
                onClick={handleTranscribe}
              >
                {transcribing ? (
                  <>
                    <RefreshIcon size={14} style={{ animation: "spin 1s linear infinite" }} />
                    Transcribing...
                  </>
                ) : (
                  <>
                    <MicIcon size={15} />
                    Generate Transcript
                  </>
                )}
              </button>
            </>
          ) : null}

          {transcript && (
            <div style={{ border: "1px solid var(--border-hairline)", borderRadius: "var(--radius-md)", background: "var(--bg-surface-subtle)", overflow: "hidden" }}>
              <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--border-hairline)", background: "var(--bg-surface)", fontWeight: 700, fontSize: "var(--text-sm)", color: "var(--ink-primary)" }}>
                Transcript — Conversation #{conversationId}
              </div>
              <div style={{ padding: "16px 20px", fontSize: "var(--text-sm)", lineHeight: 1.6, color: "var(--ink-primary)", whiteSpace: "pre-wrap", maxHeight: 400, overflowY: "auto" }}>
                {transcript}
              </div>
            </div>
          )}
        </div>
      </div>

      {conversationId && !transcript && !transcribing && (
        <div style={{ marginTop: 14, display: "flex", justifyContent: "flex-end" }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setConversationId(null);
              setTranscript(null);
              setAudioFile(null);
            }}
          >
            <UserIcon size={14} />
            Upload another
          </button>
        </div>
      )}
    </section>
  );
}