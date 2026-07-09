import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import "./ImageTracerPage.css";

const SAMPLE_STEP = 1;
const EDGE_THRESHOLD = 24;
const SHADOW_THRESHOLD = 168;
const PALETTE_SIZE = 18;

type DetailLevel = "standard" | "high" | "ultra";

type ColorMode =
  | "ink"
  | "source"
  | "tinted"
  | "palette"
  | "layered"
  | "watercolor";

type RgbColor = {
  red: number;
  green: number;
  blue: number;
};

type TracePoint = {
  kind: "edge" | "shade";
  x: number;
  y: number;
  strength: number;
  angle: number;
  color: RgbColor;
  paletteColor: RgbColor;
};

const colorModeLabels: Record<ColorMode, string> = {
  ink: "Black ink",
  layered: "Layered",
  palette: "Palette",
  source: "Source color",
  tinted: "Tinted ink",
  watercolor: "Watercolor",
};

const detailPresets: Record<
  DetailLevel,
  { label: string; processingSize: number }
> = {
  high: { label: "High 1080px", processingSize: 1080 },
  standard: { label: "Standard 720px", processingSize: 720 },
  ultra: { label: "Ultra 1440px", processingSize: 1440 },
};

function ImageTracerPage() {
  const [imageUrl, setImageUrl] = useState("");
  const [fileName, setFileName] = useState("");
  const [tracePoints, setTracePoints] = useState<TracePoint[]>([]);
  const [colorMode, setColorMode] = useState<ColorMode>("layered");
  const [detailLevel, setDetailLevel] = useState<DetailLevel>("high");
  const [status, setStatus] = useState("Upload an image to trace it.");
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const traceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const processingSize = detailPresets[detailLevel].processingSize;

  const traceCount = useMemo(
    () => tracePoints.length.toLocaleString(),
    [tracePoints],
  );

  useEffect(() => {
    return () => {
      if (imageUrl) {
        URL.revokeObjectURL(imageUrl);
      }
    };
  }, [imageUrl]);

  useEffect(() => {
    if (!imageUrl) {
      clearCanvas(previewCanvasRef.current);
      clearCanvas(traceCanvasRef.current);
      return;
    }

    const image = new Image();
    image.onload = () => {
      const previewCanvas = previewCanvasRef.current;
      if (!previewCanvas) return;

      const previewContext = previewCanvas.getContext("2d");
      if (!previewContext) return;

      const fit = getImageFit(image, processingSize);
      clearCanvas(previewCanvas);
      previewContext.imageSmoothingEnabled = true;
      previewContext.imageSmoothingQuality = "high";
      previewContext.drawImage(image, fit.x, fit.y, fit.width, fit.height);

      const points = extractTracePoints(previewContext, processingSize);
      setTracePoints(points);
      setStatus(
        points.length
          ? `Drawing ${points.length.toLocaleString()} marks at ${processingSize}px detail.`
          : "No clear outline found. Try a sharper or higher contrast image.",
      );
    };
    image.src = imageUrl;
  }, [imageUrl, processingSize]);

  useEffect(() => {
    const canvas = traceCanvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    clearCanvas(canvas);

    if (!tracePoints.length) return;

    let frameId = 0;
    let cursor = 0;
    const pointsPerFrame = Math.max(900, Math.ceil(tracePoints.length / 90));

    context.lineCap = "round";
    context.lineJoin = "round";

    const draw = () => {
      const limit = Math.min(cursor + pointsPerFrame, tracePoints.length);

      for (let i = cursor; i < limit; i += 1) {
        drawTraceMark(context, tracePoints[i], colorMode);
      }

      cursor = limit;

      if (cursor < tracePoints.length) {
        frameId = window.requestAnimationFrame(draw);
      } else {
        context.globalAlpha = 1;
        setStatus(`Trace complete in ${colorModeLabels[colorMode]} mode.`);
      }
    };

    frameId = window.requestAnimationFrame(draw);

    return () => window.cancelAnimationFrame(frameId);
  }, [tracePoints, colorMode]);

  function handleUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setStatus("Please choose an image file.");
      return;
    }

    if (imageUrl) {
      URL.revokeObjectURL(imageUrl);
    }

    setTracePoints([]);
    setFileName(file.name);
    setStatus("Reading image...");
    setImageUrl(URL.createObjectURL(file));
  }

  function handleColorModeChange(event: ChangeEvent<HTMLSelectElement>) {
    setColorMode(event.target.value as ColorMode);
  }

  function handleDetailLevelChange(event: ChangeEvent<HTMLSelectElement>) {
    setTracePoints([]);
    setDetailLevel(event.target.value as DetailLevel);

    if (imageUrl) {
      setStatus("Reprocessing image at higher detail...");
    }
  }

  return (
    <main className="app-shell">
      <section className="tool-panel">
        <div className="topbar">
          <div>
            <h1>Image Tracer</h1>
            <p>{status}</p>
          </div>
          <div className="actions">
            <label className="mode-control">
              <span>Detail</span>
              <select onChange={handleDetailLevelChange} value={detailLevel}>
                {Object.entries(detailPresets).map(([value, preset]) => (
                  <option key={value} value={value}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="mode-control">
              <span>Color mode</span>
              <select onChange={handleColorModeChange} value={colorMode}>
                {Object.entries(colorModeLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="upload-button">
              Upload image
              <input accept="image/*" onChange={handleUpload} type="file" />
            </label>
          </div>
        </div>

        <div className="workspace">
          <div className="pane">
            <div className="pane-header">
              <span>Source</span>
              <small>{fileName || "No image selected"}</small>
            </div>
            <canvas
              aria-label="Uploaded image preview"
              className="drawing-canvas"
              height={processingSize}
              ref={previewCanvasRef}
              width={processingSize}
            />
          </div>

          <div className="pane">
            <div className="pane-header">
              <span>Trace</span>
              <small>{tracePoints.length ? `${traceCount} marks` : "Waiting"}</small>
            </div>
            <canvas
              aria-label="Traced drawing result"
              className="drawing-canvas trace-canvas"
              height={processingSize}
              ref={traceCanvasRef}
              width={processingSize}
            />
          </div>
        </div>
      </section>
    </main>
  );
}

function clearCanvas(canvas: HTMLCanvasElement | null) {
  const context = canvas?.getContext("2d");
  if (!canvas || !context) return;

  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.globalAlpha = 1;
}

function getImageFit(image: HTMLImageElement, processingSize: number) {
  const scale = Math.min(processingSize / image.width, processingSize / image.height);
  const width = image.width * scale;
  const height = image.height * scale;

  return {
    height,
    width,
    x: (processingSize - width) / 2,
    y: (processingSize - height) / 2,
  };
}

function extractTracePoints(
  context: CanvasRenderingContext2D,
  processingSize: number,
) {
  const { data, width, height } = context.getImageData(
    0,
    0,
    processingSize,
    processingSize,
  );
  const points: TracePoint[] = [];
  const brightness = buildBrightnessMap(data, width, height);
  const palette = buildDominantPalette(data, width, height);

  for (let y = SAMPLE_STEP; y < height - SAMPLE_STEP; y += SAMPLE_STEP) {
    for (let x = SAMPLE_STEP; x < width - SAMPLE_STEP; x += SAMPLE_STEP) {
      const topLeft = getMappedBrightness(brightness, width, x - 1, y - 1);
      const top = getMappedBrightness(brightness, width, x, y - 1);
      const topRight = getMappedBrightness(brightness, width, x + 1, y - 1);
      const left = getMappedBrightness(brightness, width, x - 1, y);
      const right = getMappedBrightness(brightness, width, x + 1, y);
      const bottomLeft = getMappedBrightness(brightness, width, x - 1, y + 1);
      const bottom = getMappedBrightness(brightness, width, x, y + 1);
      const bottomRight = getMappedBrightness(brightness, width, x + 1, y + 1);
      const center = getMappedBrightness(brightness, width, x, y);

      const horizontal =
        topRight + right * 2 + bottomRight - (topLeft + left * 2 + bottomLeft);
      const vertical =
        bottomLeft + bottom * 2 + bottomRight - (topLeft + top * 2 + topRight);
      const strength = Math.hypot(horizontal, vertical);

      if (strength > EDGE_THRESHOLD) {
        const color = getAverageColor(data, width, height, x, y, 1);

        points.push({
          angle: Math.atan2(vertical, horizontal) + Math.PI / 2,
          color,
          kind: "edge",
          paletteColor: findNearestColor(color, palette),
          strength,
          x,
          y,
        });
      } else if (center < SHADOW_THRESHOLD && (x + y) % 5 === 0) {
        const color = getAverageColor(data, width, height, x, y, 2);

        points.push({
          angle: Math.PI / 4,
          color,
          kind: "shade",
          paletteColor: findNearestColor(color, palette),
          strength: SHADOW_THRESHOLD - center,
          x,
          y,
        });
      }
    }
  }

  return points.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "edge" ? -1 : 1;
    return a.y - b.y || a.x - b.x;
  });
}

function buildBrightnessMap(
  data: Uint8ClampedArray,
  width: number,
  height: number,
) {
  const brightness = new Float32Array(width * height);

  for (let index = 0; index < brightness.length; index += 1) {
    const dataIndex = index * 4;
    brightness[index] =
      data[dataIndex] * 0.299 +
      data[dataIndex + 1] * 0.587 +
      data[dataIndex + 2] * 0.114;
  }

  return brightness;
}

function getMappedBrightness(
  brightness: Float32Array,
  width: number,
  x: number,
  y: number,
) {
  return brightness[y * width + x];
}

function buildDominantPalette(
  data: Uint8ClampedArray,
  width: number,
  height: number,
) {
  const buckets = new Map<
    string,
    { color: RgbColor; count: number; saturation: number }
  >();

  for (let y = 0; y < height; y += 6) {
    for (let x = 0; x < width; x += 6) {
      const index = (y * width + x) * 4;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const alpha = data[index + 3];

      if (alpha < 24 || red + green + blue > 735) continue;

      const key = `${red >> 4}-${green >> 4}-${blue >> 4}`;
      const saturation = getSaturation({ red, green, blue });
      const bucket = buckets.get(key);

      if (bucket) {
        bucket.color.red += red;
        bucket.color.green += green;
        bucket.color.blue += blue;
        bucket.count += 1;
        bucket.saturation += saturation;
      } else {
        buckets.set(key, {
          color: { blue, green, red },
          count: 1,
          saturation,
        });
      }
    }
  }

  const palette = [...buckets.values()]
    .map((bucket) => ({
      color: {
        blue: Math.round(bucket.color.blue / bucket.count),
        green: Math.round(bucket.color.green / bucket.count),
        red: Math.round(bucket.color.red / bucket.count),
      },
      score: bucket.count * (1 + bucket.saturation / bucket.count),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, PALETTE_SIZE)
    .map((entry) => entry.color);

  return palette.length ? palette : [{ blue: 21, green: 21, red: 21 }];
}

function getAverageColor(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  radius: number,
) {
  let red = 0;
  let green = 0;
  let blue = 0;
  let count = 0;

  for (let sampleY = y - radius; sampleY <= y + radius; sampleY += 1) {
    if (sampleY < 0 || sampleY >= height) continue;

    for (let sampleX = x - radius; sampleX <= x + radius; sampleX += 1) {
      if (sampleX < 0 || sampleX >= width) continue;

      const index = (sampleY * width + sampleX) * 4;
      red += data[index];
      green += data[index + 1];
      blue += data[index + 2];
      count += 1;
    }
  }

  return {
    blue: Math.round(blue / count),
    green: Math.round(green / count),
    red: Math.round(red / count),
  };
}

function findNearestColor(color: RgbColor, palette: RgbColor[]) {
  let nearest = palette[0];
  let nearestDistance = Number.POSITIVE_INFINITY;

  for (const paletteColor of palette) {
    const distance =
      (color.red - paletteColor.red) ** 2 +
      (color.green - paletteColor.green) ** 2 +
      (color.blue - paletteColor.blue) ** 2;

    if (distance < nearestDistance) {
      nearest = paletteColor;
      nearestDistance = distance;
    }
  }

  return nearest;
}

function getSaturation(color: RgbColor) {
  const max = Math.max(color.red, color.green, color.blue);
  const min = Math.min(color.red, color.green, color.blue);

  return max === 0 ? 0 : (max - min) / max;
}

function drawTraceMark(
  context: CanvasRenderingContext2D,
  point: TracePoint,
  colorMode: ColorMode,
) {
  const isEdge = point.kind === "edge";
  const isWatercolor = colorMode === "watercolor";
  const length = isEdge
    ? Math.max(1.5, Math.min(4.8, point.strength / 82))
    : Math.max(1.2, Math.min(isWatercolor ? 5.6 : 3.8, point.strength / 38));
  const halfLength = length / 2;
  const xOffset = Math.cos(point.angle) * halfLength;
  const yOffset = Math.sin(point.angle) * halfLength;

  context.strokeStyle = getStrokeColor(point, colorMode);
  context.lineWidth = getLineWidth(point, colorMode);
  context.globalAlpha = getAlpha(point, colorMode);

  context.beginPath();
  context.moveTo(point.x - xOffset, point.y - yOffset);
  context.lineTo(point.x + xOffset, point.y + yOffset);
  context.stroke();
}

function getStrokeColor(point: TracePoint, colorMode: ColorMode) {
  const ink = { blue: 21, green: 21, red: 21 };

  if (colorMode === "ink") return rgbToCss(ink);
  if (colorMode === "source") return rgbToCss(point.color);
  if (colorMode === "palette") return rgbToCss(point.paletteColor);
  if (colorMode === "watercolor") return rgbToCss(point.color);
  if (colorMode === "layered") {
    return point.kind === "edge" ? rgbToCss(ink) : rgbToCss(point.color);
  }

  return rgbToCss(mixColor(ink, point.color, point.kind === "edge" ? 0.3 : 0.55));
}

function getLineWidth(point: TracePoint, colorMode: ColorMode) {
  if (colorMode === "watercolor") {
    return point.kind === "edge"
      ? Math.max(0.55, Math.min(1.25, point.strength / 185))
      : 1.25;
  }

  return point.kind === "edge"
    ? Math.max(0.48, Math.min(1.2, point.strength / 185))
    : 0.55;
}

function getAlpha(point: TracePoint, colorMode: ColorMode) {
  if (colorMode === "watercolor") {
    return point.kind === "edge"
      ? Math.max(0.16, Math.min(0.36, point.strength / 520))
      : Math.max(0.08, Math.min(0.24, point.strength / 190));
  }

  if (colorMode === "source" || colorMode === "palette") {
    return point.kind === "edge"
      ? Math.max(0.34, Math.min(0.82, point.strength / 310))
      : Math.max(0.16, Math.min(0.42, point.strength / 150));
  }

  return point.kind === "edge"
    ? Math.max(0.26, Math.min(0.78, point.strength / 320))
    : Math.max(0.12, Math.min(0.34, point.strength / 160));
}

function mixColor(base: RgbColor, tint: RgbColor, amount: number) {
  return {
    blue: Math.round(base.blue * (1 - amount) + tint.blue * amount),
    green: Math.round(base.green * (1 - amount) + tint.green * amount),
    red: Math.round(base.red * (1 - amount) + tint.red * amount),
  };
}

function rgbToCss(color: RgbColor) {
  return `rgb(${color.red} ${color.green} ${color.blue})`;
}

export default ImageTracerPage;
