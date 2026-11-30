// Semáforo local: mismos casos que `glucoseReference.semaphore` del backend (tope, piso, 10 % de borde, sin piso, sin regla).

import { describe, expect, it } from 'vitest';

import { semaforoDeRegla, semaforoSpo2 } from './lightRules.js';

describe('semaforoSpo2 (orientativo)', () => {
  it.each([
    [100, 'VERDE'],
    [95, 'VERDE'],
    [94.9, 'AMARILLO'],
    [90, 'AMARILLO'],
    [89.9, 'ROJO'],
  ])('con SpO₂ %s %% el semáforo es %s', (valor, color) => {
    expect(semaforoSpo2(valor)).toBe(color);
  });

  it('sin valor no califica nada', () => {
    expect(semaforoSpo2(null)).toBeNull();
    expect(semaforoSpo2(undefined)).toBeNull();
  });
});

const ayuno = { glucosaMinReferencia: 70, glucosaMaxReferencia: 105 }; // margen = 3.5 mg/dL
const sinPiso = { glucosaMinReferencia: null, glucosaMaxReferencia: 140 }; // margen = 14 mg/dL

describe('semaforoDeRegla', () => {
  it.each([
    [60, 'AMARILLO'], // por debajo del piso
    [70, 'AMARILLO'], // en el piso
    [73, 'AMARILLO'], // dentro del 10 % junto al piso
    [80, 'VERDE'],
    [101, 'VERDE'], // justo fuera del 10 % junto al tope (empieza en 101.5)
    [102, 'AMARILLO'], // dentro del 10 % junto al tope
    [105, 'AMARILLO'], // en el tope
    [106, 'ROJO'], // por encima del tope
  ])('con %s mg/dL el semáforo es %s', (valor, color) => {
    expect(semaforoDeRegla(ayuno, valor)).toBe(color);
  });

  it('sin piso, el borde es el 10 % del tope y solo hay tope', () => {
    expect(semaforoDeRegla(sinPiso, 100)).toBe('VERDE');
    expect(semaforoDeRegla(sinPiso, 128)).toBe('AMARILLO');
    expect(semaforoDeRegla(sinPiso, 141)).toBe('ROJO');
  });

  it('sin regla, sin límites o sin valor no hay luz', () => {
    expect(semaforoDeRegla(null, 90)).toBeNull();
    expect(semaforoDeRegla({ glucosaMinReferencia: null, glucosaMaxReferencia: null }, 90)).toBeNull();
    expect(semaforoDeRegla(ayuno, null)).toBeNull();
    expect(semaforoDeRegla(ayuno, undefined)).toBeNull();
  });
});
