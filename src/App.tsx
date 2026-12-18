import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, PenLine } from 'lucide-react';
import type { AppSettings, IdeaRecord, OrganizedIdea } from './types';
import {
  exportIdeasAsJson,
  loadIdeas,
  loadSettings,
  saveIdeas,
  saveSettings,
} from './lib/storage';
import { formatDateStamp, generateId, sleep } from './lib/format';
import {
  startAudioRecording,
  type ActiveRecording,
  type AudioChunk,
  type StopRecordingResult,
} from './lib/audio';
import { transcribeAudio } from './services/stt';
import { organizeTranscript } from './services/llm';
import {
  FeishuApiError,
  composeFeishuMarkdown,
  publishIdeaToFeishu,
} from './services/feishu';
import { formatErrorForUser } from './services/errors';
import { Header } from './components/Header';
import { RecorderPanel, type PipelineStep } from './components/RecorderPanel';
import { OrganizedPreview } from './components/OrganizedPreview';
import { HistoryPanel } from './components/HistoryPanel';
import { SettingsModal } from './components/SettingsModal';
import { ToastContainer, type ToastItem } from './components/Toast';

function joinTranscriptParts(base: string, appended: string): string {
  const left = base.trim();
  const right = appended.trim();
  if (!left) return right;
  if (!right) return left;
  return `${left}\n${right}`;
}

export const App: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [ideas, setIdeas] = useState<IdeaRecord[]>(() => loadIdeas());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draftCreatedAt, setDraftCreatedAt] = useState<string>(() => new Date().toISOString());

  const [rawTranscript, setRawTranscript] = useState('');
  const [organized, setOrganized] = useState<OrganizedIdea | null>(null);
  const [audioDurationSec, setAudioDurationSec] = useState(0);
  const [customInstruction, setCustomInstruction] = useState('');
  const [showManualInput, setShowManualInput] = useState(false);

  const [recording, setRecording] = useState(false);
  const [recordingMode, setRecordingMode] = useState<'new' | 'append'>('new');
  const [transcribedChunksCount, setTranscribedChunksCount] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [pipelineStep, setPipelineStep] = useState<PipelineStep>('idle');
  const [publishError, setPublishError] = useState<string | undefined>(undefined);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const activeRecordingRef = useRef<ActiveRecording | null>(null);
  const ideasRef = useRef<IdeaRecord[]>(ideas);
  ideasRef.current = ideas;
  const settingsRef = useRef<AppSettings>(settings);
  settingsRef.current = settings;

  const startingRecordingRef = useRef(false);
  const sessionIdRef = useRef(0);
  const chunkQueueRef = useRef<Promise<void>>(Promise.resolve());
  const sessionBaseTranscriptRef = useRef('');
  const sessionAppendedTextRef = useRef('');
  const sessionTargetRecordIdRef = useRef<string | null>(null);
  const sessionCreatedDraftRef = useRef(false);
  const sessionFailedChunksRef = useRef(0);
  const sessionChunkCountRef = useRef(0);

  const runPublishRef = useRef<
    (
      ideaArg?: OrganizedIdea | null,
      transcriptArg?: string,
      createdAtArg?: string,
      durationArg?: number,
      recordIdArg?: string | null,
      previousStatus?: 'local',
    ) => Promise<void>
  >(async () => undefined);

  const pushToast = useCallback((type: ToastItem['type'], message: string) => {
    const id = generateId();
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Persist settings & theme
  useEffect(() => {
    saveSettings(settings);
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = settings.theme;
    }
  }, [settings]);

  // Persist ideas
  useEffect(() => {
    saveIdeas(ideas);
  }, [ideas]);

  // Keep desktop screen awake during long recordings
  useEffect(() => {
    const bridge = typeof window !== 'undefined' ? window.voiceideaDesktop : undefined;
    if (!bridge?.setRecordingActive) return;
    void bridge.setRecordingActive(recording);
    return () => {
      if (recording) {
        void bridge.setRecordingActive?.(false);
      }
    };
  }, [recording]);

  // Recording timer
  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => {
      const rec = activeRecordingRef.current;
      if (rec) {
        setElapsedSec(Math.floor(rec.getElapsedSec()));
      }
    }, 120);
    return () => clearInterval(timer);
  }, [recording]);

  const currentRecord = useMemo(
    () => (selectedId ? ideas.find((item) => item.id === selectedId) ?? null : null),
    [ideas, selectedId],
  );

  const previewCreatedAt = currentRecord?.createdAt ?? draftCreatedAt;

  const patchRecord = useCallback((id: string, patch: Partial<IdeaRecord>) => {
    const now = new Date().toISOString();
    setIdeas((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch, updatedAt: now } : item)),
    );
  }, []);

  const upsertRecord = useCallback((record: IdeaRecord) => {
    setIdeas((prev) => {
      const idx = prev.findIndex((item) => item.id === record.id);
      if (idx === -1) return [record, ...prev];
      const next = [...prev];
      next[idx] = record;
      return next;
    });
  }, []);

  const resetSessionState = useCallback(() => {
    sessionIdRef.current += 1;
    chunkQueueRef.current = Promise.resolve();
    sessionBaseTranscriptRef.current = '';
    sessionAppendedTextRef.current = '';
    sessionTargetRecordIdRef.current = null;
    sessionCreatedDraftRef.current = false;
    sessionFailedChunksRef.current = 0;
    sessionChunkCountRef.current = 0;
    setTranscribedChunksCount(0);
    setRecordingMode('new');
  }, []);

  const enqueueChunkTranscription = useCallback(
    (sessionId: number, chunk: AudioChunk) => {
      const runChunk = async (attempt: number): Promise<void> => {
        if (sessionId !== sessionIdRef.current) return;
        const currentSettings = settingsRef.current;
        try {
          const text = await transcribeAudio(chunk.blob, currentSettings.stt, {
            demoMode: currentSettings.demoMode,
            prompt: currentSettings.sttPrompt,
            fileName: chunk.fileName,
          });
          if (sessionId !== sessionIdRef.current) return;
          const cleaned = text.trim();
          if (!cleaned) return;

          sessionAppendedTextRef.current = joinTranscriptParts(
            sessionAppendedTextRef.current,
            cleaned,
          );
          const combined = joinTranscriptParts(
            sessionBaseTranscriptRef.current,
            sessionAppendedTextRef.current,
          );
          setRawTranscript(combined);

          const targetId = sessionTargetRecordIdRef.current;
          if (targetId) {
            patchRecord(targetId, { rawTranscript: combined });
          }

          sessionChunkCountRef.current += 1;
          setTranscribedChunksCount(sessionChunkCountRef.current);
        } catch (err) {
          if (attempt === 0) {
            await sleep(1200);
            if (sessionId === sessionIdRef.current) {
              await runChunk(1);
            }
            return;
          }
          if (sessionId !== sessionIdRef.current) return;
          sessionFailedChunksRef.current += 1;
          pushToast('error', `第 ${chunk.index} 段语音转写失败：${formatErrorForUser(err)}`);
        }
      };

      chunkQueueRef.current = chunkQueueRef.current
        .then(() => runChunk(0))
        .catch(() => undefined);
    },
    [patchRecord, pushToast],
  );

  const runOrganize = useCallback(
    async (
      transcriptText: string,
      durationSec: number,
      targetRecordId: string | null,
    ): Promise<void> => {
      const text = transcriptText.trim();
      if (!text) return;

      setPublishError(undefined);
      setPipelineStep('organizing');

      try {
        const result = await organizeTranscript(text, settingsRef.current.llm, {
          demoMode: settingsRef.current.demoMode,
          customInstruction,
        });
        setOrganized(result);

        const now = new Date().toISOString();
        const existing = targetRecordId
          ? ideasRef.current.find((item) => item.id === targetRecordId)
          : null;

        let record: IdeaRecord;
        if (existing) {
          record = {
            ...existing,
            rawTranscript: text,
            organized: result,
            audioDurationSec: durationSec || existing.audioDurationSec,
            updatedAt: now,
          };
          upsertRecord(record);
        } else {
          record = {
            id: generateId(),
            createdAt: now,
            updatedAt: now,
            rawTranscript: text,
            organized: result,
            audioDurationSec: durationSec,
            feishuStatus: 'local',
          };
          upsertRecord(record);
          setSelectedId(record.id);
          setDraftCreatedAt(record.createdAt);
        }

        if (settingsRef.current.feishu.autoSave) {
          await runPublishRef.current(result, text, record.createdAt, durationSec, record.id, 'local');
        } else {
          setPipelineStep('idle');
        }
      } catch (err) {
        setPipelineStep('idle');
        pushToast('error', `AI 整理失败：${formatErrorForUser(err)}`);
      }
    },
    [customInstruction, pushToast, upsertRecord],
  );

  const runPublish = useCallback(
    async (
      ideaArg?: OrganizedIdea | null,
      transcriptArg?: string,
      createdAtArg?: string,
      durationArg?: number,
      recordIdArg?: string | null,
      previousStatus: 'local' = 'local',
    ): Promise<void> => {
      const targetIdea = ideaArg ?? organized;
      const targetTranscript = transcriptArg ?? rawTranscript;
      if (!targetIdea || !targetTranscript.trim()) {
        pushToast('info', '请先完成语音转写或输入内容并整理后再写入飞书。');
        return;
      }

      const now = new Date().toISOString();
      let record =
        (recordIdArg
          ? ideasRef.current.find((item) => item.id === recordIdArg)
          : selectedId
            ? ideasRef.current.find((item) => item.id === selectedId)
            : null) ?? null;

      if (!record) {
        record = {
          id: generateId(),
          createdAt: createdAtArg ?? now,
          updatedAt: now,
          rawTranscript: targetTranscript.trim(),
          organized: targetIdea,
          audioDurationSec: durationArg ?? audioDurationSec,
          feishuStatus: previousStatus,
        };
        upsertRecord(record);
        setSelectedId(record.id);
        setDraftCreatedAt(record.createdAt);
      }

      setPublishError(undefined);
      setPipelineStep('publishing');
      patchRecord(record.id, { feishuStatus: 'syncing', feishuError: undefined });

      try {
        const res = await publishIdeaToFeishu(
          targetIdea,
          targetTranscript,
          record.createdAt,
          settingsRef.current.feishu,
          {
            includeRawTranscript: settingsRef.current.includeRawTranscript,
            demoMode: settingsRef.current.demoMode,
          },
        );
        patchRecord(record.id, {
          feishuStatus: 'synced',
          feishuDocUrl: res.docUrl,
          feishuDocId: res.documentId,
          feishuError: undefined,
        });
        pushToast(
          'success',
          res.demo
            ? '演示模式：已模拟在新文件夹中创建飞书文档'
            : `已成功创建飞书文档《${res.title}》`,
        );
      } catch (err) {
        const message = formatErrorForUser(err);
        setPublishError(message);
        const docUrl = err instanceof FeishuApiError ? err.docUrl : undefined;
        const docId = err instanceof FeishuApiError ? err.documentId : undefined;
        patchRecord(record.id, {
          feishuStatus: 'failed',
          feishuError: message,
          ...(docUrl ? { feishuDocUrl: docUrl } : {}),
          ...(docId ? { feishuDocId: docId } : {}),
        });
        pushToast('error', `写入飞书失败：${message}`);
      } finally {
        setPipelineStep('idle');
      }
    },
    [
      audioDurationSec,
      organized,
      patchRecord,
      pushToast,
      rawTranscript,
      selectedId,
      upsertRecord,
    ],
  );

  runPublishRef.current = runPublish;

  const startRecordingFlow = useCallback(
    async (mode: 'new' | 'append') => {
      if (recording || startingRecordingRef.current) return;
      if (pipelineStep !== 'idle') {
        pushToast('info', '当前正在处理请求，请稍候完成后再录音。');
        return;
      }
      const hasExisting = Boolean(rawTranscript.trim() || organized);
      const effectiveMode: 'new' | 'append' = mode === 'append' && hasExisting ? 'append' : 'new';

      startingRecordingRef.current = true;
      try {
        sessionIdRef.current += 1;
        const sid = sessionIdRef.current;
        sessionAppendedTextRef.current = '';
        sessionFailedChunksRef.current = 0;
        sessionChunkCountRef.current = 0;
        sessionCreatedDraftRef.current = false;
        chunkQueueRef.current = Promise.resolve();
        setTranscribedChunksCount(0);

        const active = await startAudioRecording({
          chunkSeconds: 90,
          onLevel: (level) => setAudioLevel(level),
          onChunk: (chunk) => enqueueChunkTranscription(sid, chunk),
        });

        if (sid !== sessionIdRef.current) {
          active.cancel();
          return;
        }

        if (effectiveMode === 'new') {
          const now = new Date().toISOString();
          const draft: IdeaRecord = {
            id: generateId(),
            createdAt: now,
            updatedAt: now,
            rawTranscript: '',
            organized: null,
            audioDurationSec: 0,
            feishuStatus: 'local',
          };
          upsertRecord(draft);
          setSelectedId(draft.id);
          setDraftCreatedAt(draft.createdAt);
          sessionBaseTranscriptRef.current = '';
          sessionTargetRecordIdRef.current = draft.id;
          sessionCreatedDraftRef.current = true;
          setRawTranscript('');
          setOrganized(null);
          setPublishError(undefined);
          setAudioDurationSec(0);
          setShowManualInput(false);
        } else {
          sessionBaseTranscriptRef.current = rawTranscript;
          sessionTargetRecordIdRef.current = selectedId;
          setPublishError(undefined);
        }

        activeRecordingRef.current = active;
        setRecordingMode(effectiveMode);
        setRecording(true);
        setElapsedSec(0);
      } catch (err) {
        pushToast('error', formatErrorForUser(err));
      } finally {
        startingRecordingRef.current = false;
      }
    },
    [
      enqueueChunkTranscription,
      organized,
      pipelineStep,
      pushToast,
      rawTranscript,
      recording,
      selectedId,
      upsertRecord,
    ],
  );

  const stopRecording = useCallback(async () => {
    const active = activeRecordingRef.current;
    if (!active) return;
    activeRecordingRef.current = null;
    setRecording(false);
    setAudioLevel(0);

    const sid = sessionIdRef.current;
    const modeAtStop = recordingMode;
    const targetId = sessionTargetRecordIdRef.current;
    const createdDraft = sessionCreatedDraftRef.current;
    const baseText = sessionBaseTranscriptRef.current;

    let stopResult: StopRecordingResult;
    try {
      stopResult = await active.stop();
    } catch (err) {
      if (sid === sessionIdRef.current) {
        if (modeAtStop === 'new' && createdDraft && targetId) {
          setIdeas((prev) => prev.filter((item) => item.id !== targetId));
          setSelectedId((prev) => (prev === targetId ? null : prev));
          setRawTranscript('');
          setOrganized(null);
          setAudioDurationSec(0);
        } else if (modeAtStop === 'append') {
          setRawTranscript(baseText);
          if (targetId) patchRecord(targetId, { rawTranscript: baseText });
        }
        if (!/取消/.test(err instanceof Error ? err.message : '')) {
          pushToast('error', formatErrorForUser(err));
        }
        resetSessionState();
      }
      return;
    }

    const totalDuration = stopResult.totalDurationSec;
    setAudioDurationSec(totalDuration);

    setPipelineStep('transcribing');
    for (const chunk of stopResult.chunks) {
      enqueueChunkTranscription(sid, chunk);
    }
    await chunkQueueRef.current;
    if (sid !== sessionIdRef.current) {
      setPipelineStep('idle');
      return;
    }

    const appendedText = sessionAppendedTextRef.current.trim();
    const combined = joinTranscriptParts(baseText, appendedText).trim();
    setRawTranscript(combined);

    if (targetId) {
      const existing = ideasRef.current.find((item) => item.id === targetId);
      const patch: Partial<IdeaRecord> = {
        rawTranscript: combined,
        audioDurationSec: totalDuration || existing?.audioDurationSec || 0,
      };
      if (modeAtStop === 'append' && appendedText) {
        patch.feishuStatus = 'local';
        patch.feishuDocUrl = undefined;
        patch.feishuDocId = undefined;
        patch.feishuError = undefined;
      }
      patchRecord(targetId, patch);
    }

    const failedCount = sessionFailedChunksRef.current;
    if (failedCount > 0) {
      pushToast('error', `有 ${failedCount} 段语音转写失败，已保留其余成功转写的内容`);
    }

    if (!combined) {
      setPipelineStep('idle');
      pushToast('error', '未识别到有效文字，请靠近麦克风重试，或直接手动输入。');
      resetSessionState();
      return;
    }

    if (modeAtStop === 'append' && appendedText) {
      pushToast(
        'success',
        `已追加 ${Math.round(stopResult.totalDurationSec)} 秒语音内容，正在重新整理完整笔记`,
      );
    }

    setPipelineStep('idle');
    resetSessionState();
    await runOrganize(combined, totalDuration, targetId);
  }, [
    enqueueChunkTranscription,
    patchRecord,
    pushToast,
    recordingMode,
    resetSessionState,
    runOrganize,
  ]);

  const handleToggleRecord = useCallback(() => {
    if (recording) {
      void stopRecording();
    } else {
      void startRecordingFlow('new');
    }
  }, [recording, startRecordingFlow, stopRecording]);

  const handleContinueRecord = useCallback(() => {
    void startRecordingFlow('append');
  }, [startRecordingFlow]);

  const handleCancelRecord = useCallback(() => {
    const modeAtCancel = recordingMode;
    const targetId = sessionTargetRecordIdRef.current;
    const baseText = sessionBaseTranscriptRef.current;
    const createdDraft = sessionCreatedDraftRef.current;

    sessionIdRef.current += 1;
    chunkQueueRef.current = Promise.resolve();
    const active = activeRecordingRef.current;
    if (active) {
      active.cancel();
      activeRecordingRef.current = null;
    }
    setRecording(false);
    setElapsedSec(0);
    setAudioLevel(0);
    setTranscribedChunksCount(0);

    if (modeAtCancel === 'new') {
      if (createdDraft && targetId) {
        setIdeas((prev) => prev.filter((item) => item.id !== targetId));
        setSelectedId((prev) => (prev === targetId ? null : prev));
      }
      setRawTranscript('');
      setOrganized(null);
      setPublishError(undefined);
      setAudioDurationSec(0);
    } else {
      setRawTranscript(baseText);
      if (targetId) {
        patchRecord(targetId, { rawTranscript: baseText });
      }
    }

    sessionBaseTranscriptRef.current = '';
    sessionAppendedTextRef.current = '';
    sessionTargetRecordIdRef.current = null;
    sessionCreatedDraftRef.current = false;
    sessionFailedChunksRef.current = 0;
    sessionChunkCountRef.current = 0;
    setRecordingMode('new');
    pushToast(
      'info',
      modeAtCancel === 'append' ? '已取消本次续录，保留原有内容' : '已取消本次录音',
    );
  }, [patchRecord, pushToast, recordingMode]);

  // Spacebar shortcut (desktop) & Escape to cancel recording
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (settingsOpen) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isTyping =
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        Boolean(target?.isContentEditable);

      if (e.key === 'Escape' && recording) {
        e.preventDefault();
        handleCancelRecord();
        return;
      }
      if (
        e.code === 'Space' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !isTyping &&
        target?.tagName !== 'BUTTON' &&
        target?.tagName !== 'A'
      ) {
        e.preventDefault();
        handleToggleRecord();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCancelRecord, handleToggleRecord, recording, settingsOpen]);

  const handleOrganizeClick = useCallback(async () => {
    await runOrganize(rawTranscript, audioDurationSec, selectedId);
  }, [audioDurationSec, rawTranscript, runOrganize, selectedId]);

  const handleOrganizedChange = useCallback(
    (next: OrganizedIdea) => {
      setOrganized(next);
      if (selectedId) {
        patchRecord(selectedId, { organized: next });
      }
    },
    [patchRecord, selectedId],
  );

  const handleTranscriptChange = useCallback(
    (value: string) => {
      setRawTranscript(value);
      if (selectedId) {
        patchRecord(selectedId, { rawTranscript: value });
      }
    },
    [patchRecord, selectedId],
  );

  const handleClear = useCallback(() => {
    if (recording || activeRecordingRef.current) {
      handleCancelRecord();
    }
    sessionIdRef.current += 1;
    chunkQueueRef.current = Promise.resolve();
    sessionBaseTranscriptRef.current = '';
    sessionAppendedTextRef.current = '';
    sessionTargetRecordIdRef.current = null;
    sessionCreatedDraftRef.current = false;
    setRawTranscript('');
    setOrganized(null);
    setSelectedId(null);
    setPublishError(undefined);
    setAudioDurationSec(0);
    setShowManualInput(false);
    setCustomInstruction('');
    setDraftCreatedAt(new Date().toISOString());
    setTranscribedChunksCount(0);
    setRecordingMode('new');
    setPipelineStep('idle');
  }, [handleCancelRecord, recording]);

  const handleNewIdea = useCallback(() => {
    handleClear();
  }, [handleClear]);

  const handleSaveLocal = useCallback(() => {
    if (recording) {
      pushToast('info', '正在录音中，请先停止录音再保存。');
      return;
    }
    if (!rawTranscript.trim() && !organized) {
      pushToast('info', '当前没有可保存的内容');
      return;
    }
    const now = new Date().toISOString();
    if (currentRecord) {
      patchRecord(currentRecord.id, {
        rawTranscript: rawTranscript.trim(),
        organized,
        audioDurationSec,
      });
      pushToast('success', '已更新本地记录');
      return;
    }
    const record: IdeaRecord = {
      id: generateId(),
      createdAt: draftCreatedAt || now,
      updatedAt: now,
      rawTranscript: rawTranscript.trim(),
      organized,
      audioDurationSec,
      feishuStatus: 'local',
    };
    upsertRecord(record);
    setSelectedId(record.id);
    pushToast('success', '已保存到本地灵感记录');
  }, [
    audioDurationSec,
    currentRecord,
    draftCreatedAt,
    organized,
    patchRecord,
    pushToast,
    rawTranscript,
    recording,
    upsertRecord,
  ]);

  const handleCopyMarkdown = useCallback(async () => {
    if (!organized) return;
    const fullMd = composeFeishuMarkdown(organized, rawTranscript, previewCreatedAt, {
      includeRawTranscript: settings.includeRawTranscript,
    });
    try {
      await navigator.clipboard.writeText(fullMd);
      pushToast('success', '已复制 Markdown 到剪贴板');
    } catch {
      pushToast('error', '无法访问剪贴板，请手动复制预览内容');
    }
  }, [organized, previewCreatedAt, pushToast, rawTranscript, settings.includeRawTranscript]);

  const handleSelectIdea = useCallback(
    (idea: IdeaRecord) => {
      if (recording || pipelineStep !== 'idle') {
        pushToast('info', '正在录音或处理中，请先结束后再切换记录。');
        return;
      }
      setSelectedId(idea.id);
      setRawTranscript(idea.rawTranscript);
      setOrganized(idea.organized);
      setAudioDurationSec(idea.audioDurationSec);
      setPublishError(idea.feishuError);
      setShowManualInput(false);
    },
    [pipelineStep, pushToast, recording],
  );

  const handleDeleteIdea = useCallback(
    (id: string) => {
      if (recording && selectedId === id) {
        pushToast('info', '正在录音的这条记录不能删除，请先停止录音。');
        return;
      }
      setIdeas((prev) => prev.filter((item) => item.id !== id));
      if (selectedId === id) {
        setSelectedId(null);
        setRawTranscript('');
        setOrganized(null);
        setPublishError(undefined);
      }
      pushToast('info', '已删除该条灵感记录');
    },
    [pushToast, recording, selectedId],
  );

  const handleExport = useCallback(() => {
    const json = exportIdeasAsJson(ideas);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `voiceidea-backup-${formatDateStamp(new Date().toISOString())}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    pushToast('success', `已导出 ${ideas.length} 条本地记录`);
  }, [ideas, pushToast]);

  const handleToggleDemoMode = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      demoMode: !prev.demoMode,
    }));
  }, []);

  const handleToggleTheme = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      theme: prev.theme === 'dark' ? 'light' : 'dark',
    }));
  }, []);

  const handlePublishClick = useCallback(() => {
    if (recording || pipelineStep !== 'idle') {
      pushToast('info', '当前正在录音或处理中，请稍候完成后再写入飞书。');
      return;
    }
    void runPublish();
  }, [pipelineStep, pushToast, recording, runPublish]);

  const showTranscriptCard =
    Boolean(rawTranscript) ||
    Boolean(organized) ||
    showManualInput ||
    recording ||
    pipelineStep === 'transcribing';

  const transcriptIsLive = recording || pipelineStep === 'transcribing';

  return (
    <div className="app-shell">
      <Header
        settings={settings}
        onOpenSettings={() => setSettingsOpen(true)}
        onToggleTheme={handleToggleTheme}
        onToggleDemoMode={handleToggleDemoMode}
      />

      <main className="workspace-grid">
        <div className="workspace-main">
          <RecorderPanel
            recording={recording}
            recordingMode={recordingMode}
            elapsedSec={elapsedSec}
            audioLevel={audioLevel}
            transcribedChunksCount={transcribedChunksCount}
            pipelineStep={pipelineStep}
            demoMode={settings.demoMode}
            hasTranscript={Boolean(rawTranscript.trim())}
            hasOrganized={Boolean(organized)}
            hasFeishuLink={Boolean(currentRecord?.feishuDocUrl)}
            customInstruction={customInstruction}
            onCustomInstructionChange={setCustomInstruction}
            onToggleRecord={handleToggleRecord}
            onContinueRecord={handleContinueRecord}
            onCancelRecord={handleCancelRecord}
            onOrganize={() => void handleOrganizeClick()}
            onClear={handleClear}
          />

          {!showTranscriptCard && (
            <div className="manual-entry-prompt">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setShowManualInput(true)}
              >
                <PenLine size={15} /> 不想录音？也可以直接打字 / 粘贴文字让 AI 整理
              </button>
            </div>
          )}

          {showTranscriptCard && (
            <section className="card transcript-card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">
                    {recording && recordingMode === 'append'
                      ? '语音转写 / 文字内容（续录追加中）'
                      : '语音转写 / 文字内容'}
                  </h2>
                  <p className="card-desc">
                    {recording
                      ? `每 90 秒自动分段转写并实时保存；已分段转写 ${transcribedChunksCount} 段，字数：${rawTranscript.length}`
                      : pipelineStep === 'transcribing'
                        ? `正在转写剩余语音片段... 字数：${rawTranscript.length}`
                        : `支持直接修改或粘贴文字，再点击「用 DeepSeek 整理」。字数：${rawTranscript.length}`}
                  </p>
                </div>
              </div>
              <textarea
                className={`textarea ${transcriptIsLive ? 'transcript-textarea readonly' : ''}`}
                rows={recording || rawTranscript.length > 400 ? 8 : 4}
                value={rawTranscript}
                readOnly={transcriptIsLive}
                onChange={(e) => handleTranscriptChange(e.target.value)}
                placeholder={
                  recording
                    ? '正在录音，第一段转写文字将在约 90 秒后自动出现在这里...'
                    : '语音转写结果会显示在这里，也可以直接输入或粘贴你的灵感文字...'
                }
              />
              <div className="transcript-footer">
                <span className="muted-small">
                  {recording ? (
                    <>
                      <Keyboard size={13} /> 长录音正在自动分段转写并实时保存到本机，停止后将自动整理完整内容
                    </>
                  ) : (
                    <>
                      <Keyboard size={13} /> 提示：整理前可先检查语音识别是否有错别字
                    </>
                  )}
                </span>
              </div>
            </section>
          )}

          {organized && (
            <OrganizedPreview
              rawTranscript={rawTranscript}
              onRawTranscriptChange={handleTranscriptChange}
              organized={organized}
              createdAt={previewCreatedAt}
              onChange={handleOrganizedChange}
              publishStatus={currentRecord?.feishuStatus ?? 'local'}
              publishError={publishError ?? currentRecord?.feishuError}
              feishuDocUrl={currentRecord?.feishuDocUrl}
              isPublishing={pipelineStep === 'publishing'}
              includeRawTranscript={settings.includeRawTranscript}
              onPublish={handlePublishClick}
              onSaveLocal={handleSaveLocal}
              onCopyMarkdown={() => void handleCopyMarkdown()}
            />
          )}
        </div>

        <HistoryPanel
          ideas={ideas}
          selectedId={selectedId}
          onSelect={handleSelectIdea}
          onDelete={handleDeleteIdea}
          onNew={handleNewIdea}
          onExport={handleExport}
        />
      </main>

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSave={(next) => {
          setSettings(next);
          pushToast('success', '设置已保存到本机');
        }}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
};
