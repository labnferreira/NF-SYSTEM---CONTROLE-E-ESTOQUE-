import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, vi } from 'vitest';

class FakeDOMMatrix {
  a = 1;
  b = 0;
  c = 0;
  d = 1;
  e = 0;
  f = 0;

  multiplySelf() {
    return this;
  }

  preMultiplySelf() {
    return this;
  }

  translateSelf() {
    return this;
  }

  scaleSelf() {
    return this;
  }

  rotateSelf() {
    return this;
  }

  invertSelf() {
    return this;
  }

  clone() {
    return new FakeDOMMatrix();
  }
}

class FakePath2D {
  addPath() {}
}

class FakeImageData {
  data: Uint8ClampedArray;
  width: number;
  height: number;

  constructor(width = 0, height = 0) {
    this.width = width;
    this.height = height;
    this.data = new Uint8ClampedArray(width * height * 4);
  }
}

if (!('DOMMatrix' in globalThis)) {
  vi.stubGlobal('DOMMatrix', FakeDOMMatrix as unknown as typeof DOMMatrix);
}

if (!('Path2D' in globalThis)) {
  vi.stubGlobal('Path2D', FakePath2D as unknown as typeof Path2D);
}

if (!('ImageData' in globalThis)) {
  vi.stubGlobal('ImageData', FakeImageData as unknown as typeof ImageData);
}

vi.mock('tesseract.js', () => ({
  default: {
    recognize: vi.fn().mockResolvedValue({ data: { text: '' } }),
  },
}));

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.sessionStorage.clear();
  document.body.innerHTML = '';
});
