const ort = require("onnxruntime-web");
const sharp = require("sharp");
ort.env.wasm.numThreads = 1;
let session;
async function classify(bytes) {
  // Community Forensics ViT-S/16 v13: 440 short edge, center crop 384 and CLIP normalization.
  session ??= ort.InferenceSession.create("model/proof.onnx");
  const model = await session;
  const side = 384,
    area = side * side;
  const pixels = await sharp(bytes, { limitInputPixels: 16000000 })
    .rotate()
    .resize(440, 440, { fit: "cover", kernel: "cubic" })
    .extract({ left: 28, top: 28, width: side, height: side })
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer();
  const data = new Float32Array(area * 3);
  const mean = [0.48145466, 0.4578275, 0.40821073],
    sd = [0.26862954, 0.26130258, 0.27577711];
  for (let i = 0; i < area; i++)
    for (let j = 0; j < 3; j++)
      data[j * area + i] = (pixels[i * 3 + j] / 255 - mean[j]) / sd[j];
  const result = await model.run({
    [model.inputNames[0]]: new ort.Tensor("float32", data, [1, 3, side, side]),
  });
  const synthetic = 1 / (1 + Math.exp(-result[model.outputNames[0]].data[0]));
  if (!Number.isFinite(synthetic)) throw Error("Invalid output");
  return {
    ai_authenticity_label:
      synthetic <= 0.35 ? "REAL" : synthetic >= 0.65 ? "FAKE" : "SUSPICIOUS",
    ai_authenticity_score: Math.max(synthetic, 1 - synthetic),
    ai_model_used: "Community Forensics ViT-S/16 v13",
  };
}
module.exports = classify;
