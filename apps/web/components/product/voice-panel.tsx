"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type {
  AuthSession,
  ProductDetail,
  ProductVoiceState,
  VoiceRecordingView,
  VoiceTranscriptView
} from "@eco/contracts";
import {
  applyCandidates,
  extractTranscript,
  getProductVoice,
  manualTranscript,
  retranscribeRecording,
  updateTranscript,
  uploadRecording
} from "../../lib/product-api";
import styles from "./product.module.css";

const recordingLabels: Record<VoiceRecordingView["status"], string> = {
  uploaded: "等待转写",
  normalizing: "正在规范化音频",
  transcribing: "正在转写",
  ready: "转写就绪",
  failed: "转写失败"
};

const fieldLabels: Record<string, string> = {
  name: "商品名称",
  shape: "商品形态",
  colors: "颜色",
  lengthCm: "长度",
  widthCm: "宽度",
  heightCm: "高度",
  capacityLiters: "容量",
  outerMaterial: "外层面料",
  insulationMaterial: "隔热层",
  liningMaterial: "内衬",
  durationHours: "保温/保冷时长",
  currentPriceMinor: "售价",
  useScenes: "使用场景"
};

export function VoicePanel({
  product,
  session,
  onProductUpdated
}: {
  product: ProductDetail;
  session: AuthSession;
  onProductUpdated: (product: ProductDetail) => void;
}) {
  const [voice, setVoice] = useState<ProductVoiceState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busyTranscriptId, setBusyTranscriptId] = useState<string | null>(null);
  const [selectedCandidates, setSelectedCandidates] = useState<Record<string, string[]>>({});
  const [editedTexts, setEditedTexts] = useState<Record<string, string>>({});
  const [manualText, setManualText] = useState("");
  const fileInputId = useId();
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const load = useCallback(async (): Promise<void> => {
    try {
      const state = await getProductVoice(product.id);
      setVoice(state);
      setEditedTexts((current) => {
        const next = { ...current };
        for (const transcript of state.transcripts) {
          next[transcript.id] ??= transcript.editedText;
        }
        return next;
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "无法读取语音状态");
    }
  }, [product.id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const active = voice?.recordings.some((recordingItem) =>
      ["uploaded", "normalizing", "transcribing"].includes(recordingItem.status)
    );
    if (active !== true) {
      return;
    }

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void load();
      }
    }, 2_000);

    return () => window.clearInterval(timer);
  }, [voice, load]);

  async function startRecording(): Promise<void> {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("当前浏览器不支持录音，请改用上传音频文件。");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm"
        });
        setRecording(false);
        if (blob.size > 0) {
          void upload(blob);
        }
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setError("无法访问麦克风，请检查浏览器权限。");
    }
  }

  function stopRecording(): void {
    recorderRef.current?.stop();
    recorderRef.current = null;
  }

  async function upload(blob: Blob): Promise<void> {
    setUploading(true);
    setError(null);
    try {
      await uploadRecording(
        product.id,
        blob,
        `recording.${blob.type.includes("ogg") ? "ogg" : "webm"}`,
        session.csrfToken
      );
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "录音上传失败");
    } finally {
      setUploading(false);
    }
  }

  async function uploadFile(file: File | undefined): Promise<void> {
    if (file === undefined) {
      return;
    }
    setUploading(true);
    setError(null);
    try {
      await uploadRecording(
        product.id,
        file,
        file.name,
        session.csrfToken
      );
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "音频上传失败");
    } finally {
      setUploading(false);
    }
  }

  async function retry(recordingItem: VoiceRecordingView): Promise<void> {
    setError(null);
    try {
      await retranscribeRecording(recordingItem.id, session.csrfToken);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "无法重新转写");
    }
  }

  async function createManual(recordingItem: VoiceRecordingView): Promise<void> {
    if (manualText.trim().length === 0) {
      setError("请先输入转写文本。");
      return;
    }
    setError(null);
    try {
      await manualTranscript(recordingItem.id, manualText.trim(), session.csrfToken);
      setManualText("");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "无法保存手动文本");
    }
  }

  async function saveTranscript(transcript: VoiceTranscriptView): Promise<void> {
    setBusyTranscriptId(transcript.id);
    setError(null);
    try {
      await updateTranscript(
        transcript.id,
        editedTexts[transcript.id] ?? transcript.editedText,
        session.csrfToken
      );
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "无法保存转写文本");
    } finally {
      setBusyTranscriptId(null);
    }
  }

  async function extract(transcript: VoiceTranscriptView): Promise<void> {
    setBusyTranscriptId(transcript.id);
    setError(null);
    try {
      await extractTranscript(transcript.id, session.csrfToken);
      setSelectedCandidates((current) => ({
        ...current,
        [transcript.id]: []
      }));
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "无法抽取事实候选");
    } finally {
      setBusyTranscriptId(null);
    }
  }

  async function apply(transcript: VoiceTranscriptView): Promise<void> {
    const selected = selectedCandidates[transcript.id] ?? [];
    if (selected.length === 0) {
      setError("请选择至少一项事实候选。");
      return;
    }
    setBusyTranscriptId(transcript.id);
    setError(null);
    try {
      const updated = await applyCandidates(
        transcript.id,
        selected,
        product.revision,
        session.csrfToken
      );
      onProductUpdated(updated);
      setSelectedCandidates((current) => ({
        ...current,
        [transcript.id]: []
      }));
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "无法确认事实");
    } finally {
      setBusyTranscriptId(null);
    }
  }

  function toggleCandidate(transcriptId: string, candidateId: string): void {
    setSelectedCandidates((current) => {
      const selected = current[transcriptId] ?? [];
      return {
        ...current,
        [transcriptId]: selected.includes(candidateId)
          ? selected.filter((id) => id !== candidateId)
          : [...selected, candidateId]
      };
    });
  }

  return (
    <section className={styles.panel}>
      <div className={styles.panelHeading}>
        <div>
          <p className={styles.eyebrow}>Voice intake</p>
          <h2>语音补充与事实确认</h2>
          <p>
            录音会规范化为 16 kHz 单声道 OGG Opus，并转写为中文。确认后的候选才会写入商品事实。
          </p>
        </div>
        <div className={styles.recordActions}>
          <input
            id={fileInputId}
            className={styles.srOnly}
            type="file"
            accept="audio/wav,audio/mpeg,audio/ogg,audio/opus,audio/webm,audio/mp4,audio/aac"
            onChange={(event) => void uploadFile(event.target.files?.[0])}
          />
          <label className={styles.secondaryButton} htmlFor={fileInputId}>
            上传音频
          </label>
          <button
            className={recording ? styles.dangerButton : styles.primaryButton}
            type="button"
            onClick={() => (recording ? stopRecording() : void startRecording())}
            disabled={uploading}
          >
            {recording ? "停止录音" : uploading ? "上传中…" : "开始录音"}
          </button>
        </div>
      </div>

      {error !== null ? (
        <p className={styles.errorBanner} role="alert">
          {error}
        </p>
      ) : null}

      {voice === null ? (
        <p className={styles.muted}>正在读取录音…</p>
      ) : voice.recordings.length === 0 ? (
        <p className={styles.muted}>还没有录音。可以口述容量、材质、保温和价格。</p>
      ) : (
        <div className={styles.recordingList}>
          {voice.recordings.map((recordingItem) => {
            const transcript = voice.transcripts.find(
              (item) => item.recordingId === recordingItem.id
            );
            const selected = selectedCandidates[transcript?.id ?? ""] ?? [];

            return (
              <article className={styles.recordingCard} key={recordingItem.id}>
                <div className={styles.recordingHeader}>
                  <div>
                    <strong>{recordingLabels[recordingItem.status]}</strong>
                    <span>
                      {recordingItem.durationMs === null
                        ? "时长未知"
                        : `${Math.ceil(recordingItem.durationMs / 1_000)} 秒`}
                      {" · "}
                      {recordingItem.mimeType}
                    </span>
                  </div>
                  <span className={styles.statusPill} data-status={recordingItem.status}>
                    {recordingItem.status}
                  </span>
                </div>

                <audio controls preload="none" src={recordingItem.audioUrl}>
                  你的浏览器不支持音频播放。
                </audio>

                {recordingItem.status === "failed" ? (
                  <div className={styles.recordingFailure}>
                    <p>
                      转写失败：{recordingItem.errorCode ?? "未知错误"}。原始录音已保留。
                    </p>
                    <button
                      className={styles.textButton}
                      type="button"
                      onClick={() => void retry(recordingItem)}
                    >
                      重新转写
                    </button>
                    <label className={styles.field}>
                      <span>手动输入转写</span>
                      <textarea
                        rows={3}
                        value={manualText}
                        onChange={(event) => setManualText(event.target.value)}
                      />
                    </label>
                    <button
                      className={styles.secondaryButton}
                      type="button"
                      onClick={() => void createManual(recordingItem)}
                    >
                      保存手动文本
                    </button>
                  </div>
                ) : null}

                {transcript !== undefined ? (
                  <div className={styles.transcript}>
                    <label className={styles.field}>
                      <span>当前转写</span>
                      <textarea
                        rows={4}
                        value={editedTexts[transcript.id] ?? transcript.editedText}
                        onChange={(event) =>
                          setEditedTexts((current) => ({
                            ...current,
                            [transcript.id]: event.target.value
                          }))
                        }
                      />
                    </label>
                    <div className={styles.inlineActions}>
                      <button
                        className={styles.secondaryButton}
                        type="button"
                        onClick={() => void saveTranscript(transcript)}
                        disabled={busyTranscriptId === transcript.id}
                      >
                        保存转写
                      </button>
                      <button
                        className={styles.secondaryButton}
                        type="button"
                        onClick={() => void extract(transcript)}
                        disabled={busyTranscriptId === transcript.id}
                      >
                        重新抽取事实
                      </button>
                    </div>

                    {transcript.candidates.length === 0 ? (
                      <p className={styles.muted}>
                        还没有事实候选。可以修改转写后重新抽取，或直接在资料页填写。
                      </p>
                    ) : (
                      <div className={styles.candidates}>
                        <h3>事实候选</h3>
                        {transcript.candidates.map((candidate) => (
                          <label className={styles.candidate} key={candidate.id}>
                            <input
                              type="checkbox"
                              checked={selected.includes(candidate.id)}
                              onChange={() =>
                                toggleCandidate(transcript.id, candidate.id)
                              }
                            />
                            <span>
                              <strong>
                                {fieldLabels[candidate.fieldKey] ?? candidate.fieldKey}
                              </strong>
                              <span>
                                {Array.isArray(candidate.value)
                                  ? candidate.value.join("、")
                                  : String(candidate.value)}
                              </span>
                              <small>证据：{candidate.evidenceText}</small>
                            </span>
                          </label>
                        ))}
                        <button
                          className={styles.primaryButton}
                          type="button"
                          onClick={() => void apply(transcript)}
                          disabled={
                            selected.length === 0 ||
                            busyTranscriptId === transcript.id
                          }
                        >
                          确认选中候选
                        </button>
                      </div>
                    )}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
