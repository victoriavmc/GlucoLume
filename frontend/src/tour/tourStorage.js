// Estado de finalización del recorrido, por usuario y por recorrido. Va en localStorage (igual que la postergación del aviso de
// datos recomendados): no cambia nada en la cuenta del backend. Si el navegador no deja leer o escribir (modo privado, datos
// bloqueados), el recorrido sigue funcionando; solo no recuerda que ya se completó.
import { TOUR_VERSION } from './tourSteps.js';

export function tourStorageKey(idUsuario, tourId) {
  return `glucolume.recorrido.${tourId}.${idUsuario}`;
}

export function isTourCompleted(idUsuario, tourId) {
  if (!idUsuario || !tourId) return false;
  try {
    return window.localStorage.getItem(tourStorageKey(idUsuario, tourId)) === String(TOUR_VERSION);
  } catch {
    return false;
  }
}

export function markTourCompleted(idUsuario, tourId) {
  if (!idUsuario || !tourId) return;
  try {
    window.localStorage.setItem(tourStorageKey(idUsuario, tourId), String(TOUR_VERSION));
  } catch {
    // Sin almacenamiento: el recorrido podría volver a aparecer en el próximo ingreso. No es un error para la persona.
  }
}
