'use strict';

const fs = require('node:fs');
const { parentPort } = require('node:worker_threads');
const { initWasm, Resvg } = require('@resvg/resvg-wasm');

async function start() {
  try {
    const wasmBytes = fs.readFileSync(require.resolve('@resvg/resvg-wasm/index_bg.wasm'));
    await initWasm(wasmBytes);

    parentPort.on('message', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      const { id, svg } = msg;
      let resvg = null;
      let rendered = null;
      try {
        resvg = new Resvg(svg, {
          fitTo: { mode: 'original' },
          font: { fontBuffers: [] },
        });
        rendered = resvg.render();
        const png = rendered.asPng();
        parentPort.postMessage({ type: 'done', id, png });
      } catch {
        parentPort.postMessage({ type: 'fail', id });
      } finally {
        if (rendered) {
          try {
            rendered.free();
          } catch {
            // Bỏ qua lỗi giải phóng
          }
        }
        if (resvg) {
          try {
            resvg.free();
          } catch {
            // Bỏ qua lỗi giải phóng
          }
        }
      }
    });

    parentPort.postMessage({ type: 'ready' });
  } catch {
    parentPort.postMessage({ type: 'init-error' });
  }
}

start();
