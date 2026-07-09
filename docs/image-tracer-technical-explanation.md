# Image Tracer Technical Explanation

This document explains what the current image tracer is doing technically, why the drawing appears on the right side, how the detail extraction works, and how color detection could be added.

## High-Level Behavior

The app is a React + Vite frontend tool. It lets the user upload an image, draws that image into a hidden pixel-processing surface, extracts visual information from the image, and then animates a traced drawing into a second canvas.

There are two visible canvases:

1. The left canvas is the source preview.
2. The right canvas is the generated trace.

The source preview is not just for display. It is also the pixel source used for analysis. After the uploaded image is drawn into the left canvas, the app reads the canvas pixels with `getImageData()` and runs an edge/detail detection algorithm over those pixels.

## Main Files

The important implementation is in:

- `src/App.tsx`: upload handling, image loading, canvas drawing, edge detection, trace generation, animation.
- `src/App.css`: layout and visual styling for the two-panel interface.
- `src/index.css`: global CSS reset and font setup.

## Upload Flow

The upload control is a styled `<label>` containing a hidden file input:

```tsx
<label className="upload-button">
  Upload image
  <input accept="image/*" onChange={handleUpload} type="file" />
</label>
```

When the user selects a file, `handleUpload()` runs.

The function does a few things:

1. Reads the selected file from `event.target.files`.
2. Rejects the file if it is not an image.
3. Frees the previous object URL with `URL.revokeObjectURL()` if another image was already loaded.
4. Clears old trace points.
5. Stores the file name for the UI.
6. Creates a browser-local object URL using `URL.createObjectURL(file)`.

That object URL becomes the `imageUrl` state value.

This is important because the uploaded file does not need to be sent anywhere. Everything happens locally in the browser.

## React State

The app uses these main state values:

```tsx
const [imageUrl, setImageUrl] = useState("");
const [fileName, setFileName] = useState("");
const [tracePoints, setTracePoints] = useState<TracePoint[]>([]);
const [status, setStatus] = useState("Upload an image to trace it.");
```

`imageUrl` stores the local browser URL for the uploaded file.

`fileName` stores the original uploaded file name.

`tracePoints` stores the generated drawing instructions. Each point is not just an x/y coordinate. It includes enough information to draw a small mark:

```ts
type TracePoint = {
  kind: "edge" | "shade";
  x: number;
  y: number;
  strength: number;
  angle: number;
};
```

`kind` tells the renderer whether the mark represents a strong image edge or a softer shaded/dark region.

`x` and `y` are canvas coordinates.

`strength` represents how visually strong the detected feature is.

`angle` controls the direction of the short stroke drawn on the trace canvas.

## Canvas References

React refs are used to access the actual `<canvas>` DOM elements:

```tsx
const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
const traceCanvasRef = useRef<HTMLCanvasElement | null>(null);
```

This is necessary because pixel-level canvas work is imperative. React handles the UI state, but the canvas drawing is performed directly through the Canvas 2D API.

## Image Loading And Preview Drawing

When `imageUrl` changes, this effect runs:

```tsx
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

    const fit = getImageFit(image);
    clearCanvas(previewCanvas);
    previewContext.drawImage(image, fit.x, fit.y, fit.width, fit.height);

    const points = extractTracePoints(previewContext);
    setTracePoints(points);
  };
  image.src = imageUrl;
}, [imageUrl]);
```

The browser loads the uploaded image into an `HTMLImageElement`. Once the image is loaded, the code draws it into the left canvas.

Before drawing, `getImageFit()` calculates how to scale the image into a square `560 x 560` canvas without distorting it.

The scale is:

```ts
const scale = Math.min(CANVAS_SIZE / image.width, CANVAS_SIZE / image.height);
```

This preserves aspect ratio. The image is centered by computing `x` and `y` offsets:

```ts
x: (CANVAS_SIZE - width) / 2,
y: (CANVAS_SIZE - height) / 2,
```

After the image is drawn, the app calls:

```ts
const points = extractTracePoints(previewContext);
```

That is where most of the interesting image processing happens.

## Pixel Extraction

The app reads raw pixels from the canvas:

```ts
const { data, width, height } = context.getImageData(
  0,
  0,
  CANVAS_SIZE,
  CANVAS_SIZE,
);
```

`getImageData()` returns an `ImageData` object. Its `data` field is a flat `Uint8ClampedArray`.

The array stores pixels as repeated RGBA values:

```txt
R, G, B, A, R, G, B, A, R, G, B, A, ...
```

So for a pixel at `(x, y)`, the array index is:

```ts
const index = (y * width + x) * 4;
```

At that location:

- `data[index]` is red.
- `data[index + 1]` is green.
- `data[index + 2]` is blue.
- `data[index + 3]` is alpha.

## Brightness Map

The app converts the color image into a grayscale brightness map:

```ts
brightness[index] =
  data[dataIndex] * 0.299 +
  data[dataIndex + 1] * 0.587 +
  data[dataIndex + 2] * 0.114;
```

This formula is a common luma approximation. It weights green more heavily because human vision is more sensitive to green than red or blue.

The result is a `Float32Array` where every pixel has one brightness value from roughly `0` to `255`.

- `0` means black.
- `255` means white.
- Values in between represent gray intensity.

Using a brightness map makes edge detection easier because the algorithm only has to compare one value per pixel instead of comparing red, green, and blue independently.

## Edge Detection

The current tracer uses a Sobel-style edge detection pass.

For each sampled pixel, it looks at the brightness of the neighboring pixels around it:

```txt
topLeft     top      topRight
left        center   right
bottomLeft  bottom   bottomRight
```

Then it estimates how much the brightness changes horizontally and vertically.

The horizontal gradient is:

```ts
const horizontal =
  topRight + right * 2 + bottomRight - (topLeft + left * 2 + bottomLeft);
```

The vertical gradient is:

```ts
const vertical =
  bottomLeft + bottom * 2 + bottomRight - (topLeft + top * 2 + topRight);
```

A large gradient means the image changes quickly at that point. Fast changes usually represent visual edges: outlines, folds, object borders, text edges, hair strands, facial features, clothing seams, and similar details.

The total edge strength is calculated with:

```ts
const strength = Math.hypot(horizontal, vertical);
```

`Math.hypot()` computes the Euclidean magnitude:

```txt
sqrt(horizontal^2 + vertical^2)
```

This produces one number describing how strong the local edge is.

If the strength is greater than `EDGE_THRESHOLD`, the app records an edge trace point:

```ts
if (strength > EDGE_THRESHOLD) {
  points.push({
    angle: Math.atan2(vertical, horizontal) + Math.PI / 2,
    kind: "edge",
    strength,
    x,
    y,
  });
}
```

The angle is based on the gradient direction. The code adds `Math.PI / 2` because the drawing stroke should run along the edge, not directly across the brightness gradient.

## Sampling Density

The tracer does not inspect every single pixel. It samples every `SAMPLE_STEP` pixels:

```ts
const SAMPLE_STEP = 2;
```

The loop increments by `2`:

```ts
for (let y = SAMPLE_STEP; y < height - SAMPLE_STEP; y += SAMPLE_STEP) {
  for (let x = SAMPLE_STEP; x < width - SAMPLE_STEP; x += SAMPLE_STEP) {
    ...
  }
}
```

Earlier, the app sampled every `4` pixels. That was faster but dropped a lot of detail. Sampling every `2` pixels checks four times as many positions, so the drawing has more texture and catches smaller forms.

The tradeoff is performance. More samples produce more trace marks, and more trace marks take longer to animate.

## Shadow And Interior Detail

Edges alone often miss important visual information. For example, a face, shirt, or object may have soft dark regions that are not sharp edges but still matter to the look of the drawing.

That is why the app also adds shade points:

```ts
} else if (
  center < SHADOW_THRESHOLD &&
  (x + y) % 8 === 0
) {
  points.push({
    angle: Math.PI / 4,
    kind: "shade",
    strength: SHADOW_THRESHOLD - center,
    x,
    y,
  });
}
```

This means:

- If the pixel is dark enough, it may become a shading mark.
- The `(x + y) % 8 === 0` condition spaces those marks out.
- Without spacing, the trace would become too dense and muddy.

The shade strength is calculated as:

```ts
SHADOW_THRESHOLD - center;
```

The darker the original pixel, the stronger the shading mark.

## Sorting Trace Points

After collecting points, the app sorts them:

```ts
return points.sort((a, b) => {
  if (a.kind !== b.kind) return a.kind === "edge" ? -1 : 1;
  return a.y - b.y || a.x - b.x;
});
```

Edges are drawn before shading. Within each group, points are sorted top-to-bottom and left-to-right.

This makes the animation feel like the drawing is being built across the image instead of appearing randomly.

## Animated Drawing

The right canvas is drawn by this effect:

```tsx
useEffect(() => {
  const canvas = traceCanvasRef.current;
  const context = canvas?.getContext("2d");
  if (!canvas || !context) return;

  clearCanvas(canvas);

  if (!tracePoints.length) return;

  let frameId = 0;
  let cursor = 0;
  const pointsPerFrame = Math.max(220, Math.ceil(tracePoints.length / 120));

  const draw = () => {
    const limit = Math.min(cursor + pointsPerFrame, tracePoints.length);

    for (let i = cursor; i < limit; i += 1) {
      const point = tracePoints[i];
      drawTraceMark(context, point);
    }

    cursor = limit;

    if (cursor < tracePoints.length) {
      frameId = window.requestAnimationFrame(draw);
    } else {
      context.globalAlpha = 1;
      setStatus("Trace complete.");
    }
  };

  frameId = window.requestAnimationFrame(draw);

  return () => window.cancelAnimationFrame(frameId);
}, [tracePoints]);
```

The animation works by keeping a `cursor` index into the `tracePoints` array. On each animation frame, it draws a chunk of points.

The number of points drawn per frame is:

```ts
const pointsPerFrame = Math.max(220, Math.ceil(tracePoints.length / 120));
```

This keeps the animation from being too slow when the trace has many marks.

`requestAnimationFrame()` schedules the drawing work to happen at a browser-friendly time, usually synced to the display refresh rate.

## Drawing A Trace Mark

Each trace point becomes a short line segment:

```ts
function drawTraceMark(context: CanvasRenderingContext2D, point: TracePoint) {
  const length =
    point.kind === "edge"
      ? Math.max(1.8, Math.min(5.2, point.strength / 70))
      : Math.max(1.2, Math.min(3.4, point.strength / 42));
  const halfLength = length / 2;
  const xOffset = Math.cos(point.angle) * halfLength;
  const yOffset = Math.sin(point.angle) * halfLength;

  context.strokeStyle = "#151515";
  context.lineWidth =
    point.kind === "edge"
      ? Math.max(0.55, Math.min(1.35, point.strength / 170))
      : 0.55;
  context.globalAlpha =
    point.kind === "edge"
      ? Math.max(0.25, Math.min(0.78, point.strength / 320))
      : Math.max(0.12, Math.min(0.34, point.strength / 160));

  context.beginPath();
  context.moveTo(point.x - xOffset, point.y - yOffset);
  context.lineTo(point.x + xOffset, point.y + yOffset);
  context.stroke();
}
```

The length, opacity, and line width depend on the detected strength.

Strong edge:

- Longer stroke.
- Darker opacity.
- Slightly thicker line.

Weak edge or shade:

- Shorter stroke.
- Lighter opacity.
- Thinner line.

This produces a more organic drawing than plotting only dots.

## Why Some Details Can Still Be Missing

Even with the improved detail pass, this is still a simplified image-processing algorithm. It can miss details for several reasons:

1. Low-contrast details may not exceed `EDGE_THRESHOLD`.
2. Very small details can still fall between sampled pixels.
3. Soft gradients are not always detected as edges.
4. Bright regions may have details that are visually meaningful but low in brightness contrast.
5. The current renderer draws strokes, not full continuous vector paths.
6. The canvas is normalized to `560 x 560`, so very large images are reduced before analysis.

To capture even more detail, the app could:

- Lower `EDGE_THRESHOLD`.
- Use `SAMPLE_STEP = 1`.
- Increase `CANVAS_SIZE`.
- Add contrast enhancement before edge detection.
- Use adaptive thresholds based on local image contrast.
- Connect nearby edge points into paths.
- Add color-aware edge detection.

## Can The App Detect Colors?

Yes. It is definitely possible to detect colors from the uploaded image and apply them to the traced drawing.

The app already has access to every pixel's red, green, and blue values through `getImageData()`. Right now, it converts those RGB values into brightness and throws away the color information for tracing. To support color, the app would keep some of the original RGB values and attach them to each `TracePoint`.

The `TracePoint` type could become:

```ts
type TracePoint = {
  kind: "edge" | "shade";
  x: number;
  y: number;
  strength: number;
  angle: number;
  color: string;
};
```

Then, when a trace point is created, the app would read the source color at that pixel:

```ts
const color = getPixelColor(data, width, x, y);
```

And store it:

```ts
points.push({
  angle,
  color,
  kind: "edge",
  strength,
  x,
  y,
});
```

Then the renderer would use:

```ts
context.strokeStyle = point.color;
```

instead of:

```ts
context.strokeStyle = "#151515";
```

That would make each stroke use the color from the matching area of the source image.

## Direct Pixel Color Detection

A basic helper function could look like this:

```ts
function getPixelColor(
  data: Uint8ClampedArray,
  width: number,
  x: number,
  y: number,
) {
  const index = (y * width + x) * 4;
  const red = data[index];
  const green = data[index + 1];
  const blue = data[index + 2];

  return `rgb(${red}, ${green}, ${blue})`;
}
```

That is the simplest color application strategy.

## Better Color Strategy

Using the exact pixel color can work, but it may create noisy output. Real photos contain many tiny color changes caused by lighting, compression, shadows, sensor noise, and texture. If every stroke uses an exact source pixel color, the trace may look speckled.

A cleaner strategy is to sample an average color around each point.

For example, instead of using only pixel `(x, y)`, the app could average a `3 x 3` or `5 x 5` area around the point:

```txt
sample nearby pixels
average red
average green
average blue
return rgb(averageRed, averageGreen, averageBlue)
```

This would produce smoother, more stable color strokes.

Another option is palette quantization. That means reducing the image to a smaller set of colors, such as 8, 16, or 24 dominant colors. Then every stroke uses the nearest palette color. This can make the trace look more intentional and illustration-like.

## Color Modes That Could Be Added

There are a few good ways to apply detected colors:

1. Source color mode.

   Every trace mark uses the color from its source pixel or local average.

2. Tinted ink mode.

   The trace remains mostly dark, but each mark is slightly tinted toward the source color.

3. Palette mode.

   The app extracts a limited palette and maps each mark to one of those colors.

4. Layered mode.

   Edges stay black, while shade marks use source colors. This often gives the best balance between clarity and color.

5. Watercolor mode.

   The app draws transparent colored strokes with low opacity and lets them build up.

For this project, the best next step would probably be layered mode:

- Keep strong edges black.
- Use source colors for shade/detail strokes.

That would preserve the clear traced outline while adding color information where it helps.

## Technical Changes Needed For Color

To add color support cleanly, the code would need these changes:

1. Add a `color` field to `TracePoint`.
2. Add a helper function to read or average RGB values from the original image data.
3. Store `color` when creating both edge and shade points.
4. Update `drawTraceMark()` to choose the stroke color based on `point.kind`.
5. Possibly add a simple toggle in the UI for black-and-white vs color.

A minimal version would only require changes in `src/App.tsx`.

The renderer might look like this:

```ts
context.strokeStyle = point.kind === "edge" ? "#151515" : point.color;
```

Or, if the full color trace is desired:

```ts
context.strokeStyle = point.color;
```

## Performance Considerations

Color support is not expensive by itself because the app already reads the image pixels. The cost comes from how much extra processing is done per sampled point.

Cheap option:

- Read one pixel color per trace point.

Moderate option:

- Average a small neighborhood per trace point.

More expensive option:

- Run palette extraction or clustering.

For this app, direct pixel sampling or small-neighborhood averaging would be fast enough.

## Summary

The current tracer works by:

1. Loading an uploaded image locally in the browser.
2. Drawing it into a fixed-size canvas.
3. Reading the raw RGBA pixel data.
4. Converting RGB pixels into a grayscale brightness map.
5. Running Sobel-style edge detection.
6. Adding extra shade points for darker image areas.
7. Sorting all trace points.
8. Animating short angled strokes into the output canvas.

Color detection is absolutely possible because the raw pixel data already includes RGB values. The current implementation ignores color for the sake of a clean black-ink drawing, but color could be added by storing source colors on each trace point and using those colors when drawing the final strokes.
