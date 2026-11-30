// Semáforo local de la glucosa frente a los límites de la regla de la matriz. Replica `glucoseReference.semaphore` del backend
// (mismo criterio: ROJO por encima del tope; AMARILLO al borde del intervalo, que es el 10 % junto a cada límite; VERDE el resto).
// Así cada lectura del dispositivo (≈1 por segundo) se evalúa en el acto, sin una consulta por lectura. El backend sigue siendo la
// fuente de verdad al guardar: esta copia solo ilumina la pantalla durante la medición.

export const SEMAPHORE_EDGE = 0.10;
// SpO₂ (%): criterio ORIENTATIVO de la luz, no un diagnóstico. Normal desde 95; «Revisar» de 90 a 94; «Bajo» por debajo de 90.
export const SPO2_NORMAL_MIN = 95;
export const SPO2_REVIEW_MIN = 90;

/** Semáforo orientativo de una SpO₂ válida (%). Sin valor: null (nunca se califica un dato ausente). */
export function semaforoSpo2(valor) {
  if (valor === null || valor === undefined || Number.isNaN(Number(valor))) return null;
  const value = Number(valor);
  if (value >= SPO2_NORMAL_MIN) return 'VERDE';
  if (value >= SPO2_REVIEW_MIN) return 'AMARILLO';
  return 'ROJO';
}

/** Semáforo de un valor frente a una regla `{ glucosaMinReferencia, glucosaMaxReferencia }`. Sin regla o sin valor: null. */
export function semaforoDeRegla(regla, valor) {
  if (!regla || regla.glucosaMaxReferencia === null || regla.glucosaMaxReferencia === undefined) return null; // sin regla: sin luz
  if (valor === null || valor === undefined || Number.isNaN(Number(valor))) return null;
  const value = Number(valor);
  const max = Number(regla.glucosaMaxReferencia);
  const min = regla.glucosaMinReferencia === null || regla.glucosaMinReferencia === undefined ? null : Number(regla.glucosaMinReferencia);
  if (value > max) return 'ROJO';
  const margin = SEMAPHORE_EDGE * (max - (min ?? 0));
  if (value >= max - margin || (min !== null && value <= min + margin)) return 'AMARILLO';
  return 'VERDE';
}
