import { ALL_FORMATS, EncodedPacketSink, Input } from 'mediabunny';
import { EMPTY_KEYFRAMES } from './keyframe-index';
import { KeyframeBlobSource } from './keyframe-blob-source';
// Bound the published index even for all-intra/high-frame-rate media (8 MiB).
const MAX_KEYFRAMES = 1_000_000;

/** Container-declared key packets, in playback milliseconds. Mediabunny applies
 * presentation reordering and container edit offsets; do not subtract the first PTS.
 * Run in a disposable Worker: no decoding or audio-track traversal. Demuxers may
 * read encoded payloads despite metadataOnly, so the source enforces byte budgets. */
export async function readVideoKeyframes(file: Blob): Promise<Float64Array> {
  const input = new Input({ source: new KeyframeBlobSource(file), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) return EMPTY_KEYFRAMES;
    const sink = new EncodedPacketSink(track);
    const options = { metadataOnly: true };
    const times: number[] = [];
    let packet = await sink.getFirstKeyPacket(options);
    while (packet) {
      const time = packet.timestamp * 1000;
      if (Number.isFinite(time) && time >= 0) times.push(time);
      if (times.length > MAX_KEYFRAMES) throw new Error('Video keyframe index exceeds budget');
      packet = await sink.getNextKeyPacket(packet, options);
    }
    times.sort((a, b) => a - b);
    let count = 0;
    for (const time of times) if (!count || time !== times[count - 1]) times[count++] = time;
    times.length = count;
    return Float64Array.from(times);
  } finally { input.dispose(); }
}
