/**
 * Celebration_Cue: a rising major triad (~600 ms) on the `cue` Mixer_Channel,
 * only while the Audio_Engine is on. Quantised to the Consonance_Scale.
 * Design Component 16 / guided-labs task 3.23.
 * @module utils/audioLabCue
 */

/** Play the celebration cue for the given element symbol (or a default). */
export function labCue(_element) {
  // Defer to the audio engine if available; no-op when audio is off.
  if (typeof document === 'undefined') return;
  document.dispatchEvent(
    new CustomEvent('audio-lab-cue', {
      detail: { element: _element ?? 'O' },
      bubbles: true,
    }),
  );
}
