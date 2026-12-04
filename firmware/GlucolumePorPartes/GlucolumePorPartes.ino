// GLUCOLUME - lo justo: MAX30102 + LCD + Bluetooth HC-06
// Salida cada 1 s (USB y Bluetooth): BPM:72.0,SpO2:98.0,Glu:95
// Glu es DEMO (formula), no una medicion real.

// ---------- 1. BIBLIOTECAS ----------
#include <Wire.h>
#include <SoftwareSerial.h>
#include <LiquidCrystal_I2C.h>

// ---------- 2. VARIABLES ----------
LiquidCrystal_I2C lcd(0x27, 16, 2);
SoftwareSerial bt(10, 11);                 // RX, TX (HC-06)

#define MAX30102_ADDR 0x57
#define REG_FIFO_WR   0x04
#define REG_FIFO_OVF  0x05
#define REG_FIFO_RD   0x06
#define REG_FIFO_DATA 0x07
#define REG_FIFO_CONF 0x08
#define REG_MODE      0x09
#define REG_SPO2_CONF 0x0A
#define REG_LED_ROJO  0x0C
#define REG_LED_IR    0x0D
#define REG_PART_ID   0xFF

const long     UMBRAL_DEDO = 10000;        // IR 16 bits: sin dedo ~2700, con dedo ~29000
const float    DC_ALPHA    = 0.03f;
const float    ENV_DECAY   = 0.99f;
const float    MIN_AMP     = 40.0f;
const uint32_t REFRACT     = 30;           // 300 ms (muestras de 10 ms)
const uint32_t MAX_INT     = 150;          // 1,5 s
const uint32_t VIGENCIA_MS = 3000;         // 3 s (tiempo real) sin latido = no vigente

bool     dedo = false;
uint32_t muestra = 0;                      // 1 muestra = 10 ms
float    dcIr = 0, dcRed = 0, smIr = 0, smRed = 0, acIr = 0, envIr = 0;
float    minIr, maxIr, minRed, maxRed;
bool     armado = false;
uint32_t ultimoLatido = 0;                 // en muestras (periodo refractario)
uint32_t ultimoLatidoMs = 0;               // en milisegundos (vigencia de los datos)

uint16_t intervalos[4];
uint8_t  nInt = 0, iInt = 0;
float    spo2Hist[4];
uint8_t  nSpo2 = 0, iSpo2 = 0;
float    bpm = 0, spo2 = 0, glu = 0;

// ---------- 3. INICIO ----------
void setup() {
  Serial.begin(9600);
  bt.begin(9600);
  Wire.begin();
  Wire.setClock(100000UL);

  lcd.init();
  lcd.backlight();
  escribirFila(0, "Glucolume");
  escribirFila(1, "Iniciando...");

  if (!sensorIniciar()) {
    escribirFila(0, "MAX30102 NO");
    escribirFila(1, "Revise cables");
    while (true);
  }
}

// ---------- 4. INICIO DE BUCLE ----------
void loop() {
  leerSensor();
  mostrarLcd();
  enviarSalida();
}

// ---------- 5. COLOCAR EL DEDO (pantalla) ----------
void mostrarLcd() {
  static uint32_t tUltimo = 0;
  if (millis() - tUltimo < 500) return;
  tUltimo = millis();

  if (!dedo) {
    escribirFila(0, "Glucolume");
    escribirFila(1, "Coloque el dedo");
    return;
  }
  char f0[17], f1[17];
  if (valoresVigentes()) {
    snprintf(f0, sizeof(f0), "BPM:%d SpO2:%d%%", (int)(bpm + 0.5f), (int)(spo2 + 0.5f));
    snprintf(f1, sizeof(f1), "Glu:%d DEMO", (int)(glu + 0.5f));
  } else {
    strcpy(f0, "Midiendo...");
    strcpy(f1, "Quedese quieto");
  }
  escribirFila(0, f0);
  escribirFila(1, f1);
}

// ---------- 6. MEDIR ----------
void leerSensor() {
  static uint32_t tUltimo = 0;
  if (millis() - tUltimo < 10) return;
  tUltimo = millis();

  uint8_t n = fifoDisponibles();
  for (uint8_t i = 0; i < n; i++) {
    uint16_t red, ir;
    if (leerMuestra(red, ir)) procesarMuestra(red, ir);
  }
}

void procesarMuestra(uint16_t red, uint16_t ir) {
  muestra++;
  float fIr = ir, fRed = red;

  dedo = (ir >= UMBRAL_DEDO);
  if (!dedo) {
    reiniciarMedicion();
    return;
  }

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

  if (acIr > envIr) envIr = acIr;
  else envIr *= ENV_DECAY;

  if (smIr  > maxIr)  maxIr  = smIr;
  if (smIr  < minIr)  minIr  = smIr;
  if (smRed > maxRed) maxRed = smRed;
  if (smRed < minRed) minRed = smRed;

  // Latido: la onda baja cerca de cero (se arma) y luego sube fuerte (cuenta)
  if (envIr > MIN_AMP) {
    if (acIr < 0.2f * envIr) {
      armado = true;
    } else if (armado && acIr > 0.5f * envIr) {
      armado = false;
      if (ultimoLatido == 0 || muestra - ultimoLatido >= REFRACT) registrarLatido();
    }
  }
}

void registrarLatido() {
  if (ultimoLatido != 0) {
    uint32_t dt = muestra - ultimoLatido;
    if (dt >= REFRACT && dt <= MAX_INT) {
      intervalos[iInt] = (uint16_t)dt;
      iInt = (iInt + 1) & 3;
      if (nInt < 4) nInt++;
      uint32_t suma = 0;
      for (uint8_t i = 0; i < nInt; i++) suma += intervalos[i];
      bpm = 6000.0f * nInt / (float)suma;
      calcularSpo2();
      glu = glucosaDemo();
      ultimoLatidoMs = millis();
    }
  }
  ultimoLatido = muestra;
  minIr = maxIr = smIr;
  minRed = maxRed = smRed;
}

// SpO2 por relacion de absorbancias rojo / infrarrojo (no calibrada), promedio de 4
void calcularSpo2() {
  float dAr, dAi;
  if (!absorbancia(dcRed, maxRed - minRed, dAr)) return;
  if (!absorbancia(dcIr,  maxIr - minIr,   dAi)) return;

  float R = dAr / dAi;
  if (R < 0.2f || R > 3.0f) return;

  spo2Hist[iSpo2] = constrain(110.0f - 25.0f * R, 0.0f, 100.0f);
  iSpo2 = (iSpo2 + 1) & 3;
  if (nSpo2 < 4) nSpo2++;

  float suma = 0;
  for (uint8_t i = 0; i < nSpo2; i++) suma += spo2Hist[i];
  spo2 = suma / nSpo2;
}

// Glucosa DEMO: formula generica para probar. NO es una medicion real.
float glucosaDemo() {
  float g = 90.0f + 0.5f * (bpm - 70.0f) + 2.0f * (97.0f - spo2);
  return constrain(g, 70.0f, 250.0f);
}

bool absorbancia(float dc, float pp, float &dA) {
  float mitad = pp * 0.5f;
  if (dc <= 0 || mitad <= 0 || mitad >= dc) return false;
  dA = log10((dc + mitad) / (dc - mitad));
  return true;
}

void reiniciarMedicion() {
  dcIr = dcRed = smIr = smRed = acIr = envIr = 0;
  minIr = maxIr = minRed = maxRed = 0;
  armado = false;
  ultimoLatido = 0;
  ultimoLatidoMs = 0;
  nInt = iInt = 0;
  nSpo2 = iSpo2 = 0;
  bpm = spo2 = glu = 0;
}

bool valoresVigentes() {
  // Tiempo real: si el sensor se detiene, los valores caducan y no quedan congelados
  return dedo && nInt > 0 && (millis() - ultimoLatidoMs <= VIGENCIA_MS);
}

// ---------- 7. SALIDA (USB y Bluetooth), una vez por segundo ----------
void enviarSalida() {
  static uint32_t tUltimo = 0;
  if (millis() - tUltimo < 1000) return;
  tUltimo = millis();

  bool ok = valoresVigentes();
  char bpmTxt[8], spo2Txt[8], linea[48];
  dtostrf(ok ? bpm : 0.0f, 0, 1, bpmTxt);
  dtostrf(ok ? spo2 : 0.0f, 0, 1, spo2Txt);
  snprintf(linea, sizeof(linea), "BPM:%s,SpO2:%s,Glu:%d",
           bpmTxt, spo2Txt, ok ? (int)(glu + 0.5f) : 0);
  Serial.println(linea);
  bt.println(linea);
}

// ---------- Sensor (registros) ----------
bool wr8(uint8_t reg, uint8_t val) {
  Wire.beginTransmission(MAX30102_ADDR);
  Wire.write(reg);
  Wire.write(val);
  return Wire.endTransmission() == 0;
}

bool rd8(uint8_t reg, uint8_t &val) {
  Wire.beginTransmission(MAX30102_ADDR);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((uint8_t)MAX30102_ADDR, (uint8_t)1) != 1) return false;
  val = Wire.read();
  return true;
}

bool sensorIniciar() {
  uint8_t id = 0;
  if (!rd8(REG_PART_ID, id) || id != 0x15) return false;
  wr8(REG_MODE, 0x40);
  delay(100);
  wr8(REG_FIFO_CONF, 0x00);
  wr8(REG_SPO2_CONF, 0x27);
  wr8(REG_LED_ROJO, 0x1F);
  wr8(REG_LED_IR, 0x1F);
  wr8(REG_MODE, 0x03);
  wr8(REG_FIFO_WR, 0);
  wr8(REG_FIFO_OVF, 0);
  wr8(REG_FIFO_RD, 0);
  return true;
}

uint8_t ultimoOv = 0;
uint8_t fifoDisponibles() {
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

bool leerMuestra(uint16_t &red16, uint16_t &ir16) {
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
  red16 = (uint16_t)(redRaw >> 2);
  ir16  = (uint16_t)(irRaw >> 2);
  return true;
}

// ---------- LCD ----------
void escribirFila(uint8_t fila, const char* txt) {
  lcd.setCursor(0, fila);
  uint8_t n = 0;
  for (; txt[n] && n < 16; n++) lcd.write(txt[n]);
  for (; n < 16; n++) lcd.write(' ');
}
