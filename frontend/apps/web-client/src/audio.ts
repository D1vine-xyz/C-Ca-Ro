let audio: AudioContext | undefined

export function unlockAudio(): void {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume().catch(() => {})
  } catch {
    // The game remains playable if the browser cannot create an audio context.
  }
}

export function playVictory(): void {
  if (!audio || audio.state !== 'running') return
  const start = audio.currentTime
  for (const [i, frequency] of [523.25, 659.25, 783.99, 1046.5].entries()) {
    const at = start + i * .095
    const note = audio.createOscillator()
    const gain = audio.createGain()
    note.frequency.value = frequency
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(.065, at + .012)
    gain.gain.exponentialRampToValueAtTime(.0001, at + .55)
    note.connect(gain).connect(audio.destination)
    note.start(at)
    note.stop(at + .56)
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
