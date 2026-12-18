import { describe, expect, it } from 'vitest';
import {
  PcmChunkCollector,
  TARGET_SAMPLE_RATE,
  encodeWavBlob,
  resampleFloat32,
  type AudioChunk,
} from './audio';

function readAscii(view: DataView, offset: number, length: number): string {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += String.fromCharCode(view.getUint8(offset + i));
  }
  return out;
}

describe('audio wav encoding & resampling', () => {
  it('encodes valid 16-bit mono PCM WAV header and samples', async () => {
    const samples = new Float32Array([0, 0.5, -0.5, 1, -1, 2, -2]);
    const blob = encodeWavBlob(samples, TARGET_SAMPLE_RATE);
    expect(blob.type).toBe('audio/wav');
    const buffer = await blob.arrayBuffer();
    const view = new DataView(buffer);

    expect(readAscii(view, 0, 4)).toBe('RIFF');
    expect(readAscii(view, 8, 4)).toBe('WAVE');
    expect(readAscii(view, 12, 4)).toBe('fmt ');
    expect(view.getUint16(20, true)).toBe(1); // PCM
    expect(view.getUint16(22, true)).toBe(1); // mono
    expect(view.getUint32(24, true)).toBe(16000);
    expect(view.getUint32(28, true)).toBe(32000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(readAscii(view, 36, 4)).toBe('data');
    expect(view.getUint32(40, true)).toBe(samples.length * 2);

    // Clamping checks
    expect(view.getInt16(44, true)).toBe(0);
    expect(view.getInt16(46, true)).toBeGreaterThan(16000);
    expect(view.getInt16(48, true)).toBeLessThan(-16000);
    expect(view.getInt16(50, true)).toBe(32767);
    expect(view.getInt16(52, true)).toBe(-32768);
  });

  it('downsamples 48kHz to 16kHz preserving constant signal', () => {
    const input = new Float32Array(4800).fill(0.25);
    const output = resampleFloat32(input, 48000, 16000);
    expect(output.length).toBe(1600);
    expect(output[0]).toBeCloseTo(0.25, 5);
    expect(output[1599]).toBeCloseTo(0.25, 5);
  });
});

describe('PcmChunkCollector', () => {
  it('emits WAV chunks every chunkSeconds without dropping samples', async () => {
    const chunks: AudioChunk[] = [];
    const collector = new PcmChunkCollector({
      inputSampleRate: 16000,
      chunkSeconds: 0.5,
      onChunk: (chunk) => chunks.push(chunk),
    });

    // 1.5 seconds total in 4000-sample blocks (0.25s each)
    for (let i = 0; i < 6; i += 1) {
      collector.push(new Float32Array(4000).fill(0.1 * (i + 1)));
    }

    expect(chunks).toHaveLength(3);
    expect(chunks.map((c) => c.index)).toEqual([1, 2, 3]);
    expect(chunks.every((c) => Math.abs(c.durationSec - 0.5) < 0.001)).toBe(true);
    expect(chunks.every((c) => c.fileName.endsWith('.wav'))).toBe(true);
    expect(collector.getEmittedChunkCount()).toBe(3);
    expect(collector.getCapturedDurationSec()).toBeCloseTo(1.5, 4);
    expect(collector.flushRemaining()).toEqual([]);

    const buf = await chunks[0].blob.arrayBuffer();
    const view = new DataView(buf);
    expect(readAscii(view, 0, 4)).toBe('RIFF');
    expect(view.getUint32(24, true)).toBe(16000);
    // 0.5s * 16000 * 2 bytes = 16000 bytes of PCM data
    expect(view.getUint32(40, true)).toBe(16000);
  });

  it('flushes remaining tail on stop if long enough', () => {
    const emitted: AudioChunk[] = [];
    const collector = new PcmChunkCollector({
      inputSampleRate: 16000,
      chunkSeconds: 0.5,
      onChunk: (chunk) => emitted.push(chunk),
    });

    // 1.4s total: 2 full 0.5s chunks emitted + 0.4s tail
    collector.push(new Float32Array(8000).fill(0.2));
    collector.push(new Float32Array(8000).fill(0.2));
    collector.push(new Float32Array(6400).fill(0.2));
    expect(emitted).toHaveLength(2);
    const remaining = collector.flushRemaining();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].index).toBe(3);
    expect(remaining[0].durationSec).toBeCloseTo(0.4, 3);
  });

  it('copies input buffers and ignores tail shorter than minDuration', () => {
    const emitted: AudioChunk[] = [];
    const collector = new PcmChunkCollector({
      inputSampleRate: 16000,
      chunkSeconds: 10,
      onChunk: (c) => emitted.push(c),
    });
    const reusable = new Float32Array(1000).fill(0.5);
    collector.push(reusable);
    reusable.fill(-0.5); // mutate original buffer after push
    expect(emitted).toHaveLength(0);

    // 1000 samples = 0.0625s < 0.3s min -> discarded on flush
    expect(collector.flushRemaining()).toEqual([]);
  });

  it('flushes arbitrary-length final chunk when total < chunkSeconds', () => {
    const emitted: AudioChunk[] = [];
    const collector = new PcmChunkCollector({
      inputSampleRate: 48000,
      chunkSeconds: 90,
      onChunk: (c) => emitted.push(c),
    });
    collector.push(new Float32Array(48000).fill(0.3)); // 1s at 48k
    expect(emitted).toHaveLength(0);
    const remaining = collector.flushRemaining();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].durationSec).toBeCloseTo(1, 3);
    expect(collector.getCapturedDurationSec()).toBeCloseTo(1, 3);
  });

  it('tracks peak amplitude to detect silent microphone input', () => {
    const collector = new PcmChunkCollector({ inputSampleRate: 48000, chunkSeconds: 90 });
    collector.push(new Float32Array([0.1, -0.45, 0.2]));
    expect(collector.getPeakAbs()).toBeCloseTo(0.45, 5);
  });
});
