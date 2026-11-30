// GlucoLume - MAX30102 en tiempo real (Arduino UNO / ATmega328P)
//
// - El sensor muestrea a 100 Hz: una muestra cada 10 ms. En cada vuelta del bucle se leen las muestras
//   del FIFO y se calculan pulso (BPM) y SpO2 con un algoritmo ligero (sin buffers grandes).
// - Cada 10 ms sale una linea por el Monitor Serie (115200): BPM, SpO2, dedo, IR.
// - La pantalla LCD (16x2, I2C) se actualiza cada 250 ms: escribir 32 caracteres por I2C tarda
//   varios milisegundos y bloquearia la lectura. El FIFO del sensor (32 muestras = 320 ms) guarda
//   lo que llegue mientras tanto, asi no se pierde ninguna muestra.
// - SpO2 = 110 - 25 * R, con R = (AC/DC rojo) / (AC/DC infrarrojo). Es una aproximacion
//   NO calibrada contra un oximetro de referencia. NO es un valor medico.
//
// Librerias: LiquidCrystal_I2C (externa). Wire viene con Arduino AVR.
// El MAX30102 se controla por registros I2C (direccion 0x57, ID 0x15): no hace falta ninguna libreria del sensor.
// Conexion: SDA = A4, SCL = A5 (LCD y MAX30102 en el mismo bus I2C), VIN = 3,3 V o 5 V segun la placa del MAX30102.

#include <Wire.h>
#include <LiquidCrystal_I2C.h>

// --- Parametros ajustables ---------------------------------------------------------------------------------
#define SAMPLE_MS      10      // 100 Hz: una muestra cada 10 ms (coincide con el sensor)
#define SALIDA_MS      10      // linea por Monitor Serie cada 10 ms
#define LCD_CADA_MS    250     // la LCD es lenta por I2C: refresco cada 250 ms
#define DEDO_MIN       10000   // IR (16 bits) por debajo de este valor = sin dedo (ajustar si hace falta)
#define MIN_AMP        40.0f   // amplitud AC minima (cuentas) para detectar latidos
#define REFRACT        30      // muestras entre latidos (30 = 300 ms, max. 200 lpm)
#define MAX_INT        150     // muestras maximas entre latidos (150 = 1500 ms, min. 40 lpm)
#define STALE_MUESTRAS 300     // sin latido en 3 s: se borra el BPM mostrado

// --- Registros del MAX30102 --------------------------------------------------------------------------------
#define MAX30102_ADDR   0x57
#define REG_FIFO_WR     0x04
#define REG_FIFO_OVF    0x05
#define REG_FIFO_RD     0x06
#define REG_FIFO_DATA   0x07
#define REG_FIFO_CONF   0x08
#define REG_MODE        0x09
#define REG_SPO2_CONF   0x0A
#define REG_LED_ROJO    0x0C
#define REG_LED_IR      0x0D
#define REG_PART_ID     0xFF

LiquidCrystal_I2C lcd(0x27, 16, 2);

static bool wr8(uint8_t reg, uint8_t val) {
  Wire.beginTransmission(MAX30102_ADDR);
  Wire.write(reg);
  Wire.write(val);
  return Wire.endTransmission() == 0;
}

static bool rd8(uint8_t reg, uint8_t &val) {
  Wire.beginTransmission(MAX30102_ADDR);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((uint8_t)MAX30102_ADDR, (uint8_t)1) != 1) return false;
  val = Wire.read();
  return true;
}

static void limpiarFIFO() {
  wr8(REG_FIFO_WR, 0);
  wr8(REG_FIFO_OVF, 0);
  wr8(REG_FIFO_RD, 0);
}

static bool sensorIniciar() {
  uint8_t id = 0;
  if (!rd8(REG_PART_ID, id) || id != 0x15) return false;  // 0x15 = MAX30102
  wr8(REG_MODE, 0x40);            // reset
  delay(100);                     // solo en setup
  wr8(REG_FIFO_CONF, 0x00);       // sin promedio: 1 muestra por lectura, 100 Hz
  wr8(REG_SPO2_CONF, 0x27);       // ADC 4096 nA, 100 muestras/s, pulso 411 us (18 bits)
  wr8(REG_LED_ROJO, 0x1F);        // ~6,4 mA
  wr8(REG_LED_IR, 0x1F);          // ~6,4 mA
  wr8(REG_MODE, 0x03);            // modo SpO2: rojo + infrarrojo
  limpiarFIFO();
  return true;
}

// Muestras pendientes en el FIFO (0..32).
// Con el FIFO lleno, WR == RD: los punteros no distinguen "vacio" de "lleno". El contador OVF se queda
// clavado en 31 (no se puede borrar escribiendo), asi que NO se usa como disparador de limpieza
// (antes eso vaciaba el FIFO cada 10 ms y nunca llegaban muestras). Solo se drena cuando WR == RD y el
// contador de desbordamiento ha cambiado desde la ultima vez.
static uint8_t ultimoOv = 0;
static uint8_t fifoDisponibles() {
  uint8_t wp = 0, rp = 0, ov = 0;
  if (!rd8(REG_FIFO_WR, wp) || !rd8(REG_FIFO_RD, rp) || !rd8(REG_FIFO_OVF, ov)) return 0;
  if (wp == rp) {
    bool lleno = (ov != ultimoOv);
    ultimoOv = ov;
    return lleno ? 32 : 0;   // FIFO lleno: leer las 32 muestras
  }
  ultimoOv = ov;
  return (uint8_t)((wp - rp) & 0x1F);
}

// Lee una muestra. En modo SpO2 el FIFO entrega primero ROJO y luego IR, 3 bytes cada uno (18 bits).
static bool leerMuestra(uint16_t &ir, uint16_t &red) {
  Wire.beginTransmission(MAX30102_ADDR);
  Wire.write(REG_FIFO_DATA);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((uint8_t)MAX30102_ADDR, (uint8_t)6) != 6) {
    while (Wire.available()) Wire.read();
    return false;
  }
  uint8_t b[6];
  for (uint8_t i = 0; i < 6; i++) b[i] = Wire.read();
  uint32_t redRaw = ((uint32_t)(b[0] & 0x03) << 16) | ((uint32_t)b[1] << 8) | b[2];
  uint32_t irRaw  = ((uint32_t)(b[3] & 0x03) << 16) | ((uint32_t)b[4] << 8) | b[5];
  red = (uint16_t)(redRaw >> 2);   // 18 -> 16 bits
  ir  = (uint16_t)(irRaw >> 2);
  return true;
}

// --- Estado del algoritmo ----------------------------------------------------------------------------------
static bool     dedo = false;
static uint32_t muestra = 0;          // contador de muestras (1 muestra = 10 ms de sensor)
static float    dcIr = 0, dcRed = 0;  // nivel medio (seguidor lento)
static float    smIr = 0, smRed = 0;  // senal suavizada (paso bajo)
static float    acIr = 0, envIr = 0;  // componente AC de IR y su envolvente
static float    minIr, maxIr, minRed, maxRed;  // extremos desde el ultimo latido (para SpO2)
static uint32_t ultimoLatido = 0;
static bool     armado = false;
static uint16_t intervalos[4];       // ultimos intervalos entre latidos, en muestras
static uint8_t  nInt = 0, iInt = 0;
static float    bpmMedia = 0;
static float    spo2Hist[4];
static uint8_t  nSpo2 = 0, iSpo2 = 0;
static float    spo2Media = 0;
static uint16_t ultimoIr = 0;

static void reiniciarAlgoritmo() {
  dcIr = dcRed = 0;
  envIr = 0;
  armado = false;
  ultimoLatido = 0;
  nInt = iInt = 0;
  bpmMedia = 0;
  nSpo2 = iSpo2 = 0;
  spo2Media = 0;
}

static void registrarLatido() {
  if (ultimoLatido != 0) {
    uint32_t dt = muestra - ultimoLatido;              // intervalo en muestras
    if (dt >= REFRACT && dt <= MAX_INT) {
      intervalos[iInt] = (uint16_t)dt;
      iInt = (iInt + 1) & 3;
      if (nInt < 4) nInt++;
      uint32_t suma = 0;
      for (uint8_t i = 0; i < nInt; i++) suma += intervalos[i];
      // 1 muestra = 10 ms -> BPM = 60000 / (media_dt * 10) = 6000 * nInt / suma
      bpmMedia = 6000.0f * nInt / (float)suma;

      // SpO2 de este intervalo (ventana entre dos latidos)
      float acR = maxRed - minRed, acI = maxIr - minIr;
      if (dcRed > 0 && dcIr > 0 && acR > 0 && acI > 0) {
        float R = (acR / dcRed) / (acI / dcIr);
        if (R > 0.3f && R < 2.5f) {                    // rango plausible
          float s = 110.0f - 25.0f * R;
          if (s > 100.0f) s = 100.0f;
          if (s < 0.0f) s = 0.0f;
          spo2Hist[iSpo2] = s;
          iSpo2 = (iSpo2 + 1) & 3;
          if (nSpo2 < 4) nSpo2++;
          float suma2 = 0;
          for (uint8_t i = 0; i < nSpo2; i++) suma2 += spo2Hist[i];
          spo2Media = suma2 / nSpo2;
        }
      }
    }
  }
  ultimoLatido = muestra;
  minIr = maxIr = smIr;
  minRed = maxRed = smRed;
}

// Procesa una muestra (llega cada 10 ms).
static void procesarMuestra(uint16_t ir, uint16_t red) {
  muestra++;
  ultimoIr = ir;
  dedo = (ir >= DEDO_MIN);
  if (!dedo) {
    reiniciarAlgoritmo();
    return;
  }

  float fIr = ir, fRed = red;
  if (dcIr == 0) {                      // primera muestra con dedo
    dcIr = smIr = fIr;
    dcRed = smRed = fRed;
    minIr = maxIr = smIr;
    minRed = maxRed = smRed;
  }
  dcIr  += 0.01f * (fIr  - dcIr);       // nivel medio: ~1 s
  dcRed += 0.01f * (fRed - dcRed);
  smIr  += 0.25f * (fIr  - smIr);       // paso bajo: ~4 Hz, quita el ruido rapido
  smRed += 0.25f * (fRed - smRed);

  acIr = smIr - dcIr;
  if (acIr > envIr) envIr = acIr;
  else envIr *= 0.995f;                 // la envolvente decae (~0,6 por segundo)

  if (smIr > maxIr) maxIr = smIr;
  if (smIr < minIr) minIr = smIr;
  if (smRed > maxRed) maxRed = smRed;
  if (smRed < minRed) minRed = smRed;

  // Deteccion de latido: cruce ascendente por encima del 50 % de la amplitud, tras bajar del 20 %
  if (envIr > MIN_AMP) {
    if (acIr < 0.2f * envIr) {
      armado = true;
    } else if (armado && acIr > 0.5f * envIr) {
      armado = false;
      if (muestra - ultimoLatido >= REFRACT || ultimoLatido == 0) registrarLatido();
    }
  }
}

// Valores a mostrar: -1 = sin dato valido.
static void valoresActuales(int &bpmOut, int &spo2Out) {
  bpmOut = -1;
  spo2Out = -1;
  if (!dedo || nInt == 0) return;
  if (muestra - ultimoLatido > STALE_MUESTRAS) return;  // latido viejo
  bpmOut = (int)(bpmMedia + 0.5f);
  if (nSpo2 > 0) spo2Out = (int)(spo2Media + 0.5f);
}

// --- Salida ------------------------------------------------------------------------------------------------
static void filaLcd(uint8_t fila, const char *t) {
  lcd.setCursor(0, fila);
  uint8_t i = 0;
  for (; i < 16 && t[i]; i++) lcd.print(t[i]);
  for (; i < 16; i++) lcd.print(' ');
}

static void mostrarLcd(int bpmOut, int spo2Out) {
  char f0[17], f1[17];
  if (!dedo) {
    strcpy(f0, "Ponga el dedo");
    f1[0] = 0;
  } else if (bpmOut < 0) {
    strcpy(f0, "Calculando...");
    f1[0] = 0;
  } else {
    snprintf(f0, sizeof(f0), "BPM:%d", bpmOut);
    if (spo2Out >= 0) snprintf(f1, sizeof(f1), "SpO2:%d%%", spo2Out);
    else strcpy(f1, "SpO2: --");
  }
  filaLcd(0, f0);
  filaLcd(1, f1);
}

static void salidaSerie(int bpmOut, int spo2Out) {
  Serial.print(F("BPM:"));
  if (bpmOut >= 0) Serial.print(bpmOut); else Serial.print(F("--"));
  Serial.print(F(",SpO2:"));
  if (spo2Out >= 0) Serial.print(spo2Out); else Serial.print(F("--"));
  Serial.print(F(",Dedo:"));
  Serial.print(dedo ? 1 : 0);
  Serial.print(F(",IR:"));
  Serial.println(ultimoIr);
}

// --- Programa ----------------------------------------------------------------------------------------------
static uint32_t proximaVuelta = 0;
static uint32_t ultimaLcd = 0;
static uint32_t ultimoDiag = 0;
static uint32_t totalLeidas = 0;

void setup() {
  Serial.begin(115200);
  Wire.begin();
  Wire.setClock(100000UL);        // compatible con LCD I2C PCF8574

  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print(F("GlucoLume"));

  if (!sensorIniciar()) {
    lcd.setCursor(0, 1);
    lcd.print(F("MAX30102 NO"));
    Serial.println(F("ERROR: MAX30102 no detectado en 0x57 (revisar cables)"));
    while (1);
  }
  lcd.clear();
  Serial.println(F("MAX30102 OK. BPM,SpO2,Dedo,IR cada 10 ms. SpO2 NO calibrado."));
  proximaVuelta = millis();
}

void loop() {
  // Ritmo de 10 ms sin bloquear: si la vuelta se retrasa, no se acumulan ticks perdidos.
  uint32_t ahora = millis();
  if ((int32_t)(ahora - proximaVuelta) < 0) return;
  proximaVuelta += SAMPLE_MS;
  if ((int32_t)(ahora - proximaVuelta) > 0) proximaVuelta = ahora + SAMPLE_MS;

  // 1. Leer todas las muestras pendientes del FIFO (normalmente 1 cada 10 ms)
  uint8_t n = fifoDisponibles();
  for (uint8_t i = 0; i < n; i++) {
    uint16_t ir, red;
    if (leerMuestra(ir, red)) {
      procesarMuestra(ir, red);
      totalLeidas++;
    }
  }

  // Diagnostico cada 2 s: registros del sensor y cuantas muestras llegaron
  if (ahora - ultimoDiag >= 2000) {
    ultimoDiag = ahora;
    uint8_t wp = 0, rp = 0, ov = 0, modo = 0, spo = 0;
    rd8(REG_FIFO_WR, wp);
    rd8(REG_FIFO_RD, rp);
    rd8(REG_FIFO_OVF, ov);
    rd8(REG_MODE, modo);
    rd8(REG_SPO2_CONF, spo);
    Serial.print(F("DIAG,WR=")); Serial.print(wp);
    Serial.print(F(",RD=")); Serial.print(rp);
    Serial.print(F(",OVF=")); Serial.print(ov);
    Serial.print(F(",MODE=0x")); Serial.print(modo, HEX);
    Serial.print(F(",SPO2CONF=0x")); Serial.print(spo, HEX);
    Serial.print(F(",LEIDAS=")); Serial.println(totalLeidas);
  }

  int bpmOut, spo2Out;
  valoresActuales(bpmOut, spo2Out);

  // 2. Salida cada 10 ms
  salidaSerie(bpmOut, spo2Out);

  // 3. Pantalla cada 250 ms
  if (ahora - ultimaLcd >= LCD_CADA_MS) {
    ultimaLcd = ahora;
    mostrarLcd(bpmOut, spo2Out);
  }
}
