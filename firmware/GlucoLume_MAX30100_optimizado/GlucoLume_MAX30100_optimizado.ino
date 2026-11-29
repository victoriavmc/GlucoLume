// Prueba: LCD con "Hola mundo" y lectura del MAX30102 (driver DevLab).
// Con el dedo puesto calcula pulso (BPM) y SpO2 con el algoritmo de DevLab (spo2_algorithm.h)
// y los muestra cada segundo en el LCD y en el Monitor Serie a 115200.
// El algoritmo espera 25 Hz y ventanas de 100 muestras (4 s): por eso el sensor va a 50 Hz con promedio 2 (= 25 Hz).
// El SpO2 no esta calibrado contra un oximetro de referencia: no usar como valor medico.

#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include "DevLab_MAX30102.h"
#include "spo2_algorithm.h"

#define BUF_LEN   100   // 100 muestras a 25 Hz = 4 s de senal (ventana del algoritmo)
#define NUEVAS    25    // muestras nuevas entre calculos (1 s)
#define DEDO_MIN  10000 // IR en escala 16 bits por debajo de esto = sin dedo

LiquidCrystal_I2C lcd(0x27, 16, 2);
DevLab_MAX30102 sensor;

uint16_t irBuf[BUF_LEN], redBuf[BUF_LEN];
int32_t  spo2 = 0, bpm = 0;
int8_t   spo2Valid = 0, bpmValid = 0;
uint32_t ultimaImpresion = 0;

// Toma una muestra nueva del FIFO. Los datos son de 18 bits; se pasan a 16 (>> 2) para el algoritmo del UNO.
void leerMuestra(uint16_t &ir, uint16_t &red) {
  while (!sensor.available()) sensor.check();
  ir  = (uint16_t)(sensor.getFIFOIR()  >> 2);
  red = (uint16_t)(sensor.getFIFORed() >> 2);
  sensor.nextSample();
}

void lcdFila(uint8_t fila, const char *texto) {
  lcd.setCursor(0, fila);
  uint8_t i = 0;
  for (; i < 16 && texto[i]; i++) lcd.print(texto[i]);
  for (; i < 16; i++) lcd.print(' ');
}

void setup() {
  Serial.begin(115200);

  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print(F("Hola mundo"));
  Serial.println(F("LCD: Hola mundo"));

  if (!sensor.begin(Wire, I2C_SPEED_STANDARD)) {
    lcd.setCursor(0, 1);
    lcd.print(F("MAX30102 NO"));
    Serial.println(F("MAX30102 NO detectado (revisar cables y alimentacion)"));
    while (1);
  }
  sensor.setup(0x3F, 2, 2, 50, 411, 4096);  // rojo + IR, 50 Hz con promedio 2 = 25 Hz
  Serial.println(F("MAX30102 OK. Llenando la ventana (4 s), ponga el dedo."));
  lcd.setCursor(0, 1);
  lcd.print(F("Ponga el dedo"));

  // Llenar la primera ventana de 4 s antes del primer calculo
  for (uint8_t i = 0; i < BUF_LEN; i++) leerMuestra(irBuf[i], redBuf[i]);
  maxim_heart_rate_and_oxygen_saturation(irBuf, BUF_LEN, redBuf, &spo2, &spo2Valid, &bpm, &bpmValid);
}

void loop() {
  // Desplazar la ventana y tomar NUEVAS muestras
  for (uint8_t i = NUEVAS; i < BUF_LEN; i++) {
    irBuf[i - NUEVAS]  = irBuf[i];
    redBuf[i - NUEVAS] = redBuf[i];
  }
  for (uint8_t i = BUF_LEN - NUEVAS; i < BUF_LEN; i++) leerMuestra(irBuf[i], redBuf[i]);

  maxim_heart_rate_and_oxygen_saturation(irBuf, BUF_LEN, redBuf, &spo2, &spo2Valid, &bpm, &bpmValid);

  // Mostrar cada 1 s
  if (millis() - ultimaImpresion < 1000) return;
  ultimaImpresion = millis();

  bool dedo = irBuf[BUF_LEN - 1] > DEDO_MIN;
  char b[8], s[8], fila0[17], fila1[17];
  if (dedo && bpmValid)  snprintf(b, sizeof(b), "%ld", (long)bpm);  else strcpy(b, "--");
  if (dedo && spo2Valid) snprintf(s, sizeof(s), "%ld", (long)spo2); else strcpy(s, "--");

  // LCD
  if (!dedo) {
    strcpy(fila0, "Ponga el dedo");
    fila1[0] = 0;
  } else {
    snprintf(fila0, sizeof(fila0), "BPM:%s", b);
    snprintf(fila1, sizeof(fila1), "SpO2:%s%%", s);
  }
  lcdFila(0, fila0);
  lcdFila(1, fila1);

  // Monitor Serie
  Serial.print(F("Dedo:")); Serial.print(dedo ? 1 : 0);
  Serial.print(F("  BPM:")); Serial.print(b);
  Serial.print(F("  SpO2:")); Serial.print(s);
  Serial.print(F("  IR:")); Serial.println(irBuf[BUF_LEN - 1]);
}
