export interface WavHeaderInfo {
  sampleRate: number
  byteRate: number
  channels: number
  bitsPerSample: number
  dataOffset: number
  dataSize: number
  fileSize: number
}

/** Decode recorded browser container audio and re-encode strictly as 5-second mono 16-bit PCM WAV. */
export async function encodeWav(container: Blob, context: BaseAudioContext): Promise<Blob> {
  if (!container || container.size === 0) {
    throw new Error("Empty recording")
  }
  const audio = await context.decodeAudioData(await container.arrayBuffer())
  if (audio.duration < 4.9 || audio.duration > 5.25) {
    throw new Error("Retake five seconds")
  }
  const frames = 5 * audio.sampleRate
  const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i))
  if (channels.length === 0) throw new Error("No audio channel")
  const bytes = new ArrayBuffer(44 + frames * 2)
  const view = new DataView(bytes)
  const tag = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i))
  }
  tag(0, "RIFF")
  view.setUint32(4, bytes.byteLength - 8, true)
  tag(8, "WAVE")
  tag(12, "fmt ")
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, audio.sampleRate, true)
  view.setUint32(28, audio.sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  tag(36, "data")
  view.setUint32(40, frames * 2, true)
  const available = Math.min(frames, audio.length)
  for (let i = 0; i < available; i++) {
    let sum = 0
    for (const channel of channels) sum += channel[i]
    const mono = Math.max(-1, Math.min(1, sum / channels.length))
    if (!Number.isFinite(mono)) throw new Error("Invalid audio sample")
    const pcm = Math.round(mono * (mono < 0 ? 32768 : 32767))
    view.setInt16(44 + 2 * i, pcm, true)
  }
  return new Blob([bytes], { type: "audio/wav" })
}

/** Validate a RIFF/WAVE mono 16-bit PCM header and return its parsed fields. */
export function parseWavHeader(bytes: Uint8Array): WavHeaderInfo {
  if (bytes.byteLength < 44) {
    throw new Error("WAV shorter than 44-byte RIFF header")
  }
  const readTag = (offset: number) =>
    String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3])
  if (readTag(0) !== "RIFF" || readTag(8) !== "WAVE" || readTag(12) !== "fmt " || readTag(36) !== "data") {
    throw new Error("Invalid RIFF/WAVE header tags")
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const riffSize = view.getUint32(4, true)
  const fmtSize = view.getUint32(16, true)
  const audioFormat = view.getUint16(20, true)
  const channels = view.getUint16(22, true)
  const sampleRate = view.getUint32(24, true)
  const byteRate = view.getUint32(28, true)
  const blockAlign = view.getUint16(32, true)
  const bitsPerSample = view.getUint16(34, true)
  const dataSize = view.getUint32(40, true)

  if (riffSize !== bytes.byteLength - 8) {
    throw new Error("RIFF size mismatch")
  }
  if (fmtSize !== 16 || audioFormat !== 1 || channels !== 1 || blockAlign !== 2 || bitsPerSample !== 16) {
    throw new Error("Unsupported WAV PCM format")
  }
  if (sampleRate <= 0 || byteRate !== sampleRate * 2) {
    throw new Error("Invalid WAV sample/byte rate")
  }
  if (dataSize !== bytes.byteLength - 44 || dataSize !== sampleRate * 2 * 5) {
    throw new Error("WAV duration is not 5.000 seconds")
  }
  return {
    sampleRate,
    byteRate,
    channels,
    bitsPerSample,
    dataOffset: 44,
    dataSize,
    fileSize: bytes.byteLength,
  }
}
