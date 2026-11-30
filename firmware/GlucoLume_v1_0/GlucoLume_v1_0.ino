// GlucoLume v1.0 - MAX30102 + LCD 16x2 I2C (Arduino UNO)
//
// Flujo en pantalla:
//   ESPERA     : "GlucoLume / Ingresar un dedo"      (sin dedo)
//   CARGANDO   : "Cargando..."                        (dedo puesto, midiendo)
//   RESULTADO  : "SpO2: xx%  /  BPM: xx"              (10 s)
//                 - si sigue el dedo al terminar los 10 s, vuelve a medir (CARGANDO)
//                 - si saca el dedo, vuelve a ESPERA (en cualquier momento)
//
// Muestreo a 100 Hz (una muestra cada 10 ms). Por Monitor Serie (115200) sale una linea cada 10 ms:
//   BPM,SpO2,Dedo,IR,Estado
//
// AVISO: SpO2 = 110 - 25*R es una aproximacion NO calibrada. BPM tampoco es un valor clinico.
//        No usar para decisiones medicas ni de insulina.
//
// Librerias: LiquidCrystal_I2C (externa). Wire viene con Arduino AVR.
// Conexion: SDA = A4, SCL = A5 (LCD y MAX30102 en el mismo bus I2C).

#include <Wire.h>
#include <LiquidCrystal_I2C.h>

// --- Parametros ajustables ---------------------------------------------------------------------------------
#define SAMPLE_MS          10        // 100 Hz: una muestra cada 10 ms
#define LCD_CADA_MS        250       // refresco de la LCD (es lenta por I2C)
#define DEDO_MIN           10000     // IR (16 bits) por debajo = sin dedo
#define MIN_AMP            40.0f     // amplitud AC minima (cuentas) para detectar latidos
#define REFRACT            30        // muestras entre latidos (300 ms, max. 200 lpm)
#define MAX_INT            150       // muestras maximas entre latidos (1500 ms, min. 40 lpm)
#define STALE_MUESTRAS     300       // sin latido en 3 s: no se muestra BPM
#define LATIDOS_MIN        3         // latidos minimos antes de dar un resultado
#define TIEMPO_RESULTADO_MS 10000UL  // tiempo que queda el resultado en pantalla
#define TIMEOUT_MEDIR_MS   40000UL   // si no hay resultado en 40 s, se vuelve a empezar la medicion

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
  wr8(REG_FIFO_CONF, 0x00);       // sin promedio: 100 Hz
  wr8(REG_SPO2_CONF, 0x27);       // ADC 4096 nA, 100 muestras/s, pulso 411 us (18 bits)
  wr8(REG_LED_ROJO, 0x1F);        // ~6,4 mA
  wr8(REG_LED_IR, 0x1F);          // ~6,4 mA
  wr8(REG_MODE, 0x03);            // modo SpO2: rojo + infrarrojo
  limpiarFIFO();
  return true;
}

// Muestras pendientes en el FIFO (0..32).
// Con el FIFO lleno, WR == RD: los punteros no distinguen "vacio" de "lleno". El contador OVF se queda
// clavado en 31 (no se puede borrar escribiendo), asi que NO se usa como disparador de limpieza.
// Solo se drena cuando WR == RD y el contador de desbordamiento ha cambiado desde la ultima vez.
static uint8_t ultimoOv = 0;
static uint8_t fifoDisponibles() {
  uint8_t wp = 0, rp = 0, ov = 0;
  if (!rd8(REG_FIFO_WR, wp) || !rd8(REG_FIFO_RD, rp) || !rd8(REG_FIFO_OVF, ov)) return 0;
  if (wp == rp) {
    bool lleno = (ov != ultimoOv);
    ultimoOv = ov;
    return lleno ? 32 : 0;
  }
  ultimoOv = ov;
  return (uint8_t)((wp - rp) & 0x1F);
}

// En modo SpO2 el FIFO entrega primero ROJO y luego IR, 3 bytes cada uno (18 bits).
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
static uint32_t muestra = 0;          // 1 muestra = 10 ms de sensor
static float    dcIr = 0, dcRed = 0;
static float    smIr = 0, smRed = 0;
static float    acIr = 0, envIr = 0;
static float    minIr, maxIr, minRed, maxRed;
static uint32_t ultimoLatido = 0;
static bool     armado = false;
static uint16_t intervalos[4];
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
    uint32_t dt = muestra - ultimoLatido;
    if (dt >= REFRACT && dt <= MAX_INT) {
      intervalos[iInt] = (uint16_t)dt;
      iInt = (iInt + 1) & 3;
      if (nInt < 4) nInt++;
      uint32_t suma = 0;
      for (uint8_t i = 0; i < nInt; i++) suma += intervalos[i];
      bpmMedia = 6000.0f * nInt / (float)suma;   // 1 muestra = 10 ms

      float acR = maxRed - minRed, acI = maxIr - minIr;
      if (dcRed > 0 && dcIr > 0 && acR > 0 && acI > 0) {
        float R = (acR / dcRed) / (acI / dcIr);
        if (R > 0.3f && R < 2.5f) {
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

static void procesarMuestra(uint16_t ir, uint16_t red) {
  muestra++;
  ultimoIr = ir;
  dedo = (ir >= DEDO_MIN);
  if (!dedo) {
    reiniciarAlgoritmo();
    return;
  }

  float fIr = ir, fRed = red;
  if (dcIr == 0) {
    dcIr = smIr = fIr;
    dcRed = smRed = fRed;
    minIr = maxIr = smIr;
    minRed = maxRed = smRed;
  }
  dcIr  += 0.01f * (fIr  - dcIr);
  dcRed += 0.01f * (fRed - dcRed);
  smIr  += 0.25f * (fIr  - smIr);
  smRed += 0.25f * (fRed - smRed);

  acIr = smIr - dcIr;
  if (acIr > envIr) envIr = acIr;
  else envIr *= 0.995f;

  if (smIr > maxIr) maxIr = smIr;
  if (smIr < minIr) minIr = smIr;
  if (smRed > maxRed) maxRed = smRed;
  if (smRed < minRed) minRed = smRed;

  if (envIr > MIN_AMP) {
    if (acIr < 0.2f * envIr) {
      armado = true;
    } else if (armado && acIr > 0.5f * envIr) {
      armado = false;
      if (muestra - ultimoLatido >= REFRACT || ultimoLatido == 0) registrarLatido();
    }
  }
}

// Valores actuales: -1 = sin dato valido.
static void valoresActuales(int &bpmOut, int &spo2Out) {
  bpmOut = -1;
  spo2Out = -1;
  if (!dedo || nInt == 0) return;
  if (muestra - ultimoLatido > STALE_MUESTRAS) return;
  bpmOut = (int)(bpmMedia + 0.5f);
  if (nSpo2 > 0) spo2Out = (int)(spo2Media + 0.5f);
}

// --- Maquina de estados ------------------------------------------------------------------------------------
enum Estado : uint8_t { ESPERA, CARGANDO, RESULTADO };
static Estado   estado = ESPERA;
static uint32_t tEstado = 0;
static int      bpmFinal = -1, spo2Final = -1;   // valores congelados para mostrar 10 s

// Se usa uint8_t (no el tipo Estado) en las firmas: el IDE genera prototipos automaticos antes del enum.
static const char *nombreEstado(uint8_t e) {
  switch (e) {
    case ESPERA:    return "ESPERA";
    case CARGANDO:  return "CARGANDO";
    default:        return "RESULTADO";
  }
}

static void cambiarEstado(uint8_t nuevo, uint32_t ahora) {
  estado = (Estado)nuevo;
  tEstado = ahora;
}

static void actualizarEstado(uint32_t ahora, int bpmOut, int spo2Out) {
  switch (estado) {
    case ESPERA:
      if (dedo) {
        reiniciarAlgoritmo();
        cambiarEstado(CARGANDO, ahora);
      }
      break;

    case CARGANDO:
      if (!dedo) {
        cambiarEstado(ESPERA, ahora);
      } else if (nInt >= LATIDOS_MIN && nSpo2 >= LATIDOS_MIN && bpmOut >= 0 && spo2Out >= 0) {
        bpmFinal = bpmOut;
        spo2Final = spo2Out;
        cambiarEstado(RESULTADO, ahora);
      } else if (ahora - tEstado > TIMEOUT_MEDIR_MS) {
        reiniciarAlgoritmo();          // no hubo resultado: se vuelve a medir
        tEstado = ahora;
      }
      break;

    case RESULTADO:
      if (!dedo) {
        cambiarEstado(ESPERA, ahora);
      } else if (ahora - tEstado >= TIEMPO_RESULTADO_MS) {
        reiniciarAlgoritmo();          // sigue el dedo: medir de nuevo
        cambiarEstado(CARGANDO, ahora);
      }
      break;
  }
}

// --- Salida ------------------------------------------------------------------------------------------------
static void filaLcd(uint8_t fila, const char *t) {
  lcd.setCursor(0, fila);
  uint8_t i = 0;
  for (; i < 16 && t[i]; i++) lcd.print(t[i]);
  for (; i < 16; i++) lcd.print(' ');
}

static void mostrarLcd() {
  char f0[17], f1[17];
  f0[0] = f1[0] = 0;
  switch (estado) {
    case ESPERA:
      strcpy(f0, "GlucoLume");
      strcpy(f1, "Ingresar un dedo");
      break;
    case CARGANDO:
      strcpy(f0, "Cargando...");
      break;
    case RESULTADO:
      snprintf(f0, sizeof(f0), "SpO2: %d %%", spo2Final);
      snprintf(f1, sizeof(f1), "BPM: %d", bpmFinal);
      break;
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
  Serial.print(ultimoIr);
  Serial.print(F(",Estado:"));
  Serial.println(nombreEstado(estado));
}

// --- Programa ----------------------------------------------------------------------------------------------
static uint32_t proximaVuelta = 0;
static uint32_t ultimaLcd = 0;

void setup() {
  Serial.begin(115200);
  Wire.begin();
  Wire.setClock(100000UL);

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
  Serial.println(F("GlucoLume v1.0 OK. BPM,SpO2,Dedo,IR,Estado cada 10 ms. SpO2 NO calibrado."));
  cambiarEstado(ESPERA, millis());
  proximaVuelta = millis();
}

void loop() {
  uint32_t ahora = millis();
  if ((int32_t)(ahora - proximaVuelta) < 0) return;
  proximaVuelta += SAMPLE_MS;
  if ((int32_t)(ahora - proximaVuelta) > 0) proximaVuelta = ahora + SAMPLE_MS;

  // 1. Leer las muestras pendientes del FIFO
  uint8_t n = fifoDisponibles();
  for (uint8_t i = 0; i < n; i++) {
    uint16_t ir, red;
    if (leerMuestra(ir, red)) procesarMuestra(ir, red);
  }

  // 2. Valores y estado
  int bpmOut, spo2Out;
  valoresActuales(bpmOut, spo2Out);
  actualizarEstado(ahora, bpmOut, spo2Out);

  // 3. Salida serie cada 10 ms
  salidaSerie(bpmOut, spo2Out);

  // 4. Pantalla cada 250 ms
  if (ahora - ultimaLcd >= LCD_CADA_MS) {
    ultimaLcd = ahora;
    mostrarLcd();
  }
}
