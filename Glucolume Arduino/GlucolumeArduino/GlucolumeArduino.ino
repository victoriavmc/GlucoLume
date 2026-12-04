// GlucoLume - MAX30102 + LCD 16x2 I2C + USB / Bluetooth HC-06 (Arduino UNO)
// Version sin firma: el dispositivo envia sus lineas en texto plano (USB y Bluetooth).
//
// Nombre del dispositivo: NOMBRE_DISPOSITIVO (abajo). Se informa en la linea de identificacion
// y, si BT_CONFIGURAR_NOMBRE = 1, se graba en el HC-06 al arrancar (AT+NAME<nombre>).
//
// Pantalla (maquina de estados):
//   ESPERA     : "GlucoLume / Ingresar un dedo"   (sin dedo)
//   CARGANDO   : "Midiendo n/3" + onda             (dedo puesto, midiendo)
//   RESULTADO  : "SpO2: xx %" / "BPM: xx G:yyy"    (10 s). Si sigue el dedo, vuelve a medir; si lo saca, ESPERA.
//
// Protocolo para el sistema, una linea por segundo:
//   BPM:76.43,SpO2:99.65,GluExp_mgdl:117.0,Origen:EXPERIMENTAL,IndiceOptico:2.41492,SenalValida:1,Dedo:1,Muestras:100
//   Durante la pantalla RESULTADO (10 s) se agregan Resultado:<n>,ResBPM:<bpm>,ResSpO2:<spo2>,ResGlu:<mg/dL|NA>
//   (los mismos valores enteros de la pantalla, congelados).
//   Identificacion GLUCOLUME,ID=<uuid>,NOMBRE=<nombre>,SENSOR=MAX30102,FW=...,SR=100 cada 10 s y ante el comando ID.
//   Bloques de señal PPG,<seq>,<mascara>,<v0>..<v24> a 25 muestras/s (1 por segundo).
//
// GLUCOSA = indice EXPERIMENTAL, no medicion validada:
//   x = dA_ir / dA_rojo (absorbancia pulsatil de cada LED) y recta G = a + b*x ajustada con referencias
//   capilares (CAL,<mg/dL>, minimo 3). Los LED de 660/880 nm no aislan la glucosa.
//   SpO2 = 110 - 25*R (heuristica no calibrada). NINGUNO sirve para decisiones clinicas ni de insulina.
//   Calibrar de nuevo si se cambia de sensor.
//   DEMO,ON es valor sintetico (solo pruebas). Ver MODO_GLUCO_DEMO_INICIAL.
//
// Comandos (USB 115200 o Bluetooth 9600, terminados en salto de linea):
//   CAL,<mg/dL>  punto de calibracion con la lectura actual  |  CALCLR  borra calibracion
//   DEMO,ON / DEMO,OFF  valor sintetico (solo pruebas; Origen:DEMO)
//   ID  vuelve a informar la identificacion
//   PLOT,ON / PLOT,OFF  modo para el Serial Plotter de Arduino IDE: en ON solo sale una linea por segundo
//     con LPM:<n>,SpO2:<n>,Glucosa:<n> (solo los valores vigentes). Se corta el resto de la salida
//     (PPG, linea completa, identificacion periodica). Al reiniciar arranca en OFF.
//   Cualquier otra linea enviada por USB se reenvia al HC-06 (para configurarlo con AT).
//
// Librerias: LiquidCrystal_I2C (externa). Wire, SoftwareSerial, EEPROM vienen con Arduino AVR.
// Conexion: SDA = A4, SCL = A5 (LCD y MAX30102 en el mismo bus).
// HC-06: TXD del modulo -> pin 10 (RX de Arduino), RXD del modulo -> pin 11 (TX de Arduino).
//        Alimentar el HC-06 con 5 V; si usa 3,3 V en RXD, poner un divisor de tension en la linea de 5 V.

#include <Wire.h>
#include <SoftwareSerial.h>
#include <LiquidCrystal_I2C.h>
#include <EEPROM.h>
#include <math.h>
#include <avr/pgmspace.h>

// --- Parametros ajustables ---------------------------------------------------------------------------------
#define FW_VERSION          "1.4.0"
#define NOMBRE_DISPOSITIVO  "GlucoLume"     // nombre del Arduino (maximo 20 caracteres, sin espacios)
#define BT_CONFIGURAR_NOMBRE 1              // 1 = al arrancar graba NOMBRE_DISPOSITIVO en el HC-06 (AT+NAME)
#define SAMPLE_MS           10      // 100 Hz
#define SAMPLE_RATE_HZ      100
#define LCD_CADA_MS         250
#define METRICAS_CADA_MS    1000    // linea para el sistema: una por segundo
#define ID_PERIOD_MS        10000UL
#define DEDO_MIN            10000   // IR (16 bits) por debajo = sin dedo
#define MIN_AMP             40.0f   // amplitud AC minima (cuentas) para detectar latidos
// Seguidor de nivel medio (DC) rapido: con el dedo recien apoyado el nivel sube y se confundia con pulso.
#define DC_ALPHA            0.03f
#define ENV_DECAY           0.99f   // la envolvente se olvida mas rapido
#define REFRACT             30      // 300 ms (max. 200 lpm)
#define MAX_INT             150     // 1500 ms (min. 40 lpm)
#define STALE_MUESTRAS      300     // sin latido en 3 s: no se informa BPM/SpO2/glucosa
#define LATIDOS_MIN         3       // latidos minimos antes de dar un resultado en pantalla
#define REFRESCO_RESULTADO_MS 1000UL  // con el dedo puesto, el resultado de pantalla se actualiza cada 1 s
#define TIMEOUT_MEDIR_MS    40000UL
#define MODO_GLUCO_DEMO_INICIAL 1   // 1 = pruebas: glucosa SINTETICA (Origen:DEMO). Poner 0 antes de usar en serio
#define R_MIN               0.2f
#define R_MAX               3.0f
#define GLU_MIN_MGDL        20.0f
#define GLU_MAX_MGDL        600.0f
#define CAL_MIN             3
#define CAL_MAX             8
#define CAL_MAGIC           0x474C
#define CAL_FRESH_MS        8000UL
#define CMD_MAX_BT          23
#define CMD_MAX_USB        39
#define ID_EEPROM_ADDR      100     // despues de CalData (67 bytes desde 0)
#define ID_MAGIC            0x4944

// Estructuras antes de cualquier funcion (el IDE genera prototipos automaticos).
struct CalData {
  uint16_t magic;
  uint8_t  n;
  float    x[CAL_MAX];
  float    g[CAL_MAX];
};
struct DevId {
  uint16_t magic;
  uint8_t  bytes[16];
  uint8_t  check;
};

SoftwareSerial miBluetooth(10, 11);   // HC-06: RX = 10, TX = 11
LiquidCrystal_I2C lcd(0x27, 16, 2);
static bool modoGlucoDemo = (MODO_GLUCO_DEMO_INICIAL != 0);
static bool modoPlotter = false;         // PLOT,ON: salida reducida para el Serial Plotter (no se guarda en EEPROM)

// Salida unica: cada linea va por USB y por Bluetooth a la vez.
class SalidaDual : public Print {
public:
  size_t write(uint8_t c) override {
    Serial.write(c);
    miBluetooth.write(c);
    return 1;
  }
};
static SalidaDual out;

// --- MAX30102 por I2C (registros) --------------------------------------------------------------------------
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
  wr8(REG_MODE, 0x40);
  delay(100);
  wr8(REG_FIFO_CONF, 0x00);
  wr8(REG_SPO2_CONF, 0x27);   // 4096 nA, 100 muestras/s, 411 us
  wr8(REG_LED_ROJO, 0x1F);
  wr8(REG_LED_IR, 0x1F);
  wr8(REG_MODE, 0x03);        // rojo + IR
  limpiarFIFO();
  return true;
}

// Con el FIFO lleno WR == RD y OVF queda clavado en 31: solo se drena cuando WR == RD y OVF cambio.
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

// En modo SpO2 el FIFO entrega ROJO y luego IR (3 bytes cada uno, 18 bits).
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
  red = (uint16_t)(redRaw >> 2);
  ir  = (uint16_t)(irRaw >> 2);
  return true;
}

// --- Algoritmo ---------------------------------------------------------------------------------------------
static bool     dedo = false;
static uint32_t muestra = 0;           // 1 muestra = 10 ms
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
static uint16_t muestrasSeg = 0;      // muestras en el ultimo segundo (campo Muestras)

// Visualizacion de la señal en pantalla mientras mide
static float    sumAc = 0;            // suma de la componente AC desde el ultimo refresco de la LCD
static uint16_t nAc = 0;
static uint8_t  onda[16];             // nivel 0 (vacio) .. 7 de las ultimas 16 columnas
static uint8_t  latidosTotal = 0;     // latidos validos de esta medicion (progreso en pantalla)

// Indice optico y glucosa experimental (ultimo latido valido)
static float    lastX = 0;            // x = dA_ir / dA_rojo
static uint32_t lastXMs = 0;
static bool     xValid = false;
static float    glucose = 0;
static bool     gluValid = false;

// Calibracion (EEPROM)
static CalData  cal;
static bool     calOk = false;
static float    calA = 0, calB = 0;   // G = calA + calB * x

static void reiniciarAlgoritmo() {
  latidosTotal = 0;
  sumAc = 0;
  nAc = 0;
  dcIr = dcRed = 0;
  envIr = 0;
  armado = false;
  ultimoLatido = 0;
  nInt = iInt = 0;
  bpmMedia = 0;
  nSpo2 = iSpo2 = 0;
  spo2Media = 0;
  xValid = false;
  gluValid = false;
}

// Absorbancia de la componente pulsatil (dc = nivel medio, pp = amplitud pico a pico).
static bool pulsatileAbsorbance(float dc, float pp, float &dA) {
  float half = pp * 0.5f;
  if (dc <= 0 || half <= 0 || half >= dc) return false;
  dA = log10((dc + half) / (dc - half));
  return true;
}

// --- Señal PPG: bloques PPG,<seq>,<mascara>,<v0>,...,<v24> a 25 muestras/s (1 bloque por segundo) ---
// Bit i de la mascara = latido detectado en la muestra i. Toma 1 de cada 4 muestras (100 Hz -> 25 Hz).
#define PPG_MUESTRAS_BLOQUE 25
#define PPG_DIEZMADO        4
static int16_t  ppgBuf[PPG_MUESTRAS_BLOQUE];
static uint8_t  ppgN = 0;
static uint32_t ppgMask = 0;
static uint8_t  ppgSeq = 0;
static bool     latidoPendiente = false;
static void enviarPpg();
static void muestraPpg(float acIr);

static void registrarLatido() {
  latidoPendiente = true;
  if (ultimoLatido != 0) {
    uint32_t dt = muestra - ultimoLatido;
    if (dt >= REFRACT && dt <= MAX_INT) {
      intervalos[iInt] = (uint16_t)dt;
      iInt = (iInt + 1) & 3;
      if (nInt < 4) nInt++;
      uint32_t suma = 0;
      for (uint8_t i = 0; i < nInt; i++) suma += intervalos[i];
      bpmMedia = 6000.0f * nInt / (float)suma;   // 1 muestra = 10 ms
      if (latidosTotal < 255) latidosTotal++;

      // Ventana entre dos latidos: absorbancias pulsatiles de rojo e IR
      float acR = maxRed - minRed, acI = maxIr - minIr;
      float dAi, dAr;
      xValid = false;
      gluValid = false;
      if (pulsatileAbsorbance(dcIr, acI, dAi) && pulsatileAbsorbance(dcRed, acR, dAr)) {
        float R = dAr / dAi;
        if (R >= R_MIN && R <= R_MAX) {
          float s = 110.0f - 25.0f * R;   // heuristica no calibrada
          if (s > 100.0f) s = 100.0f;
          if (s < 0.0f) s = 0.0f;
          spo2Hist[iSpo2] = s;
          iSpo2 = (iSpo2 + 1) & 3;
          if (nSpo2 < 4) nSpo2++;
          float suma2 = 0;
          for (uint8_t i = 0; i < nSpo2; i++) suma2 += spo2Hist[i];
          spo2Media = suma2 / nSpo2;

          lastX = 1.0f / R;               // = dA_ir / dA_rojo
          lastXMs = millis();
          xValid = true;
          if (calOk) {
            float g = calA + calB * lastX;
            if (isfinite(g) && g >= GLU_MIN_MGDL && g <= GLU_MAX_MGDL) {
              glucose = g;
              gluValid = true;
            }
          }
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
  muestrasSeg++;
  ultimoIr = ir;
  dedo = (ir >= DEDO_MIN);
  if (!dedo) {
    enviarPpg();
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
  dcIr  += DC_ALPHA * (fIr  - dcIr);
  dcRed += DC_ALPHA * (fRed - dcRed);
  smIr  += 0.25f * (fIr  - smIr);
  smRed += 0.25f * (fRed - smRed);

  acIr = smIr - dcIr;
  if (muestra % PPG_DIEZMADO == 0) muestraPpg(acIr);
  sumAc += acIr;
  nAc++;
  if (acIr > envIr) envIr = acIr;
  else envIr *= ENV_DECAY;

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

static bool glucosaVigente() { return gluValid && (muestra - ultimoLatido <= STALE_MUESTRAS); }
static bool indiceVigente()  { return xValid && dedo && (muestra - ultimoLatido <= STALE_MUESTRAS); }

// Valores actuales: 0 = sin dato (convencion del protocolo).
static void valoresActuales(float &bpmOut, float &spo2Out) {
  bpmOut = 0;
  spo2Out = 0;
  if (!dedo || nInt == 0) return;
  if (muestra - ultimoLatido > STALE_MUESTRAS) return;
  bpmOut = bpmMedia;
  if (nSpo2 > 0) spo2Out = spo2Media;
}

// --- Calibracion (EEPROM) ----------------------------------------------------------------------------------
static void fitCalibration() {
  calOk = false;
  if (cal.n < CAL_MIN) return;
  float xm = 0, gm = 0;
  for (uint8_t i = 0; i < cal.n; i++) { xm += cal.x[i]; gm += cal.g[i]; }
  xm /= cal.n; gm /= cal.n;
  float sxx = 0, sxy = 0;
  for (uint8_t i = 0; i < cal.n; i++) {
    sxx += (cal.x[i] - xm) * (cal.x[i] - xm);
    sxy += (cal.x[i] - xm) * (cal.g[i] - gm);
  }
  if (sxx < 1e-4f) return;
  calB = sxy / sxx;
  calA = gm - calB * xm;
  calOk = true;
}

static void loadCalibration() {
  EEPROM.get(0, cal);
  if (cal.magic != CAL_MAGIC || cal.n > CAL_MAX) {
    memset(&cal, 0, sizeof(cal));
    cal.magic = CAL_MAGIC;
  }
  for (uint8_t i = 0; i < cal.n; i++) {
    if (!isfinite(cal.x[i]) || !isfinite(cal.g[i]) || cal.g[i] < GLU_MIN_MGDL || cal.g[i] > GLU_MAX_MGDL) {
      memset(&cal, 0, sizeof(cal));
      cal.magic = CAL_MAGIC;
      break;
    }
  }
  fitCalibration();
}

static void saveCalibration() { EEPROM.put(0, cal); }

// --- Identidad persistente (EEPROM) ------------------------------------------------------------------------
static DevId    devId;
static char     devIdText[37];
static uint32_t tsLastId = 0;

static uint8_t idCheck(const DevId &d) {
  uint8_t c = 0x5A;
  for (uint8_t i = 0; i < 16; i++) c = (uint8_t)((c << 1) | (c >> 7)) ^ d.bytes[i];
  return c;
}

static void generateId() {
  uint32_t h = 2166136261UL ^ micros();
  for (uint8_t i = 0; i < 16; i++) {
    uint8_t acc = 0;
    for (uint8_t k = 0; k < 8; k++) {
      acc = (uint8_t)((acc << 1) | (analogRead(A0 + (k & 3)) & 1));
      delayMicroseconds(37 + (micros() & 0x1F));
    }
    h = (h ^ acc ^ (micros() & 0xFF)) * 16777619UL;
    devId.bytes[i] = (uint8_t)(h >> 11) ^ acc;
  }
  devId.bytes[6] = (devId.bytes[6] & 0x0F) | 0x40;  // UUID v4
  devId.bytes[8] = (devId.bytes[8] & 0x3F) | 0x80;
}

static void loadIdentity() {
  EEPROM.get(ID_EEPROM_ADDR, devId);
  if (devId.magic != ID_MAGIC || devId.check != idCheck(devId)) {
    generateId();
    devId.magic = ID_MAGIC;
    devId.check = idCheck(devId);
    EEPROM.put(ID_EEPROM_ADDR, devId);
  }
  static const char HEX_DIGITS[] = "0123456789abcdef";
  uint8_t pos = 0;
  for (uint8_t i = 0; i < 16; i++) {
    if (i == 4 || i == 6 || i == 8 || i == 10) devIdText[pos++] = '-';
    devIdText[pos++] = HEX_DIGITS[devId.bytes[i] >> 4];
    devIdText[pos++] = HEX_DIGITS[devId.bytes[i] & 0x0F];
  }
  devIdText[pos] = 0;
}

// --- Bluetooth HC-06 ---------------------------------------------------------------------------------------
// Graba el nombre en el modulo al arrancar. El HC-06 responde "OKsetname" si lo acepta.
static void configurarNombreBluetooth() {
#if BT_CONFIGURAR_NOMBRE
  delay(1100);                          // el HC-06 necesita un momento tras encenderse
  miBluetooth.print(F("AT+NAME"));
  miBluetooth.print(F(NOMBRE_DISPOSITIVO));
  delay(500);
#endif
}

// --- Salida ------------------------------------------------------------------------------------------------
// Bloques PPG (ver «Señal PPG» junto a registrarLatido).
static void enviarPpg() {
  if (modoPlotter) { ppgN = 0; ppgMask = 0; return; }   // el plotter no recibe bloques PPG
  if (ppgN == 0) return;
  out.print(F("PPG,"));
  out.print(ppgSeq++);
  out.print(',');
  out.print(ppgMask);
  for (uint8_t i = 0; i < ppgN; i++) {
    out.print(',');
    out.print(ppgBuf[i]);
  }
  out.println();
  ppgN = 0;
  ppgMask = 0;
}

static void muestraPpg(float acIr) {
  if (modoPlotter) return;
  long v = lround(acIr);
  if (v > 32767) v = 32767;
  if (v < -32767) v = -32767;
  if (latidoPendiente) {
    ppgMask |= (1UL << ppgN);
    latidoPendiente = false;
  }
  ppgBuf[ppgN++] = (int16_t)v;
  if (ppgN == PPG_MUESTRAS_BLOQUE) enviarPpg();
}

static void sendIdentity() {
  out.print(F("GLUCOLUME,ID="));
  out.print(devIdText);
  out.print(F(",NOMBRE="));
  out.print(F(NOMBRE_DISPOSITIVO));
  out.print(F(",SENSOR=MAX30102,FW="));
  out.print(F(FW_VERSION));
  out.print(F(",SR="));
  out.println(SAMPLE_RATE_HZ);
  tsLastId = millis();
}

static void say(const __FlashStringHelper *msg) { out.println(msg); }

// --- Comandos ----------------------------------------------------------------------------------------------
static void handleCommand(char *line) {
  if (strcmp_P(line, PSTR("ID")) == 0) { sendIdentity(); return; }
  char msg[48];
  if (strcmp_P(line, PSTR("PLOT,ON")) == 0) {
    modoPlotter = true;
    say(F("MODO:PLOTTER_ACTIVO"));
  } else if (strcmp_P(line, PSTR("PLOT,OFF")) == 0) {
    modoPlotter = false;
    say(F("MODO:PLOTTER_DESACTIVADO"));
  } else if (strcmp_P(line, PSTR("DEMO,ON")) == 0) {
    modoGlucoDemo = true;
    say(F("MODO:DEMO_ACTIVO"));
  } else if (strcmp_P(line, PSTR("DEMO,OFF")) == 0) {
    modoGlucoDemo = false;
    say(F("MODO:DEMO_DESACTIVADO"));
  } else if (strcmp_P(line, PSTR("CALCLR")) == 0) {
    memset(&cal, 0, sizeof(cal));
    cal.magic = CAL_MAGIC;
    saveCalibration();
    fitCalibration();
    say(F("CAL:BORRADA"));
  } else if (strncmp_P(line, PSTR("CAL,"), 4) == 0) {
    float ref = atof(line + 4);
    if (ref < GLU_MIN_MGDL || ref > GLU_MAX_MGDL) {
      say(F("CAL:ERROR,valor fuera de rango"));
    } else if (!xValid || millis() - lastXMs > CAL_FRESH_MS) {
      say(F("CAL:ERROR,sin lectura valida reciente (dedo quieto)"));
    } else {
      if (cal.n == CAL_MAX) {
        for (uint8_t i = 1; i < CAL_MAX; i++) { cal.x[i - 1] = cal.x[i]; cal.g[i - 1] = cal.g[i]; }
        cal.n--;
      }
      cal.x[cal.n] = lastX;
      cal.g[cal.n] = ref;
      cal.n++;
      saveCalibration();
      fitCalibration();
      snprintf_P(msg, sizeof(msg), PSTR("CAL:OK,puntos=%u,ajuste=%s"), cal.n, calOk ? "SI" : "NO");
      out.println(msg);
    }
  }
}

static void feedCommandByte(char c, char *buf, uint8_t &len, uint8_t maxLen) {
  if (c == '\n' || c == '\r') {
    if (len > 0) { buf[len] = 0; handleCommand(buf); }
    len = 0;
  } else if (len < maxLen) {
    buf[len++] = c;
  } else {
    len = 0;
  }
}
static char    pcBuf[CMD_MAX_USB + 1], btBuf[CMD_MAX_BT + 1];
static uint8_t pcLen = 0, btLen = 0;

// --- Origen de la glucosa ----------------------------------------------------------------------------------
// 0 = DEMO (sintetico), 1 = EXPERIMENTAL (calibrado y vigente), 2 = SIN_CALIBRAR (NA)
static uint8_t origenGlucosa() {
  if (modoGlucoDemo) return 0;
  if (calOk && glucosaVigente()) return 1;
  return 2;
}
static float valorGlucosaDemo() {
  return 105.0f + 2.0f * ((millis() / 10000UL) % 9UL);
}

// --- Maquina de estados de pantalla ------------------------------------------------------------------------
enum Estado : uint8_t { ESPERA, CARGANDO, RESULTADO };
static Estado   estado = ESPERA;
static uint32_t tEstado = 0;
static int      bpmFinal = 0, spo2Final = 0;
static char     gluFinal[8];             // "117" o "--" (se actualiza mientras siga el dedo)
static uint32_t tRefrescoResultado = 0;  // última actualización del resultado de pantalla
static bool     demoFinal = false;       // el resultado de pantalla es de prueba (DEMO)
static uint16_t resultadoId = 0;         // numero del ultimo resultado mostrado

static void cambiarEstado(uint8_t nuevo, uint32_t ahora) {
  estado = (Estado)nuevo;
  tEstado = ahora;
}

// Copia los valores vigentes a la pantalla (BPM, SpO2 y glucosa con su origen).
static void fijarResultado(float bpmOut, float spo2Out) {
  bpmFinal = (int)(bpmOut + 0.5f);
  spo2Final = (int)(spo2Out + 0.5f);
  uint8_t og = origenGlucosa();
  demoFinal = (og == 0);
  if (og == 0) snprintf(gluFinal, sizeof(gluFinal), "%d", (int)(valorGlucosaDemo() + 0.5f));
  else if (og == 1) snprintf(gluFinal, sizeof(gluFinal), "%d", (int)(glucose + 0.5f));
  else strcpy(gluFinal, "--");
}

static void actualizarEstado(uint32_t ahora, float bpmOut, float spo2Out) {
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
      } else if (nInt >= LATIDOS_MIN && nSpo2 >= LATIDOS_MIN && bpmOut > 0 && spo2Out > 0) {
        fijarResultado(bpmOut, spo2Out);
        resultadoId++;
        tRefrescoResultado = ahora;
        cambiarEstado(RESULTADO, ahora);
      } else if (ahora - tEstado > TIMEOUT_MEDIR_MS) {
        reiniciarAlgoritmo();
        tEstado = ahora;
      }
      break;

    case RESULTADO:
      // Con el dedo puesto el algoritmo sigue corriendo y el resultado se actualiza; sin dedo vuelve a ESPERA.
      if (!dedo) {
        cambiarEstado(ESPERA, ahora);
      } else if (bpmOut > 0 && spo2Out > 0 && ahora - tRefrescoResultado >= REFRESCO_RESULTADO_MS) {
        fijarResultado(bpmOut, spo2Out);
        tRefrescoResultado = ahora;
      }
      break;
  }
}

// --- Pantalla ----------------------------------------------------------------------------------------------
static void filaLcd(uint8_t fila, const char *t) {
  lcd.setCursor(0, fila);
  uint8_t i = 0;
  for (; i < 16 && t[i]; i++) lcd.print(t[i]);
  for (; i < 16; i++) lcd.print(' ');
}

// Caracteres de barra (LCD): nivel k = k filas llenas desde abajo (k = 1..7).
static void cargarBarras() {
  for (uint8_t k = 1; k <= 7; k++) {
    uint8_t bytes[8];
    for (uint8_t r = 0; r < 8; r++) bytes[r] = (r >= 8 - k) ? 0x1F : 0x00;
    lcd.createChar(k, bytes);
  }
}

// Cada refresco (250 ms) desplaza la onda y agrega la AC media de ese intervalo, escalada por la envolvente.
static void empujarOnda() {
  uint8_t nivel = 0;
  if (dedo && nAc > 0) {
    float media = sumAc / nAc;
    float esc = (envIr > MIN_AMP) ? envIr : MIN_AMP;
    int v = 4 + (int)lroundf(3.0f * media / esc);
    if (v < 1) v = 1;
    if (v > 7) v = 7;
    nivel = (uint8_t)v;
  }
  memmove(onda, onda + 1, 15);
  onda[15] = nivel;
  sumAc = 0;
  nAc = 0;
}

// Fila 1 con la onda: "Midiendo" se ve como oscilaciones mientras hay dedo.
static void dibujarOnda() {
  lcd.setCursor(0, 1);
  for (uint8_t c = 0; c < 16; c++) {
    if (onda[c]) lcd.write(onda[c]);
    else lcd.write(' ');
  }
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
      snprintf(f0, sizeof(f0), "Midiendo %d/%d", latidosTotal, LATIDOS_MIN);
      break;
    case RESULTADO:
      snprintf(f0, sizeof(f0), demoFinal ? "SpO2:%d%% DEMO" : "SpO2: %d %%", spo2Final);
      snprintf(f1, sizeof(f1), "BPM:%d G:%s", bpmFinal, gluFinal);
      break;
  }
  filaLcd(0, f0);
  if (estado == CARGANDO) dibujarOnda();
  else filaLcd(1, f1);
}

// Linea de metricas para el sistema (1 por segundo).
static void lineaMetricas(float bpmOut, float spo2Out) {
  uint8_t og = origenGlucosa();
  out.print(F("BPM:"));
  out.print(bpmOut, 2);
  out.print(F(",SpO2:"));
  out.print(spo2Out, 2);
  out.print(F(",GluExp_mgdl:"));
  if (og == 0) out.print(valorGlucosaDemo(), 1);
  else if (og == 1) out.print(glucose, 1);
  else out.print(F("NA"));
  out.print(F(",Origen:"));
  if (og == 0) out.print(F("DEMO"));
  else if (og == 1) out.print(F("EXPERIMENTAL"));
  else out.print(F("SIN_CALIBRAR"));
  out.print(F(",IndiceOptico:"));
  if (indiceVigente()) out.print(lastX, 5); else out.print(F("NA"));
  out.print(F(",SenalValida:"));
  out.print(indiceVigente() ? 1 : 0);
  out.print(F(",Dedo:"));
  out.print(dedo ? 1 : 0);
  // Mientras se muestra un resultado en pantalla, la linea repite EXACTAMENTE esos valores congelados (10 s).
  // ResGlu:NA cuando la pantalla muestra «--».
  if (estado == RESULTADO) {
    out.print(F(",Resultado:"));
    out.print(resultadoId);
    out.print(F(",ResBPM:"));
    out.print(bpmFinal);
    out.print(F(",ResSpO2:"));
    out.print(spo2Final);
    out.print(F(",ResGlu:"));
    if (gluFinal[0] == '-') out.print(F("NA")); else out.print(gluFinal);
  }
  out.print(F(",Muestras:"));
  out.println(muestrasSeg);
}

// Linea reducida para el Serial Plotter (PLOT,ON): solo los valores vigentes, con nombre. Sin dato no se emite el campo.
static void lineaPlotter(float bpmOut, float spo2Out) {
  uint8_t og = origenGlucosa();
  bool hayLpm = bpmOut > 0;
  bool haySpo2 = spo2Out > 0;
  bool hayGlu = (og != 2);
  if (!hayLpm && !haySpo2 && !hayGlu) return;
  bool primero = true;
  if (hayLpm) {
    out.print(F("LPM:"));
    out.print((int)(bpmOut + 0.5f));
    primero = false;
  }
  if (haySpo2) {
    if (!primero) out.print(',');
    out.print(F("SpO2:"));
    out.print((int)(spo2Out + 0.5f));
    primero = false;
  }
  if (hayGlu) {
    if (!primero) out.print(',');
    out.print(F("Glucosa:"));
    if (og == 0) out.print((int)(valorGlucosaDemo() + 0.5f));
    else out.print((int)(glucose + 0.5f));
  }
  out.println();
}

// --- Programa ----------------------------------------------------------------------------------------------
static uint32_t ultimoMuestreo = 0;
static uint32_t ultimaLcd = 0;
static uint32_t ultimaMetrica = 0;

void setup() {
  Serial.begin(115200);
  miBluetooth.begin(9600);
  Wire.begin();
  Wire.setClock(100000UL);

  lcd.init();
  lcd.backlight();
  cargarBarras();
  lcd.setCursor(0, 0);
  lcd.print(F("GlucoLume"));

  if (!sensorIniciar()) {
    lcd.setCursor(0, 1);
    lcd.print(F("MAX30102 NO"));
    Serial.println(F("ERROR: MAX30102 no detectado en 0x57 (revisar cables)"));
    while (1);
  }
  loadCalibration();
  loadIdentity();
  configurarNombreBluetooth();
  lcd.clear();
  cambiarEstado(ESPERA, millis());
  say(F("GlucoLume v1.4 listo (sin firma). Glucosa EXPERIMENTAL: calibrar con CAL,<mg/dL>."));
  sendIdentity();
  ultimoMuestreo = millis();
  ultimaMetrica = millis();
}

void loop() {
  uint32_t ahora = millis();

  // 1. Muestreo cada 10 ms: leer las muestras pendientes del FIFO
  if (ahora - ultimoMuestreo >= SAMPLE_MS) {
    ultimoMuestreo = ahora;
    uint8_t n = fifoDisponibles();
    for (uint8_t i = 0; i < n; i++) {
      uint16_t ir, red;
      if (leerMuestra(ir, red)) procesarMuestra(ir, red);
    }
  }

  // 2. Estado de pantalla
  float bpmOut, spo2Out;
  valoresActuales(bpmOut, spo2Out);
  actualizarEstado(ahora, bpmOut, spo2Out);

  // 3. Linea de metricas e identificacion
  if (ahora - ultimaMetrica >= METRICAS_CADA_MS) {
    ultimaMetrica = ahora;
    if (modoPlotter) lineaPlotter(bpmOut, spo2Out);
    else lineaMetricas(bpmOut, spo2Out);
    muestrasSeg = 0;
  }
  if (!modoPlotter && ahora - tsLastId >= ID_PERIOD_MS) sendIdentity();

  // 4. LCD cada 250 ms
  if (ahora - ultimaLcd >= LCD_CADA_MS) {
    ultimaLcd = ahora;
    empujarOnda();
    mostrarLcd();
  }

  // 5. Puente serie: comandos desde Bluetooth y USB.
  //    Lo que llega por USB que no es comando se reenvia al HC-06 (para configurarlo con AT).
  while (miBluetooth.available() > 0) {
    char c = miBluetooth.read();
    Serial.write(c);
    feedCommandByte(c, btBuf, btLen, CMD_MAX_BT);
  }
  while (Serial.available() > 0) {
    char c = Serial.read();
    feedCommandByte(c, pcBuf, pcLen, CMD_MAX_USB);
    miBluetooth.write(c);
  }
}
