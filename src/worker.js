const { parentPort } = require("node:worker_threads");
const classify = require("./model");
let tail = Promise.resolve();
parentPort.on("message", ({ key, bytes }) => {
  tail = tail.then(async () => {
    const result = await classify(Buffer.from(bytes)).catch(() => null);
    parentPort.postMessage({ key, result });
  });
});
