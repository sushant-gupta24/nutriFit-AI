export type SpeechRecognitionResultEvent = Event & {
  results: ArrayLike<ArrayLike<{ transcript: string }>>
}

export type SpeechRecognitionLike = {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null
  onerror: ((event: Event & { error?: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

export type SpeechRecognitionConstructor = new () => SpeechRecognitionLike

type SpeechWindow = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor
  webkitSpeechRecognition?: SpeechRecognitionConstructor
}

export function getSpeechRecognitionConstructor(scope?: SpeechWindow | null) {
  if (!scope) return null
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null
}

export function isSpeechRecognitionSupported(scope?: SpeechWindow | null) {
  return getSpeechRecognitionConstructor(scope) !== null
}