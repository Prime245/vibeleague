# Local image model

The unmodified weights in proof.onnx are commfor384_web_v13_fp32.onnx from [angelhd25/ull-ai-image-detector](https://huggingface.co/angelhd25/ull-ai-image-detector). The accompanying MIT license is in LICENSE.txt. The model is a fine-tuned Community Forensics ViT-Small/16. The original SHA-256 is 6ca91ded511f0cfbf3ded2a7b76e37f62273c42cb42c303b1faf4933c53beeef.

The server converts uploads to JPEG, removes metadata, and processes them in a Node worker via ONNX Runtime Web's WASM backend. Input is RGB, short edge 440, center crop 384, CLIP normalization. A sigmoid maps the output logit to a synthetic-image score. A score at least 0.65 displays FAKE, at most 0.35 displays REAL, and intermediate values display SUSPICIOUS. The UI shows the larger class score. It is an estimate, not proof of fraud or a calibrated probability. Image editing, compression and synthetic images outside the training distribution can produce mistakes. It cannot verify who took a photo, ownership, location, or workout completion. Text-only logs go to manual review. A model timeout also falls back to manual review.

No image leaves the local server for classification. Generated demo images are illustrative and seeded entries are marked as demo samples. Test inference by uploading a new photo. Organizer acceptance is independent of model prediction.
