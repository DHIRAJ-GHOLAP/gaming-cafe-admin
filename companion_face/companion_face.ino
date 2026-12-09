#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_RESET    -1
#define SCREEN_ADDRESS 0x3C

Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, OLED_RESET);

// Face geometry
const int faceX = 64;
const int faceY = 32;
const int eyeRadius = 10;
const int leftEyeX = 46;
const int rightEyeX = 82;
const int eyeY = 26;
const int mouthY = 46;
const int mouthWidth = 26;

unsigned long lastBlink = 0;
unsigned long blinkInterval = 3000;
bool blinking = false;
unsigned long blinkStart = 0;

void drawFace(bool blink) {
  display.clearDisplay();

  // Face outline (rounded)
  display.drawRoundRect(20, 6, 88, 52, 12, SSD1306_WHITE);

  // Eyes
  if (blink) {
    // closed eyes as lines
    display.drawLine(leftEyeX - eyeRadius, eyeY, leftEyeX + eyeRadius, eyeY, SSD1306_WHITE);
    display.drawLine(rightEyeX - eyeRadius, eyeY, rightEyeX + eyeRadius, eyeY, SSD1306_WHITE);
  } else {
    display.fillCircle(leftEyeX, eyeY, eyeRadius, SSD1306_WHITE);
    display.fillCircle(rightEyeX, eyeY, eyeRadius, SSD1306_WHITE);
    // pupils
    display.fillCircle(leftEyeX + 2, eyeY + 1, 4, SSD1306_BLACK);
    display.fillCircle(rightEyeX + 2, eyeY + 1, 4, SSD1306_BLACK);
    // glint
    display.drawPixel(leftEyeX - 2, eyeY - 3, SSD1306_WHITE);
    display.drawPixel(rightEyeX - 2, eyeY - 3, SSD1306_WHITE);
  }

  // Mouth (smile)
  display.drawCircle(faceX, mouthY - 6, 10, SSD1306_WHITE);
  // clip to show only bottom arc: draw over top half with black
  display.fillRect(faceX - 10, mouthY - 16, 20, 10, SSD1306_BLACK);
  // redraw lower lip line
  display.drawPixel(faceX - 9, mouthY + 2, SSD1306_WHITE);
  display.drawPixel(faceX + 9, mouthY + 2, SSD1306_WHITE);

  // cheeks (small dots)
  display.drawPixel(34, 38, SSD1306_WHITE);
  display.drawPixel(35, 39, SSD1306_WHITE);
  display.drawPixel(93, 38, SSD1306_WHITE);
  display.drawPixel(92, 39, SSD1306_WHITE);

  display.display();
}

void setup() {
  if (!display.begin(SSD1306_SWITCHCAPVCC, SCREEN_ADDRESS)) {
    for (;;); // halt if display not found
  }
  display.clearDisplay();
  display.display();
  randomSeed(analogRead(A0));
  lastBlink = millis();
}

void loop() {
  unsigned long now = millis();

  if (!blinking && (now - lastBlink > blinkInterval)) {
    blinking = true;
    blinkStart = now;
  }

  if (blinking) {
    drawFace(true);
    if (now - blinkStart > 150) {
      blinking = false;
      lastBlink = now;
      blinkInterval = 2000 + random(0, 3000);
    }
  } else {
    drawFace(false);
  }

  delay(40);
}
