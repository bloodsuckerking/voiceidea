export const TARGET_SAMPLE_RATE = 16000;
export const DEFAULT_CHUNK_SECONDS = 90;
const MIN_FINAL_CHUNK_SECONDS = 0.3;
const MIN_RECORDING_SECONDS = 0.2;
const WORKLET_BUFFER_SIZE = 2048;
const SCRIPT_PROCESSOR_BUFFER_SIZE = 2048;
const WORKLET_WATCHDOG_MS = 1500;
// 低于此峰值视为完全静音（麦克风被静音/占用/未采集到声音）
const SILENCE_PEAK_THRESHOLD = 0.0002;

export interface AudioChunk {
  blob: Blob;
  fileName: string;
  durationSec: number;
  index: number;
}

export interface StopRecordingResult {
  chunks: AudioChunk[];
  totalDurationSec: number;
  emittedChunkCount: number;
}

export interface ActiveRecording {
  stop: () => Promise<StopRecordingResult>;
  cancel: () => void;
  getElapsedSec: () => number;
  getChunkCount: () => number;
}

export interface StartRecordingOptions {
  chunkSeconds?: number;
  onLevel?: (level: number) => void;
  onChunk?: (chunk: AudioChunk) => void;
}

export interface PcmChunkCollectorOptions {
  inputSampleRate: number;
  outputSampleRate?: number;
  chunkSeconds?: number;
  onChunk?: (chunk: AudioChunk) => void;
}

function concatFloat32Blocks(blocks: Float32Array[], totalLength: number): Float32Array {
  if (blocks.length === 1) {
    return blocks[0];
  }
  const merged = new Float32Array(totalLength);
  let offset = 0;
  for (const block of blocks) {
    merged.set(block, offset);
    offset += block.length;
  }
  return merged;
}

/**
 * Resamples mono float32 PCM using a simple box-average low-pass filter when
 * downsampling (e.g. 48kHz -> 16kHz) to avoid aliasing, or nearest-neighbor
 * interpolation when upsampling.
 */
export function resampleFloat32(
  samples: Float32Array,
  inputRate: number,
  outputRate: number,
): Float32Array {
  if (inputRate === outputRate || samples.length === 0) {
    return samples;
  }
  const ratio = inputRate / outputRate;

  if (ratio < 1) {
    const outLength = Math.max(1, Math.round(samples.length / ratio));
    const output = new Float32Array(outLength);
    for (let i = 0; i < outLength; i += 1) {
      const srcIndex = Math.min(samples.length - 1, Math.round(i * ratio));
      output[i] = samples[srcIndex] ?? 0;
    }
    return output;
  }

  const outLength = Math.max(1, Math.floor(samples.length / ratio));
  const output = new Float32Array(outLength);
  for (let i = 0; i < outLength; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.min(samples.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let j = start; j < end; j += 1) {
      sum += samples[j];
    }
    output[i] = sum / (end - start);
  }
  return output;
}

/**
 * Encodes mono float32 PCM [-1, 1] into a 16-bit PCM WAV Blob.
 */
export function encodeWavBlob(samples: Float32Array, sampleRate: number): Blob {
  const dataSize = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Accumulates incoming PCM blocks, emits full WAV chunks every chunkSeconds
 * (zero gap across chunk boundaries), and flushes the final tail on stop.
 */
export class PcmChunkCollector {
  private readonly inputSampleRate: number;
  private readonly outputSampleRate: number;
  private readonly chunkSeconds: number;
  private readonly onChunk?: (chunk: AudioChunk) => void;

  private blocks: Float32Array[] = [];
  private bufferedInputSamples = 0;
  private totalCapturedInputSamples = 0;
  private peakAbs = 0;
  private chunkIndex = 0;
  private emittedChunkCount = 0;

  constructor(options: PcmChunkCollectorOptions) {
    if (!Number.isFinite(options.inputSampleRate) || options.inputSampleRate <= 0) {
      throw new Error('无效的音频采样率。');
    }
    this.inputSampleRate = options.inputSampleRate;
    this.outputSampleRate = options.outputSampleRate ?? TARGET_SAMPLE_RATE;
    this.chunkSeconds = options.chunkSeconds ?? DEFAULT_CHUNK_SECONDS;
    this.onChunk = options.onChunk;
  }

  push(samples: Float32Array): void {
    if (samples.length === 0) return;
    // Copy because Web Audio input buffers may be reused across callbacks.
    const copy = new Float32Array(samples);
    for (let i = 0; i < copy.length; i += 1) {
      const abs = Math.abs(copy[i]);
      if (abs > this.peakAbs) this.peakAbs = abs;
    }
    this.blocks.push(copy);
    this.bufferedInputSamples += copy.length;
    this.totalCapturedInputSamples += copy.length;

    const threshold = Math.floor(this.inputSampleRate * this.chunkSeconds);
    if (this.bufferedInputSamples >= threshold) {
      const chunk = this.flushBufferAsChunk();
      if (chunk) {
        this.emittedChunkCount += 1;
        this.onChunk?.(chunk);
      }
    }
  }

  flushRemaining(minDurationSec = MIN_FINAL_CHUNK_SECONDS): AudioChunk[] {
    const bufferedDuration = this.bufferedInputSamples / this.inputSampleRate;
    if (bufferedDuration < minDurationSec) {
      this.clearBuffer();
      return [];
    }
    const chunk = this.flushBufferAsChunk();
    return chunk ? [chunk] : [];
  }

  clear(): void {
    this.clearBuffer();
  }

  getCapturedDurationSec(): number {
    return this.totalCapturedInputSamples / this.inputSampleRate;
  }

  getEmittedChunkCount(): number {
    return this.emittedChunkCount;
  }

  getPeakAbs(): number {
    return this.peakAbs;
  }

  private clearBuffer(): void {
    this.blocks = [];
    this.bufferedInputSamples = 0;
  }

  private flushBufferAsChunk(): AudioChunk | null {
    if (this.bufferedInputSamples === 0) return null;
    const combined = concatFloat32Blocks(this.blocks, this.bufferedInputSamples);
    this.clearBuffer();

    const durationSec = combined.length / this.inputSampleRate;
    const resampled = resampleFloat32(combined, this.inputSampleRate, this.outputSampleRate);
    const blob = encodeWavBlob(resampled, this.outputSampleRate);
    this.chunkIndex += 1;

    return {
      blob,
      fileName: `voiceidea-seg-${this.chunkIndex}-${Date.now()}.wav`,
      durationSec,
      index: this.chunkIndex,
    };
  }
}

const PCM_WORKLET_CODE = `
class VoiceIdeaPcmProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = new Float32Array(${WORKLET_BUFFER_SIZE});
    this._offset = 0;
    this.port.onmessage = (event) => {
      if (event.data === 'flush') {
        if (this._offset > 0) {
          const tail = this._buffer.slice(0, this._offset);
          this.port.postMessage(tail, [tail.buffer]);
          this._offset = 0;
        }
        this.port.postMessage('flushed');
      }
    };
  }
  process(inputs) {
    const input = inputs[0];
    const channel = input && input[0];
    if (channel && channel.length > 0) {
      let pos = 0;
      while (pos < channel.length) {
        const space = this._buffer.length - this._offset;
        const take = Math.min(space, channel.length - pos);
        this._buffer.set(channel.subarray(pos, pos + take), this._offset);
        this._offset += take;
        pos += take;
        if (this._offset >= this._buffer.length) {
          const out = new Float32Array(this._buffer);
          this.port.postMessage(out, [out.buffer]);
          this._offset = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('voiceidea-pcm-processor', VoiceIdeaPcmProcessor);
`;

export async function startAudioRecording(
  options: StartRecordingOptions = {},
): Promise<ActiveRecording> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error(
      '当前环境不支持麦克风录音。请使用 localhost、HTTPS，或通过 Windows / macOS 桌面端、安卓 App 打开。',
    );
  }

  const AudioCtxCtor: typeof AudioContext | undefined =
    typeof window !== 'undefined'
      ? window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;
  if (!AudioCtxCtor) {
    throw new Error('当前运行环境不支持 Web Audio 录音，请使用新版 Chromium / Edge 或打包后的 App。');
  }

  // Create and resume AudioContext synchronously inside the click gesture when possible.
  let audioContext: AudioContext;
  try {
    // 使用设备原生采样率（不再强制 16kHz）：部分安卓 WebView 在非原生采样率下会出现
    // 麦克风采集静音/异常；后续由 PcmChunkCollector 统一重采样为 16kHz WAV。
    audioContext = new AudioCtxCtor();
  } catch (err) {
    throw new Error(`无法创建音频上下文：${err instanceof Error ? err.message : String(err)}`);
  }
  const earlyResume = audioContext.resume().catch(() => undefined);

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
  } catch (err) {
    void audioContext.close().catch(() => undefined);
    const name = err instanceof DOMException ? err.name : '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      throw new Error('麦克风权限被拒绝，请在系统或浏览器设置中允许本应用访问麦克风。');
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      throw new Error('未检测到可用的麦克风设备，请检查麦克风连接。');
    }
    throw new Error(`无法打开麦克风：${err instanceof Error ? err.message : String(err)}`);
  }

  const startedAt = Date.now();
  let cancelled = false;
  let stopped = false;

  const collector = new PcmChunkCollector({
    inputSampleRate: audioContext.sampleRate,
    outputSampleRate: TARGET_SAMPLE_RATE,
    chunkSeconds: options.chunkSeconds ?? DEFAULT_CHUNK_SECONDS,
    onChunk: options.onChunk,
  });

  const source = audioContext.createMediaStreamSource(stream);
  const muteGain = audioContext.createGain();
  muteGain.gain.value = 0;
  muteGain.connect(audioContext.destination);

  let workletNode: AudioWorkletNode | null = null;
  let processorNode: ScriptProcessorNode | null = null;
  let workletUrl: string | null = null;
  let usingWorklet = false;
  let watchdogTimer: ReturnType<typeof setTimeout> | null = null;
  let stopping = false;
  let workletFlushResolve: (() => void) | null = null;
  const analyser = audioContext.createAnalyser();

  let rafId: number | null = null;

  const stopTracks = () => {
    for (const track of stream.getTracks()) {
      track.stop();
    }
  };

  const cleanupGraph = () => {
    if (watchdogTimer !== null) {
      clearTimeout(watchdogTimer);
      watchdogTimer = null;
    }
    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (workletNode) {
      workletNode.port.onmessage = null;
      try {
        workletNode.disconnect();
      } catch {
        // ignore
      }
      workletNode = null;
    }
    if (processorNode) {
      processorNode.onaudioprocess = null;
      try {
        processorNode.disconnect();
      } catch {
        // ignore
      }
      processorNode = null;
    }
    try {
      source.disconnect();
    } catch {
      // ignore
    }
    try {
      muteGain.disconnect();
    } catch {
      // ignore
    }
    if (workletUrl) {
      URL.revokeObjectURL(workletUrl);
      workletUrl = null;
    }
    if (audioContext.state !== 'closed') {
      void audioContext.close().catch(() => undefined);
    }
    if (options.onLevel) options.onLevel(0);
  };

  const attachScriptProcessor = () => {
    if (processorNode || stopped || cancelled) return;
    processorNode = audioContext.createScriptProcessor(SCRIPT_PROCESSOR_BUFFER_SIZE, 1, 1);
    processorNode.onaudioprocess = (event) => {
      if (stopped || cancelled) return;
      collector.push(event.inputBuffer.getChannelData(0));
    };
    source.connect(processorNode);
    processorNode.connect(muteGain);
  };

  // Prefer AudioWorklet (runs on audio thread, resilient to UI throttling), fallback to ScriptProcessor.
  if (audioContext.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
    try {
      const blob = new Blob([PCM_WORKLET_CODE], { type: 'application/javascript' });
      workletUrl = URL.createObjectURL(blob);
      await audioContext.audioWorklet.addModule(workletUrl);
      workletNode = new AudioWorkletNode(audioContext, 'voiceidea-pcm-processor');
      workletNode.port.onmessage = (event: MessageEvent) => {
        if (event.data === 'flushed') {
          workletFlushResolve?.();
          workletFlushResolve = null;
          return;
        }
        if (stopped || cancelled) return;
        if (event.data instanceof Float32Array) {
          collector.push(event.data);
        }
      };
      source.connect(workletNode);
      workletNode.connect(muteGain);
      usingWorklet = true;

      // 兜底：个别安卓 WebView 的 AudioWorklet 可能不产出数据，超时后自动切换 ScriptProcessor
      watchdogTimer = setTimeout(() => {
        watchdogTimer = null;
        if (stopped || cancelled || !usingWorklet) return;
        if (collector.getCapturedDurationSec() < 0.05) {
          usingWorklet = false;
          try {
            if (workletNode) {
              workletNode.port.onmessage = null;
              workletNode.disconnect();
            }
          } catch {
            // ignore
          }
          workletNode = null;
          attachScriptProcessor();
          void audioContext.resume().catch(() => undefined);
        }
      }, WORKLET_WATCHDOG_MS);
    } catch {
      if (workletUrl) {
        URL.revokeObjectURL(workletUrl);
        workletUrl = null;
      }
      workletNode = null;
      usingWorklet = false;
    }
  }

  if (!usingWorklet) {
    attachScriptProcessor();
  }

  if (options.onLevel) {
    try {
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.75;
      source.connect(analyser);
      const dataArray = new Uint8Array(analyser.fftSize);
      const tick = () => {
        if (stopped || cancelled) return;
        analyser.getByteTimeDomainData(dataArray);
        let sumSquares = 0;
        for (let i = 0; i < dataArray.length; i += 1) {
          const centered = (dataArray[i] - 128) / 128;
          sumSquares += centered * centered;
        }
        const rms = Math.sqrt(sumSquares / dataArray.length);
        const boosted = Math.min(1, rms * 3.4);
        options.onLevel?.(boosted);
        if (typeof requestAnimationFrame === 'function') {
          rafId = requestAnimationFrame(tick);
        }
      };
      tick();
    } catch {
      // Visualizer is optional; recording still works without it.
    }
  }

  try {
    await earlyResume;
    if (audioContext.state === 'suspended') {
      await audioContext.resume();
    }
  } catch {
    // Some environments auto-run without explicit resume.
  }

  const flushWorkletTail = (): Promise<void> => {
    const node = workletNode;
    if (!node || !usingWorklet) return Promise.resolve();
    return new Promise((resolve) => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        if (timer !== null) clearTimeout(timer);
        if (workletFlushResolve === finish) workletFlushResolve = null;
        resolve();
      };
      workletFlushResolve = finish;
      timer = setTimeout(finish, 300);
      try {
        node.port.postMessage('flush');
      } catch {
        finish();
      }
    });
  };

  const stop = (): Promise<StopRecordingResult> =>
    new Promise((resolve, reject) => {
      if (stopped) {
        reject(new Error('录音已结束。'));
        return;
      }
      if (stopping) {
        reject(new Error('录音正在结束。'));
        return;
      }
      stopping = true;

      void (async () => {
        if (cancelled) {
          stopped = true;
          cleanupGraph();
          stopTracks();
          reject(new Error('录音已取消。'));
          return;
        }

        // 先把 AudioWorklet 内部缓冲区的尾部采样 flush 回来，避免丢失最后几个字
        await flushWorkletTail();

        stopped = true;
        cleanupGraph();
        stopTracks();
        if (cancelled) {
          reject(new Error('录音已取消。'));
          return;
        }

        const finalChunks = collector.flushRemaining(MIN_FINAL_CHUNK_SECONDS);
        const capturedDuration = collector.getCapturedDurationSec();
        const emittedCount = collector.getEmittedChunkCount();
        if (
          capturedDuration < MIN_RECORDING_SECONDS ||
          (emittedCount === 0 && finalChunks.length === 0)
        ) {
          reject(new Error('录音时间太短或未采集到有效音频，请靠近麦克风再试一次。'));
          return;
        }
        if (collector.getPeakAbs() < SILENCE_PEAK_THRESHOLD) {
          reject(
            new Error(
              '没有采集到麦克风声音（音频几乎为静音）。请检查麦克风是否被静音/占用，或靠近麦克风再试一次。',
            ),
          );
          return;
        }

        resolve({
          chunks: finalChunks,
          totalDurationSec: Math.max(1, Math.round(capturedDuration)),
          emittedChunkCount: emittedCount,
        });
      })();
    });

  const cancel = () => {
    if (cancelled || stopped) return;
    cancelled = true;
    stopped = true;
    cleanupGraph();
    stopTracks();
    collector.clear();
  };

  return {
    stop,
    cancel,
    getElapsedSec: () => Math.max(0, (Date.now() - startedAt) / 1000),
    getChunkCount: () => collector.getEmittedChunkCount(),
  };
}
