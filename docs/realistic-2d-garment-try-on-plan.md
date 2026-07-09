# Realistic 2D Garment Try-On Plan

## Current Problem

The garment transfer idea is possible, but the current implementation is trying to solve a computer vision problem with rough canvas drawing and simple image heuristics.

The app currently estimates clothing from:

- foreground color differences
- pose/body landmarks
- rough contours
- manually drawn canvas paths

That is not enough to produce a realistic try-on result. It can create a rough visual placeholder, but it cannot reliably understand sleeves, trouser legs, dresses, folds, hidden fabric, skin, background, or back/side views from a single image.

The core issue is architectural: the project needs a stronger garment representation before the drawing can become realistic.

## What Is Missing

The current system does not truly understand the uploaded garment. It does not know which pixels are clothing, which are skin, which are background, or how different garment sections relate to the body.

The base figure is also a 2D sketch, not a structured body model. It has no reliable skeleton, surface, depth, joints, or garment attachment points. This makes it hard to wrap clothing naturally around the figure.

For one uploaded front photo, the app also cannot truly know the back or side views of the garment. Those views can only be approximated unless the user provides more views or the system uses a learned model.

## Realistic Goal For 2D First

The first strong version should aim for a believable fashion illustration, not full photorealistic virtual try-on.

The target should be:

- clean garment shape on the figure
- controllable fit
- believable front/back/side illustration
- exportable views
- optional AI assistance later

## Path 1: Without AI

The best non-AI version should be a controlled, manual-assisted design tool.

Recommended workflow:

1. Use a fixed base figure template.
2. Start with front view only, then add back, then side.
3. Create garment templates for common clothing types:
   - top
   - dress
   - skirt
   - trousers
   - jumpsuit
   - jacket
4. Give each template editable anchor points:
   - neckline
   - shoulders
   - bust/chest
   - waist
   - hip
   - sleeve
   - inseam
   - thigh
   - knee
   - ankle
   - hem
5. Let the user upload a garment image and trace or adjust the garment outline.
6. Map the traced garment points onto the figure landmarks.
7. Sample colors or textures from the uploaded image.
8. Let the user manually refine the fit.
9. Export the final views.

This is much more reliable than pretending the app can automatically understand any garment photo.

Suggested non-AI pipeline:

```text
Upload image
-> User selects garment type
-> User traces garment outline or adjusts template points
-> App maps points to figure landmarks
-> App renders clean garment illustration
-> User edits fit
-> Export views
```

## Path 2: With Low-Cost AI Tools

AI should be added as assistance, not as the only source of truth. The user should still be able to correct the result.

Suggested AI-assisted pipeline:

```text
Input image
-> Detect person pose
-> Segment clothing
-> Extract garment mask
-> Detect garment type
-> Fit or morph mask onto base figure
-> User corrects anchors/mask
-> Render 2D try-on result
```

Low-cost or free tools to consider:

- MediaPipe Pose: body landmarks such as shoulders, hips, knees, and ankles.
- MediaPipe Selfie Segmentation: person/background separation.
- TensorFlow.js BodyPix: rough body-part segmentation in browser.
- OpenCV.js: contour cleanup, edge detection, mask smoothing, and polygon simplification.
- Segment Anything variants: garment mask selection, likely best in local Python or Colab first.
- Human parsing models: clothing/body region classification such as upper clothes, pants, dress, arms, face, legs, and shoes.
- VITON-style models: closer to actual virtual try-on, but heavier and usually needs Python/GPU.

Useful human parsing / virtual try-on model families to research:

- SCHP / Self-Correction Human Parsing
- LIP / ATR parsing models
- Graphonomy
- MODNet
- CP-VTON
- VITON-HD
- HR-VITON
- StableVITON

For this project, the better first AI step is not full VITON. The better first step is garment segmentation plus editable 2D illustration mapping.

## Recommended Product Direction

Build two modes.

### Mode 1: Manual Assisted Try-On

This should be built first because it can produce reliable results now.

Features:

- upload garment/person image
- choose garment type
- show default garment template
- drag neckline, shoulder, waist, hip, hem, and leg points
- map template to the figure guide
- sample fabric color
- export front/back/side illustration

### Mode 2: AI Assisted Extraction

This should be added later to reduce manual work.

Features:

- auto-detect pose
- auto-suggest garment mask
- auto-place anchors
- user corrects mistakes
- app maps corrected garment to the figure

## 3D Direction

The project should not jump straight to 3D until the 2D garment anchors are solid.

For 3D, the app needs a body mesh, not just a canvas sketch. The realistic path is:

1. Build or import a simple mannequin mesh.
2. Define body landmarks on the mesh.
3. Map 2D garment templates to front/back/side body regions.
4. Use Three.js for display.
5. Add garment panels before attempting real cloth simulation.

Full cloth simulation should come much later.

## Immediate Next Step

Rebuild the garment transfer page around manual-assisted garment tracing first.

The next version should stop relying on fully automatic extraction as the main path. It should let the user control the garment outline and fit, while the app provides templates, snapping, color sampling, and export.

This gives the project a realistic foundation. AI can then be added to speed up tracing and anchor placement.
