#include <Wire.h>

void setup() {
  delay(1000);
  Wire.begin();
  Serial.begin(9600);
  while (!Serial) { ; }
  Serial.println("Hardware I2C Scanner");
}

void loop() {
  int n = 0;
  Serial.println("Scanning...");
  for (byte a = 1; a < 127; a++) {
    Wire.beginTransmission(a);
    byte e = Wire.endTransmission();
    if (e == 0) {
      Serial.print("  FOUND 0x");
      if (a < 16) Serial.print("0");
      Serial.println(a, HEX);
      n++;
    }
  }
  if (n == 0) Serial.println("  none found");
  else { Serial.print("  total: "); Serial.println(n); }
  Serial.println("----");
  delay(3000);
}
