# Build Prompt: Garment-to-Figure Croquis Generator

## Project Summary
Build a web application that takes a photo or video of a garment, or a person wearing a garment, and renders that garment onto a standard 2D fashion figure (croquis) using a hybrid template + texture approach. The output is a clean, fashion-sketch-style illustration of the garment fitted onto a fixed, professionally-proportioned figure, not a photorealistic try-on.

## Non-goals (explicitly out of scope)
- No photorealistic virtual try-on (no diffusion-based image synthesis, no GAN-based warping of real photos onto a photo of a body)
- No paid AI inference APIs anywhere in the pipeline (no OpenAI, Replicate, paid Hugging Face inference endpoints, etc.)
- No multi-person scenes; assume one garment / one person per upload
- Male figures, additional poses, and additional garment categories beyond dress/top/bottom are deferred to a later phase (see Roadmap)

## Confirmed Product Decisions
These were decided during scoping. Do not re-ask the user about them or silently change them.

1. Output style: flat, illustrated fashion-croquis rendering, not a photo.
2. Garment shape source: hybrid. A pre-built vector template determines the silhouette/shape; the actual color, pattern, and texture from the uploaded photo is mapped onto that shape.
3. AI/ML cost model: self-hosted, open-source models only. Zero per-call API fees. Compute cost is the user's own server/GPU, not vendor billing.
4. Stack: Python (FastAPI) backend, React frontend.
5. MVP garment categories: dress, top, bottom.
6. Figure asset: source a freely licensed croquis if one with a permissive license (CC0/MIT-equivalent for commercial use) and correct anatomical proportions can be found; otherwise generate one programmatically as a parametrized SVG. Either path must expose the named anchor points defined below.
7. Video handling: extract multiple frames across the clip and group them by viewpoint (front / back / side) using pose-based orientation detection, not just blur filtering.
8. Data handling: do not persist raw uploaded photos/videos. Process in memory or temp storage, delete immediately after the result is generated. Only the generated croquis output (no real person's likeness) may optionally be saved if the user creates an account and chooses to save it.

## User Flow
1. User uploads an image or video of a garment, alone or worn by a person.
2. User optionally confirms/corrects the auto-detected garment category and attributes.
3. Backend processes the upload and generates a flat-illustration rendering of that garment on the standard figure.
4. User sees the result, can download as PNG/SVG, and (Phase 2, if signed in) save it to a personal gallery.
5. Raw upload is discarded after processing.

## Pipeline (build in this order)

### Step 1: Ingestion & frame selection
- Accept JPG/PNG/WebP images and MP4/MOV video, with defined size/duration limits (e.g. 15MB image, 30s video) and clear user-facing errors when exceeded.
- For video: sample frames at a fixed interval (e.g. every 0.5s) using OpenCV or ffmpeg.
- Run a free pose-estimation model (MediaPipe Pose) on each sampled frame to estimate body/garment orientation where a person is present. Group frames into front / back / side, and from each group pick the sharpest frame (variance-of-Laplacian blur score) that best represents that viewpoint.
- For flat-lay garment-only photos (no person detected), skip orientation grouping and treat it as a single front view.
- Output: 1–3 representative still images, each tagged with a viewpoint label.

### Step 2: Garment segmentation
- If a person is detected, use a free, open-source human/garment parsing model (e.g. Self-Correction-Human-Parsing, or a lighter option like levindabhi/cloth-segmentation) to isolate the garment region from skin, hair, and background.
- If no person is detected (flat-lay or product shot), use a general background remover (e.g. rembg / U^2-Net) to isolate the garment.
- Output: a cleaned garment mask + cropped garment image per viewpoint.

### Step 3: Garment classification & attributes
- Use a free, locally-run zero-shot image classifier (OpenCLIP) to classify:
  - Category: dress / top / bottom
  - Attributes needed to choose a template, e.g. sleeve length (none/short/long), neckline (round/v-neck/collar), silhouette length (mini/midi/maxi for dresses; cropped/regular/long for tops), fit (fitted/loose)
- Compare the garment image embedding against a fixed set of text prompts per attribute (e.g. "a long sleeve dress" vs "a sleeveless dress") and take the closest match. No model training required for v1.
- Surface the detected category/attributes to the user for confirmation/correction before rendering, since zero-shot classification will sometimes be wrong.

### Step 4: Color & pattern extraction
- Run k-means clustering (OpenCV/scikit-learn) on the masked garment pixels to get 1–3 dominant colors.
- Classify the fabric as solid / striped / floral / plaid / other, via simple texture analysis (frequency-domain or edge-orientation features) or the same zero-shot CLIP approach used for attributes.
- Crop a clean, repeatable texture patch from the garment image for use as a fill pattern in Step 6.

### Step 5: Template selection & fitting
- Maintain a library of vector (SVG) garment templates, organized by category × attribute combination (e.g. dress / long-sleeve / v-neck / midi).
- Each template defines the same named anchor points as the figure (see Figure Spec) so it can be positioned without manual per-garment tuning.
- Select the template matching the detected attributes, with a documented fallback to the nearest available template when an exact combination doesn't exist yet (the library starts small and grows over time).
- Scale/position the template against the figure's anchor points.

### Step 6: Texture/pattern overlay (the hybrid step)
- Use SVG clipping (clipPath/mask) so the template's shape acts as a stencil.
- Fill the stencil with either the extracted dominant color (if solid) or a tiled/transformed crop of the real texture patch from Step 4 (if patterned), color-corrected for lighting.
- Render shading/fold lines from the template, not from the photo, to preserve the clean illustrated look.

### Step 7: Composition & output
- Composite the filled garment template onto the base figure SVG at the correct anchor points.
- If multiple viewpoints were captured, render each as a separate panel using the matching viewpoint template. Back/side template libraries are a Phase 2 deliverable; Phase 1 renders front view only (see Roadmap).
- Export as both SVG (scalable, re-editable) and PNG (for easy sharing).

## Figure (croquis) spec
- Single female figure, standing, front-facing, fashion-illustration proportions (approx. 8–9 head-heights tall, the standard exaggerated proportion used in flat sketches).
- Must expose named, documented anchor points in the SVG (labeled groups or data attributes), at minimum: shoulder_left, shoulder_right, neckline_center, bust_left, bust_right, waist_left, waist_right, hip_left, hip_right, crotch, knee_left, knee_right, ankle_left, ankle_right, wrist_left, wrist_right, elbow_left, elbow_right.
- Sourcing: first attempt to find a CC0 or commercially-licensed fashion croquis SVG matching this style. If nothing suitable is found, hand-build a simple parametrized SVG figure at these proportions — this is manual vector authoring, not an AI task.
- Document the chosen license/source clearly in the repo regardless of which path is taken.

## Garment template library
- Start with a small, hand-authored set covering the MVP attribute combinations for dress, top, bottom — an initial list of roughly 15-20 templates covering the most common cases, with gaps documented rather than silently ignored.
- Each template is an SVG using the same anchor-point naming convention as the figure.
- Store templates with metadata (category, attributes, anchor point map) in a JSON manifest so new templates can be added without code changes.

## Backend (FastAPI)
- POST /upload — accepts image or video, runs Steps 1–4, returns detected category/attributes/colors plus a session/job id for confirmation. Raw file lives in temp storage only for the duration of this request.
- POST /render — given a job id (or user-corrected category/attributes/colors), runs Steps 5–7 and returns the rendered SVG/PNG. Temp upload is deleted at this point regardless of outcome.
- GET /templates — lists available template combinations (debugging/admin use).
- Phase 2 (optional): auth endpoints and POST /gallery to save a rendered output (never the raw upload) under a user account.

## Frontend (React)
- Upload screen: drag-and-drop image/video, upload progress, client-side file type/size validation.
- Review screen: shows detected category/attributes/dominant colors, lets the user correct any of them before rendering.
- Result screen: shows the rendered figure, download buttons (SVG/PNG), and (Phase 2) a "save to gallery" option if signed in.
- Keep the UI minimal for MVP — no need for elaborate styling beyond a clean, usable layout.

## Suggested open-source tools (no per-call cost, self-hosted)
- Frame extraction: OpenCV or ffmpeg
- Pose/orientation detection: MediaPipe Pose
- Garment segmentation (person present): Self-Correction-Human-Parsing or levindabhi/cloth-segmentation
- Background removal (flat-lay, no person): rembg (U^2-Net)
- Zero-shot classification: OpenCLIP, run locally
- Color clustering: OpenCV or scikit-learn k-means
- SVG manipulation: svgwrite/lxml on the backend, native SVG rendering on the frontend

All of the above are free to use and run on commodity CPU. Segmentation and CLIP inference are noticeably faster with a GPU but don't strictly require one at MVP scale. Treat the actual hosting/server choice as a decision to make once the pipeline runs locally, since model RAM/CPU needs will determine whether a free hosting tier is viable.

## Roadmap
- Phase 1 (MVP): single image or video reduced to one front-facing frame, dress/top/bottom only, hybrid template+texture rendering, no accounts, no storage of raw uploads.
- Phase 2: full multi-viewpoint video handling (front/back/side templates and rendering), optional accounts plus a saved gallery of generated outputs.
- Phase 3 (stretch): additional categories (suits, outerwear), expanded attribute coverage, male figure, additional body types/poses.

## Acceptance criteria for Phase 1
- Uploading a clear photo of a solid-color dress, top, or bottom (on a person or flat-lay) produces a correctly categorized, correctly colored flat illustration on the figure within a defined processing-time target (e.g. under 10 seconds on the dev machine).
- Misclassifications can be corrected by the user before final render.
- No raw uploaded file persists on disk/storage after the request completes.
- Total third-party AI spend for the pipeline is $0 in normal operation.

## Open items still requiring product input as the build progresses
- Exact initial list of the ~15-20 templates (which attribute combinations to prioritize first).
- Target hosting environment and available compute, which determines whether SCHP/CLIP run comfortably or need to be swapped for lighter models.
- Visual style details for the figure and template line work (line weight, shading style) — needs a reference image even with the croquis-style decision already locked in.
- Priority list of fabric patterns to support beyond stripes/florals/plaid/solid.
