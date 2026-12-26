import { describe, MessageError, errorMessage } from "../../contracts/messages";
import { safeError } from '../../diagnostics/safety';
import { LocalAudioSource, type PcmChunk } from './local-audio';
import { AUDITION_WINDOW_BYTES, TEMPO_CONTEXT_SECONDS, type AuditionRequest, type AuditionResponse } from './audition-protocol';

import { TempoStretcher } from './tempo-stretcher';

let tempo: { processor: TempoStretcher; start: number } | null = null;
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<AuditionRequest>) => void) | null;
  postMessage(message: AuditionResponse, transfer?: Transferable[]): void;
};
let source: LocalAudioSource | null = null;
// The controller issues one read at a time; terminating this Worker cancels the whole audition.
scope.onmessage = event => {
  const message = event.data;
  void (async () => {
    if (message.type === 'open') {
      source = await LocalAudioSource.open(message.file);
      if (message.tempo) tempo = { start: message.tempo.start, processor: new TempoStretcher(source.metadata.sampleRate, source.metadata.channels, message.tempo.rate, message.tempo.start) };
      scope.postMessage({ type: 'ready', metadata: source.metadata });
    } else {
      if (!source) throw new MessageError(describe("media.thePlaybackAudioTrackIsNotReady", "试听音轨尚未准备好"));
      const chunks: PcmChunk[] = [];
      let bytes = 0;
      const metadata = source.metadata;
      const readStart = tempo ? Math.max(tempo.start, message.start - TEMPO_CONTEXT_SECONDS) : message.start;
      const readEnd = tempo ? Math.min(message.limit ?? message.end, message.end + TEMPO_CONTEXT_SECONDS) : message.end;
      await source.readRange(readStart, readEnd, chunk => {
        if (chunk.sampleRate !== metadata.sampleRate || chunk.channels.length !== metadata.channels) {
          throw new MessageError(describe("media.theAudioSampleFormatChangedMidTrackPlayback", "音轨中途改变采样格式，暂无法试听"));
        }
        bytes += chunk.channels.reduce((sum, channel) => sum + channel.byteLength, 0);
        if (bytes > AUDITION_WINDOW_BYTES) throw new MessageError(describe("media.thePlaybackSegmentExceedsThePcmMemoryBudget", "试听分段超过 PCM 内存预算"));
        chunks.push(chunk);
      });
      const output = tempo ? tempo.processor.render(chunks, message.start, message.end, message.limit ?? message.end) : chunks;
      scope.postMessage({ type: 'pcm', chunks: output }, output.flatMap(chunk => chunk.channels.map(channel => channel.buffer)));
    }
  })().catch(error => scope.postMessage({ type: 'error', diagnostic: safeError(error), message: errorMessage(error) }));
};
