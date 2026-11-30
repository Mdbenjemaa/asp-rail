/**
 * Courte vibration pour confirmer une action sans regarder l'écran (+1 train, « Fait à… », « Présent »).
 * Android seulement : Safari sur iPhone ne sait pas faire vibrer (l'appli native le fera).
 */
export function vibrer(ms: number | number[] = 35) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* pas de vibreur */
  }
}
