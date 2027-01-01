// Speech to text. Audio stays in memory.
import type { AIClient } from './client.ts'

const EXT: Record<string, string> = {
  'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/x-m4a': 'm4a',
}
export function transcribe(client: AIClient, audio: Uint8Array, contentType: string, model = ''): Promise<string> {
  const type = contentType.split(';')[0].trim().toLowerCase()
  const mime = Object.hasOwn(EXT, type) ? type : 'audio/webm'
  return client.transcribe(audio, EXT[mime], mime, model)
}
