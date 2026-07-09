# Garment Transfer And Color Accuracy Algorithm

This document answers two questions:

1. Why the current trace colors are not fully accurate, and what tools can improve them.
2. How to design an algorithm that takes labelled human model views, real measurements, and a separate clothing image, then draws/fits that clothing onto the model according to body ratio and measurement constraints.

## 1. Why The Current Colors Are Not Accurate Enough

The current tracer samples color directly from the uploaded image and assigns that color to each drawing mark. That is useful, but it is still a simplified color pipeline.

The current implementation can be inaccurate because:

- The source image is resized before analysis, so some color detail is blended.
- Color is sampled from small local pixel neighborhoods, not from semantically meaningful regions.
- Transparent strokes are drawn on a white canvas, which visually lightens the final color.
- The `Palette` mode intentionally reduces colors, so it cannot be perfectly faithful.
- The canvas API gives pixel values, but it does not automatically solve perceptual color matching, lighting correction, or material color estimation.
- A photo of fabric includes shadows, wrinkles, highlights, camera white balance, and compression artifacts. Those pixels are not the same thing as the garment's actual base color.

So the issue is not only "read better RGB values." The better problem statement is:

> Detect the garment or image region, normalize its color under lighting, preserve useful shadows/details, and then render those colors in a controlled way.

## 2. Tools That Can Help With Color Accuracy

### OpenCV.js

OpenCV.js is the best fit for improving this app while staying in the browser. OpenCV.js provides image processing operations such as filtering, thresholding, color conversion, contour detection, morphology, and segmentation-related workflows.

Relevant official docs:

- OpenCV.js tutorials: https://docs.opencv.org/4.x/d5/d10/tutorial_js_root.html
- OpenCV.js image thresholding: https://docs.opencv.org/4.x/d7/dd0/tutorial_js_thresholding.html
- OpenCV.js smoothing/filtering: https://docs.opencv.org/4.x/dd/d6a/tutorial_js_filtering.html

How OpenCV.js would help:

- Convert RGB into perceptual color spaces like HSV/Lab.
- Reduce noise before sampling colors.
- Separate foreground from background.
- Detect contours more reliably than the current hand-written Sobel pass.
- Extract dominant garment colors after segmentation.
- Improve edge quality using Canny edge detection instead of the current simple Sobel-style logic.

For color specifically, the strongest improvement would be:

1. Segment the garment/person region.
2. Convert image colors from RGB to Lab or HSV.
3. Sample only foreground pixels.
4. Remove extreme highlight and shadow pixels.
5. Compute representative colors from the cleaned region.
6. Render with those colors instead of raw local RGB values.

### MediaPipe Pose Landmarker

MediaPipe Pose Landmarker is useful for finding body landmarks. It detects body keypoints in image or video and returns normalized image coordinates plus 3D world coordinates.

Official docs:

- MediaPipe Pose Landmarker for Web: https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker/web_js

This matters for garment fitting because the system needs reliable body landmarks:

- shoulders
- elbows
- wrists
- hips
- knees
- ankles
- torso center
- body orientation

The official docs describe that Pose Landmarker returns body pose landmarks in image coordinates and 3D world coordinates. That is exactly the kind of structure needed to map garment geometry to a human model.

### MediaPipe Image Segmenter / Interactive Segmenter

MediaPipe segmentation helps separate people, clothing, and foreground objects from the background.

Official docs:

- MediaPipe Image Segmenter for Web: https://developers.google.com/edge/mediapipe/solutions/vision/image_segmenter/web_js
- MediaPipe Interactive Segmenter for Web: https://developers.google.com/edge/mediapipe/solutions/vision/interactive_segmenter/web_js

This matters because a clothing image may include:

- background
- hanger
- person wearing the cloth
- shadows
- arms/hair/skin
- other garments

Before fitting a cloth onto a model, the app needs a clean garment mask.

## 3. What You Are Describing

You want to provide labelled images of a human model:

- front view
- side view
- back view

Those model images would have labelled anatomy and measurements:

- torso
- shoulder
- chest/bust
- waist
- hips
- arms
- legs
- inseam
- full length
- sleeve length
- shoulder width
- garment length guides

Then you want to upload a separate clothing image, or a photo of a person wearing clothing, and have the app draw that garment onto the labelled model.

This is possible as an algorithm, but it is more than tracing. It is a simplified virtual try-on / garment transfer system.

The robust version needs these parts:

1. Model annotation format.
2. Body measurement calibration.
3. Garment segmentation.
4. Garment landmark detection.
5. View selection.
6. Shape fitting.
7. Warp/deformation.
8. Texture/color transfer.
9. Measurement guide rendering.
10. Final drawing or compositing.

## 4. Recommended Data Format For Labelled Model Images

The model image alone is not enough. The app needs machine-readable labels.

A good format would be JSON:

```json
{
  "modelId": "female-base-001",
  "unit": "cm",
  "views": {
    "front": {
      "image": "front.png",
      "canvasWidth": 1200,
      "canvasHeight": 1800,
      "scale": {
        "pixelsPerCm": 8.25,
        "calibratedFrom": "height"
      },
      "measurements": {
        "height": 172,
        "shoulderWidth": 40,
        "chest": 88,
        "waist": 70,
        "hip": 96,
        "torsoLength": 55,
        "inseam": 78,
        "armLength": 58
      },
      "landmarks": {
        "neck": [600, 210],
        "leftShoulder": [430, 300],
        "rightShoulder": [770, 300],
        "leftArmpit": [455, 420],
        "rightArmpit": [745, 420],
        "waistLeft": [500, 760],
        "waistRight": [700, 760],
        "hipLeft": [460, 930],
        "hipRight": [740, 930],
        "crotch": [600, 1070],
        "leftAnkle": [520, 1650],
        "rightAnkle": [680, 1650]
      },
      "regions": {
        "torso": ["neck", "leftShoulder", "leftArmpit", "waistLeft", "hipLeft", "hipRight", "waistRight", "rightArmpit", "rightShoulder"],
        "upperBodyGarmentArea": ["leftShoulder", "rightShoulder", "rightArmpit", "waistRight", "waistLeft", "leftArmpit"]
      }
    }
  }
}
```

This gives the algorithm enough structure to reason about the model.

## 5. Garment Input Types

There are two different garment-upload cases.

### Case A: Flat Clothing Image

Example:

- shirt on white background
- dress on mannequin
- pants laid flat
- jacket product photo

This is easier.

The algorithm can segment the garment, detect its outline, find garment landmarks, then warp it to the model.

### Case B: Person Wearing Clothing

Example:

- photo of someone wearing a shirt
- street-style outfit photo
- model wearing a dress

This is harder.

The algorithm must separate:

- person body
- clothing
- skin
- hair
- background
- other garments

For this, MediaPipe Pose + segmentation is useful, but a clothing-specific segmentation model would eventually be better.

## 6. Garment Transfer Algorithm

### Step 1: Load Model View

Inputs:

- labelled model image
- model annotation JSON
- selected view: `front`, `side`, or `back`
- model measurements

The app loads the model image and metadata.

It computes:

```ts
pixelsPerCm = modelPixelHeight / modelMeasurementHeightCm;
```

or uses the stored `pixelsPerCm`.

This makes measurement drawing possible.

For example:

```ts
shoulderWidthPx = shoulderWidthCm * pixelsPerCm;
```

### Step 2: Load Garment Image

The garment image is loaded into a processing canvas.

The app records:

- original width
- original height
- pixel data
- alpha data if the garment already has transparency

### Step 3: Segment The Garment

The goal is to produce a binary or soft mask:

```ts
garmentMask[x, y] = 0.0 to 1.0
```

Where:

- `0` means background.
- `1` means garment.
- values in between mean soft edges.

Possible methods:

1. If the clothing image has transparent background, use alpha.
2. If it has plain background, use OpenCV thresholding or GrabCut-style segmentation.
3. If it is a person wearing clothing, use pose + segmentation, then classify clothing area around the torso/legs.
4. For production quality, use a trained clothing-parsing model.

Basic segmentation pipeline:

```ts
garmentImage = loadImage()
smoothed = bilateralFilter(garmentImage)
mask = segmentForeground(smoothed)
mask = morphologicalClose(mask)
mask = removeSmallComponents(mask)
mask = featherEdges(mask)
```

### Step 4: Extract Garment Contour

Once the mask exists, find the outer contour.

The contour is a list of points:

```ts
garmentContour = [
  [x1, y1],
  [x2, y2],
  ...
]
```

From the contour, compute:

- bounding box
- top point
- bottom point
- leftmost point
- rightmost point
- centerline
- width at multiple vertical slices

Example:

```ts
garmentBounds = {
  left,
  top,
  right,
  bottom,
  width,
  height
}
```

### Step 5: Detect Garment Type

The algorithm needs to know what kind of garment it is:

- shirt
- jacket
- dress
- pants
- skirt
- shorts

For a first version, let the user choose this manually.

Manual selection is much more reliable than trying to infer garment type from arbitrary images.

```ts
type GarmentType = "top" | "dress" | "pants" | "skirt" | "jacket";
```

### Step 6: Detect Or Assign Garment Landmarks

For a top/shirt, useful garment landmarks are:

- collar center
- left shoulder
- right shoulder
- left armpit
- right armpit
- left hem
- right hem
- bottom center
- sleeve ends if visible

For pants:

- waistband left
- waistband right
- crotch
- left ankle hem
- right ankle hem
- outer leg edges
- inner leg edges

For a first version, automatic landmark detection can be approximate:

```ts
collar = topCenterOfContour()
leftShoulder = upperLeftContourPoint()
rightShoulder = upperRightContourPoint()
leftHem = lowerLeftContourPoint()
rightHem = lowerRightContourPoint()
bottomCenter = bottomCenterOfContour()
```

For better quality, the UI should allow manual correction:

```ts
drag garment landmark onto image
save corrected landmark
```

This is important because clothing images vary wildly.

### Step 7: Select Target Body Region

The garment type determines where it should be fitted.

Examples:

Top:

```ts
targetRegion = model.regions.upperBodyGarmentArea
targetAnchors = {
  leftShoulder: model.landmarks.leftShoulder,
  rightShoulder: model.landmarks.rightShoulder,
  leftArmpit: model.landmarks.leftArmpit,
  rightArmpit: model.landmarks.rightArmpit,
  hemLeft: model.landmarks.waistLeft,
  hemRight: model.landmarks.waistRight
}
```

Dress:

```ts
targetRegion = torso + hip + upperLegArea
```

Pants:

```ts
targetRegion = waist + hips + legs
```

### Step 8: Convert Measurements To Target Pixels

Suppose the user says:

- shirt length = 68 cm
- shoulder width = 42 cm
- chest width = 52 cm flat

Convert to pixels:

```ts
targetLengthPx = garmentLengthCm * pixelsPerCm;
targetShoulderPx = shoulderWidthCm * pixelsPerCm;
targetChestPx = chestWidthCm * pixelsPerCm;
```

Then compare to model landmarks.

For example:

```ts
modelShoulderPx = distance(leftShoulder, rightShoulder);
shoulderScale = targetShoulderPx / sourceGarmentShoulderPx;
```

The garment should not simply be scaled uniformly. Body regions have different widths at shoulder, chest, waist, hip, and hem.

### Step 9: Build A Body Fitting Grid

The most important step is warping.

Instead of stretching the garment as one rectangle, create a deformation grid.

For a shirt/top:

```txt
source garment grid:

collar row
shoulder row
chest row
waist row
hem row

target model grid:

neck/shoulder row
chest/armpit row
waist row
desired hem row
```

Each grid row stores left, center, and right points:

```ts
type FitRow = {
  y: number;
  left: Point;
  center: Point;
  right: Point;
  widthCm: number;
};
```

The target widths come from:

- model landmarks
- real body measurements
- garment ease allowance
- garment measurement specs

Example:

```ts
targetChestWidth = bodyChestWidth + easeAllowance;
targetWaistWidth = bodyWaistWidth + easeAllowance;
targetHemWidth = garmentHemWidth;
```

### Step 10: Warp Garment Onto Model

There are three possible warp methods.

#### Simple Affine Warp

Use when the garment is simple and front-facing.

Map three source points to three target points:

```ts
source: leftShoulder, rightShoulder, bottomCenter
target: modelLeftShoulder, modelRightShoulder, desiredHemCenter
```

This is fast but not very realistic.

#### Piecewise Triangle Warp

This is the best first serious implementation.

1. Build source grid points.
2. Build target grid points.
3. Triangulate the grid.
4. For each triangle, compute affine transform.
5. Draw the corresponding garment texture into the target triangle.

This lets the garment follow:

- shoulders
- torso taper
- waist
- hip
- garment length
- sleeve angle

#### Thin Plate Spline Warp

This is smoother and more advanced.

It uses landmark pairs and produces a smooth deformation across the image. It is better for complex clothing but harder to implement.

### Step 11: Apply Measurement Rules

Measurements must control the target grid.

For example, a shirt target:

```ts
target.shoulderWidthPx = spec.shoulderWidthCm * pixelsPerCm;
target.lengthPx = spec.lengthCm * pixelsPerCm;
target.sleeveLengthPx = spec.sleeveLengthCm * pixelsPerCm;
target.chestWidthPx = spec.chestWidthCm * pixelsPerCm;
```

Then:

```ts
target.leftShoulder.x = centerX - target.shoulderWidthPx / 2;
target.rightShoulder.x = centerX + target.shoulderWidthPx / 2;
target.hemY = target.neckY + target.lengthPx;
```

The model body still matters because the garment should fit around the body:

```ts
targetChestWidthPx = max(
  spec.chestWidthCm * pixelsPerCm,
  modelChestWidthPx + easePx
);
```

This avoids drawing an impossible garment that is narrower than the body.

### Step 12: Render Guides

Guides are drawn after the model and before/after the garment depending on visibility.

Useful guides:

- shoulder width line
- chest line
- waist line
- hip line
- garment length line
- sleeve length line
- inseam line
- side seam line

Each guide should use the same `pixelsPerCm` calibration.

Example:

```ts
drawMeasurementLine({
  from: target.leftShoulder,
  to: target.rightShoulder,
  label: "Shoulder 42 cm"
});
```

### Step 13: Preserve Cloth Appearance

If the user uploads a clothing image, there are two possible outputs:

1. Draw a traced/stylized version of the cloth onto the model.
2. Composite the actual clothing texture onto the model.

For your existing app, the natural direction is:

```txt
segment garment -> warp garment -> trace warped garment -> draw onto model
```

That keeps the current drawing style.

If you want realism later:

```txt
segment garment -> warp actual pixels -> relight/shadow -> composite onto model
```

## 7. Pseudocode

```ts
async function renderGarmentOnModel({
  modelView,
  modelAnnotations,
  garmentImage,
  garmentType,
  garmentMeasurements,
  outputMode,
}: RenderRequest) {
  const model = loadModelView(modelView, modelAnnotations);
  const pixelsPerCm = calibrateScale(model);

  const garmentBitmap = await loadImageBitmap(garmentImage);
  const garmentPixels = drawToProcessingCanvas(garmentBitmap);

  const garmentMask = await segmentGarment(garmentPixels, {
    method: "opencv-or-mediapipe",
    garmentType,
  });

  const garmentContour = extractLargestContour(garmentMask);
  const garmentLandmarks = detectGarmentLandmarks(
    garmentContour,
    garmentType,
  );

  const targetBodyRegion = getTargetBodyRegion(model, garmentType);
  const sourceGrid = buildGarmentGrid(
    garmentLandmarks,
    garmentContour,
    garmentType,
  );
  const targetGrid = buildTargetBodyGrid({
    model,
    targetBodyRegion,
    garmentMeasurements,
    pixelsPerCm,
    garmentType,
  });

  const warpedGarment = piecewiseTriangleWarp({
    sourceImage: garmentPixels,
    sourceMask: garmentMask,
    sourceGrid,
    targetGrid,
  });

  const outputCanvas = drawModelBase(model);

  if (outputMode === "trace") {
    const traceMarks = extractTracePointsFromWarpedGarment(warpedGarment);
    drawTraceMarks(outputCanvas, traceMarks);
  } else {
    compositeWarpedGarment(outputCanvas, warpedGarment);
  }

  drawMeasurementGuides(outputCanvas, {
    model,
    garmentMeasurements,
    targetGrid,
    pixelsPerCm,
  });

  return outputCanvas;
}
```

## 8. Important Data Types

```ts
type Point = {
  x: number;
  y: number;
};

type MeasurementSpec = {
  unit: "cm" | "in";
  shoulderWidth?: number;
  chestWidth?: number;
  waistWidth?: number;
  hipWidth?: number;
  garmentLength?: number;
  sleeveLength?: number;
  inseam?: number;
  outseam?: number;
  ease?: number;
};

type ModelViewAnnotation = {
  image: string;
  canvasWidth: number;
  canvasHeight: number;
  scale: {
    pixelsPerCm: number;
  };
  measurements: Record<string, number>;
  landmarks: Record<string, Point>;
  regions: Record<string, string[]>;
};

type GarmentLandmarks = {
  collar?: Point;
  leftShoulder?: Point;
  rightShoulder?: Point;
  leftArmpit?: Point;
  rightArmpit?: Point;
  waistLeft?: Point;
  waistRight?: Point;
  hemLeft?: Point;
  hemRight?: Point;
  crotch?: Point;
  leftLegHem?: Point;
  rightLegHem?: Point;
};
```

## 9. Front, Side, And Back View Handling

The view matters a lot.

### Front View

Best for:

- chest
- waist
- hip
- garment length
- front neckline
- front drape

### Side View

Best for:

- torso depth
- bust/chest projection
- stomach curve
- back curve
- garment side silhouette

### Back View

Best for:

- back width
- back neckline
- shoulder slope
- rear hem
- back drape

The app should not try to use one uploaded clothing image for all views unless the garment view matches. A front-facing shirt photo cannot accurately produce the back view unless the system has a separate back image or a learned generative model.

Recommended input:

```txt
model:
  front labelled image
  side labelled image
  back labelled image

garment:
  front clothing image
  optional side clothing image
  optional back clothing image
```

## 10. What Is Realistic For This App

The best staged implementation would be:

### Version 1

- User uploads labelled model JSON + model image.
- User uploads flat garment image.
- User selects garment type.
- App segments garment.
- App fits garment to front view only.
- App draws measurement guide lines.
- App outputs traced/stylized garment on the model.

### Version 2

- Add manual garment landmark correction.
- Add side/back views.
- Add color-corrected garment rendering.
- Add export.

### Version 3

- Add pose detection for photos of people wearing clothes.
- Add clothing-specific segmentation.
- Add piecewise triangle warp.

### Version 4

- Add 3D body model or learned virtual try-on.
- Add physically plausible drape.
- Add multi-view garment generation.

## 11. My Recommendation

For the current React app, do this next:

1. Add OpenCV.js for better edges, masks, and color preprocessing.
2. Add a labelled model upload format using JSON.
3. Start with front-view garments only.
4. Require manual garment type selection.
5. Add manual draggable landmarks for both model and garment.
6. Fit with piecewise triangle warping.
7. Draw measurement guides from the JSON measurements.

That gives a practical path without pretending a simple 2D canvas can magically understand clothing, body shape, and fabric physics.

