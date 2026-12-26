// Test-only observer. Each process call produces one contiguous output quantum.
// Keep both the browser-reported frame and a block-count timeline: the former can
// repeat then skip a quantum in Chromium, which must not overwrite captured PCM.
class AuditionContinuityCapture extends AudioWorkletProcessor {
  process(inputs, outputs) {
    const input = inputs[0], output = outputs[0];
    const length = output[0].length;
    this.renderFrame ??= currentFrame;
    for (let channel = 0; channel < output.length; channel++) {
      if (input[channel]) output[channel].set(input[channel]);
    }
    this.port.postMessage({ frame: currentFrame, renderFrame: this.renderFrame,
      channels: output.map(channel => channel.slice()) });
    this.renderFrame += length;
    return true;
  }
}
registerProcessor('audition-continuity-capture', AuditionContinuityCapture);
