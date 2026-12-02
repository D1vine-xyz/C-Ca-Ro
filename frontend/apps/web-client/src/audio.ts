let audio: AudioContext | undefined

export function unlockAudio(): void {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume().catch(() => {})
  } catch {
    // The game remains playable if the browser cannot create an audio context.
  }
}

export function playStone(wood: boolean): void {
  if (!audio || audio.state !== 'running') return
  const at = audio.currentTime
  for (const partial of [1, 1.74, 2.51]) {
    const tone = audio.createOscillator()
    const envelope = audio.createGain()
    tone.type = wood ? 'sine' : 'triangle'
    tone.frequency.setValueAtTime((wood ? 440 : 690) * partial, at)
    tone.frequency.exponentialRampToValueAtTime((wood ? 160 : 290) * partial, at + .06)
    envelope.gain.setValueAtTime(.15 / partial, at)
    envelope.gain.exponentialRampToValueAtTime(.001, at + .075)
    tone.connect(envelope).connect(audio.destination)
    tone.start(at)
    tone.stop(at + .08)
  }
}
