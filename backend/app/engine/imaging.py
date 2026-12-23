"""Image I/O, localization geometry and XAI layer rendering (no TensorFlow)."""

from __future__ import annotations

import io
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageOps


def load_rgb(data: bytes) -> np.ndarray:
    """Decode uploaded bytes to an RGB uint8 array (EXIF orientation applied)."""
    with Image.open(io.BytesIO(data)) as img:
        img = ImageOps.exif_transpose(img)
        return np.asarray(img.convert("RGB"), dtype=np.uint8).copy()


def limit_size(rgb: np.ndarray, max_side: int) -> np.ndarray:
    h, w = rgb.shape[:2]
    scale = max_side / max(h, w)
    if scale >= 1:
        return rgb
    return cv2.resize(rgb, (round(w * scale), round(h * scale)), interpolation=cv2.INTER_AREA)


def upsample(grid: np.ndarray, width: int, height: int) -> np.ndarray:
    """Upsample a coarse (7x7) map with the notebook's cubic interpolation."""
    return cv2.resize(grid.astype(np.float32), (width, height), interpolation=cv2.INTER_CUBIC)


def regions_from_mask(mask: np.ndarray, min_area: float) -> list[dict]:
    """Bounding boxes of mask components, in pixels and normalized [0, 1]."""
    h, w = mask.shape[:2]
    contours, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    regions = []
    for contour in contours:
        area = float(cv2.contourArea(contour))
        if area < min_area:
            continue
        x, y, bw, bh = cv2.boundingRect(contour)
        regions.append({
            "x": int(x), "y": int(y), "width": int(bw), "height": int(bh), "area": area,
            "nx": x / w, "ny": y / h, "nw": bw / w, "nh": bh / h,
        })
    regions.sort(key=lambda r: r["area"], reverse=True)
    return regions


def clean_mask(mask: np.ndarray, kernel_size: int = 5) -> np.ndarray:
    """Morphological open + close (notebook STEP 93B)."""
    kernel = np.ones((kernel_size, kernel_size), np.uint8)
    out = cv2.morphologyEx(mask.astype(np.uint8), cv2.MORPH_OPEN, kernel)
    return cv2.morphologyEx(out, cv2.MORPH_CLOSE, kernel)


def heat_layer(heat01: np.ndarray) -> np.ndarray:
    """RGBA heat layer: perceptually uniform colormap, alpha follows intensity.

    Rendered as a separate transparent layer so the UI controls opacity.
    """
    heat = np.clip(heat01, 0.0, 1.0)
    colored = cv2.applyColorMap(np.uint8(255 * heat), cv2.COLORMAP_INFERNO)
    colored = cv2.cvtColor(colored, cv2.COLOR_BGR2RGB)
    alpha = np.uint8(np.clip(heat * 1.15, 0, 1) * 235)
    return np.dstack([colored, alpha])


def mask_layer(mask: np.ndarray, rgb=(208, 59, 59)) -> np.ndarray:
    """RGBA mask layer: tinted fill plus a solid outline."""
    m = mask.astype(np.uint8)
    h, w = m.shape
    layer = np.zeros((h, w, 4), np.uint8)
    layer[m > 0] = (*rgb, 95)
    contours, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    thickness = max(2, round(max(h, w) / 300))
    cv2.drawContours(layer, contours, -1, (*rgb, 255), thickness)
    return layer


def save_png(path: Path, arr: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    mode = "RGBA" if arr.ndim == 3 and arr.shape[2] == 4 else "RGB"
    Image.fromarray(arr, mode).save(path, optimize=True)


def save_jpeg(path: Path, rgb: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(rgb, "RGB").save(path, quality=90)
