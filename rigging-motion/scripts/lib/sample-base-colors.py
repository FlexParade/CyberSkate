#!/usr/bin/env python3
# Optional texture sampling for segmentation. Does not modify the source GLB.
import io, json, struct, sys
import numpy as np
from PIL import Image

data = sys.stdin.buffer.read()
n = struct.unpack_from("<I", data, 0)[0]
meta = json.loads(data[4:4+n])
offset = 4 + n
out = []
for group in meta:
    size = group["imageBytes"]
    image_data = data[offset:offset+size]
    offset += size
    uv_count = group["vertices"]
    uv = np.frombuffer(data, dtype="<f4", count=uv_count*2, offset=offset).reshape(-1, 2)
    offset += uv_count*8
    tex = np.asarray(Image.open(io.BytesIO(image_data)).convert("RGB"))
    uv = np.nan_to_num(uv) % 1.0
    x = np.minimum((uv[:, 0] * tex.shape[1]).astype(int), tex.shape[1]-1)
    y = np.minimum((uv[:, 1] * tex.shape[0]).astype(int), tex.shape[0]-1)
    out.append(tex[y, x].tobytes())
sys.stdout.buffer.write(b"".join(out))
