// Test setup: minimal jsdom + canvas shim for running test modules under Node.
import { JSDOM } from 'jsdom';
import { createCanvas } from '@napi-rs/canvas';

const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  pretendToBeVisual: true,
  url: 'http://localhost/',
});

global.window = dom.window;
global.document = dom.window.document;
Object.defineProperty(global, 'navigator', {
  value: dom.window.navigator,
  configurable: true,
});
global.localStorage = dom.window.localStorage;
global.requestAnimationFrame =
  dom.window.requestAnimationFrame.bind(dom.window);
global.HTMLElement = dom.window.HTMLElement;
global.HTMLCanvasElement = dom.window.HTMLCanvasElement;

// jsdom has no 2D canvas: back it with @napi-rs/canvas so renderers work.
dom.window.HTMLCanvasElement.prototype.getContext = function getContext() {
  if (!this.__ctx) {
    const w = Math.max(this.width || 0, 320);
    const h = Math.max(this.height || 0, 240);
    this.__ctx = createCanvas(w, h).getContext('2d');
  }
  return this.__ctx;
};
