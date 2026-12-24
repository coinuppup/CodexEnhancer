// Summary-only timing checks: no chunk timestamps are exposed by this host.
// These flags mean unmeasurable/suspect, not proof of upstream buffering.
const UNRELIABLE_REASONS = new Set(['token-scope', 'duplicate-scope', 'retry-scope', 'nonfinite-rate']);
const BURST_REASONS = new Set(['short-tool-window', 'short-burst', 'short-outlier']);

const sampleOutput = sample => (sample.outputTokens !== undefined ? sample.outputTokens : sample.responseTokens);

export function classifySample(sample) {
  if (!Array.isArray(sample.reasons)) sample.reasons = [];
  const tokens = sampleOutput(sample);
  if (!Number.isFinite(sample.tps) && sample.duration > 0 && tokens !== null) sample.reasons.push('nonfinite-rate');
  // A tiny tool-only stream after a much longer wait gives no evidence that
  // its measured interval covers generation of the tool arguments.
  if (sample.duration > 0 && sample.duration < 1 && tokens > 0 && sample.toolOnly &&
      sample.ttft >= 2 && sample.ttft / sample.duration >= 20) sample.reasons.push('short-tool-window');
  // Non-tool single-chunk flush after a long wait (e.g. buffered thinking/reply).
  if (sample.duration > 0 && sample.duration < 0.3 && tokens >= 30 && !sample.toolOnly &&
      sample.ttft >= 2 && sample.ttft / sample.duration >= 15) sample.reasons.push('short-burst');
  // Strict short-window and low-output quarantine: exclude < 1s or < 30 output
  // token bursts from decode rate aggregation while preserving usage and TTFT.
  if (sample.duration > 0 && tokens !== null && (sample.duration < 1 || tokens < 30)) sample.reasons.push('short-window');
  if (!sample.reasons.length) {
    sample.status = tokens === null || !(sample.duration > 0) ? 'missing' : 'ok';
  } else if (sample.reasons.some(r => UNRELIABLE_REASONS.has(r))) {
    sample.status = 'unreliable';
  } else if (sample.reasons.some(r => BURST_REASONS.has(r))) {
    sample.status = 'buffered';
  } else {
    sample.status = 'short';
  }
  return sample;
}
