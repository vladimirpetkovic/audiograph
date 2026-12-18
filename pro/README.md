# Audiograph Pro

A node-based studio built on the original Audiograph. Open `pro/` through an HTTP
server or at `/audiograph/pro/`. The regular app at `../index.html` stays unchanged
and is the engine. There is no build step and nothing to install; it uses no CDN,
uploads or remote services.

**Scene settings → Output → Render still** opens an experimental, local
WebGPU path-traced snapshot of Normal 3D Objects, solid Cloners, live 3D particle
heads and the shared ground. It uses the scene camera, imported PBR textures,
HDR/EXR environment and the first mesh's key light. Set 16, 64 or 256 samples,
adjust lens depth of field up to **1000**, then **Save PNG**. **Focus distance**
is in scene units and bounded to the active objects; click a surface in the
still preview to focus it directly. Empty clicks and camera drags do not pick focus.
Drag the still viewport to orbit, Shift/right-drag
to pan, and scroll or pinch to zoom; **Reset view** restores the starting camera.
Camera movement uses a real-time preview; releasing the drag restarts tracing.
Scroll and pinch restart tracing when the gesture stops.
Camera edits stay local to the still. Closing restores
playback without changing the scene.

Connected scene-wide Bloom, Blur, Lens, Kaleido, Fracture, Trails, colour adjustment,
LUTs and Shader nodes are applied after tracing and included in the PNG.
Put the effects after the scene's Merge;
different effect stacks on separate object branches or 3D layers are reported
instead of being applied to the wrong objects. Trails reuse frozen live history
without accumulating again for each traced sample. Captured screen-space trails
are used only with their original camera and lens; moving the camera or changing
focus or depth of field recomputes effects without the old overlay. Restoring
the original view and lens restores its matching history. Disconnected and bypassed
effects are excluded.

Particles use their current GPU positions, size, palette and emissive brightness,
without advancing the simulation. The still uses small emissive octahedra for
particle heads, not their raster trails or fluid volumes. The snapshot also
excludes 2D layers, compositing masks/blends, haze and native motion blur; normal
playback and video export are unchanged. There is no fixed scene triangle limit;
each particle head uses eight. Large scenes take longer and need more GPU memory.
The pinned MIT-licensed
`three-gpu-pathtracer` WebGPU backend is experimental; its dependencies and licenses
are bundled in `vendor/pathtracer.*`, with the reproducible vendor build in
`tools/pathtracer/` (`npm ci && npm run build` in that directory).

Scene settings has separate **DoF** and **Motion blur** toggles for live rendering.
Each highlighted toggle enables its effect without changing the camera's lens values.

## How it works

Every **layer** is a graph that ends in an **Output**. Layers stack in the preview,
each with its own opacity and blend mode (up to four).

New graphs start with **Merge → Output**. New visual generators join Merge
automatically; modifiers and controls do not. Full Merge nodes grow into another
Merge without replacing existing inputs. Using a generator as a Cloner or particle
source removes its automatic preview wire; explicit manual wires are preserved.
Normal merges render their 3D contributors together by depth, then composite 2D
overlays. Earlier 2D inputs and Background nodes can sit behind the 3D world.

- **Inputs** (what you bring in):
  - **Audio**: the project's sound. Its inspector has **Load file**, **Mic** and
    **System**; every Audio node hears that one source. Outputs: `audio` (the
    signal, for emitters and Audio EQ) and the numbers level, bass, mids, high
    and beat.
  - **Image**, **Video**, **Camera**: picture sources, not renderers. Each outputs an
    `image`, a `palette` (its four main colours), **brightness** and (Video, Camera)
    **motion**. Wire audio into one to warp it (Wave, Slices or Pulse). Wire its image
    into **WebGPU particles → emit** to spawn particles from its bright parts
    (coloured by the picture or the palette), into a Palette's colors, or into any
    image input. Projects from v10 and earlier convert automatically.
- **WebGPU particles → emit** takes anything visual: a picture, a waveform or
    emitter shape, or a **3D Object**. Particles move in 3D by default. Connecting
    a flat source, such as a waveform or image, keeps them in 2D. A 3D Object or
    Cloner wire samples the actual mesh surface, including
    animated poses, and launches along surface normals. **Surface spread** scatters
    launch directions; **Depth** sets the front-to-back spread of Fountain emission.
    Use **Scene settings → 3D camera** for Rotate, Tilt, Zoom and Focal length;
    dragging the preview moves the same camera for all 3D content. Gravity, Drag,
    Swirl, Attract and Turbulence work in 3D. **Scene settings → Ground** controls
    the shared floor, its height and size. Switch **Ground enabled** off to let
    particles fall through. Flat (2D) emitters keep their frame bounds.
    Without a wire, choose **Image** in **Emission** to upload a picture, or
    **Webcam** and **Start camera** to emit from a live feed. Both sources are
    flat. Uploaded images are kept with the project (see Save).
    **Fluid** is a 2D simulation: a connected 3D object supplies its rendered
    silhouette, not a volume or a collision surface.
    Choose **3D Fluid** for a volumetric flow instead. Connect a **3D Object**
    or **Cloner** to emit from its surface, or connect an image, waveform,
    or Camera to inject into a flat slice of the volume. Turn on **Collide**
    on any 3D Object to block the flow, including the emitter itself: fluid
    still starts at its surface. Fluid spreads in all directions unless
    you wire **Gravity** after it. The scene's square **Ground** blocks the flow
    at its configured height. **Container size** sets the size of the cube;
    **Resolution** sets the simulation detail (24–128 voxels per side, default 128). Lower
    Resolution to lighten the simulation, or lower Scene **Simulation quality**
    to render the preview at a lower pixel resolution. Wire a **Palette** after
    3D Fluid to color it by density. The 3D camera controls the view.
    In **Sound**, choose Bass, Mids, Highs, or Full range. **Intensity** controls
    how much the selected band drives emission; **Bass punch** adds beat accents.
    **Attack** and **Release** smooth the band response, and **Sound turbulence**
    and **Sound speed** add motion without changing the base Emission settings.
    A wired **Drive** input replaces the audio signal.
    **Look → Trails** follows the particles' recent path
    in 3D, so turning the camera does not leave ghost images. Set it to **0%**
    to disable trails, or raise it up to **1000%** for longer trails in 2D or 3D.
    Mesh emission uses the particle palette; image emission can keep picture colours.
    For a wired source, **Emitter size** at **100%** matches the source exactly.
    Set **Emission → Launch speed** to **0%** with a mesh source and choose
    **Release on: Sound**, **Object
    motion**, or **Sound + object motion** for a clear surface cloud: particles
    spawn even in silence, remain attached, then leave along the surface normal
    or inherit its movement. Samples stay attached to the same face/barycentric
    location as the mesh animates. Normal/Cloner emission samples current GPU
    instances, including sound/random effectors; Polygons uses the actual
    displaced/shrunk faces. A Material/Palette **shape → emit** branch keeps
    mesh emission instead of flattening it into a picture.
    Turn on **Emission → Surface flow** to move particles along the connected
    surface without launching.
    Flow follows animation and does not cross gaps between disconnected faces.
- **3D Object → Choose model** loads OBJ, FBX, USD (.usda, .usdc, .usdz), GLB or glTF.
  **3D Object** selects the mesh; **Rendering** changes how it is drawn without
  moving it. Turn on **Collide** on any 3D Object to bounce free 3D particles off
  its surface. Multiple colliders can be active at once. Positive **Gravity**
  pulls down; drag the 3D view to orbit in any direction.
    Polygons of any size are triangulated (concave ones too). USD reads the root layer's
    meshes, xform stacks, UVs, stage units and up axis; flatten files that reference
    others. Still models keep up to 500,000
    triangles (Normal and Point cloud draw them on the GPU); animated models are thinned
    to 40,000 faces because they are re-posed every frame. Animated FBX (e.g. Mixamo
    "With Skin") and GLB/glTF models (node, skinned and morph animation) play automatically, with **Animation speed** and
    a **Clip** picker; Cloners and particle emission follow the moving mesh. Export
    glTF as a single .glb (or with embedded buffers).
- **Imported PBR materials**: set a model's **Render: Normal**, then choose
    **Materials: Imported PBR** to keep its base-colour textures, metallic/roughness,
    normal maps, occlusion, emission and opaque/cutout/blended alpha. Material assignments,
    UV seams and authored normals survive animation and Cloning. **Palette** restores
    Audiograph's palette/material-node shading; line and point-cloud renders keep their
    existing stylized colours. GLB/glTF uses metallic/roughness materials and embedded
    PNG/JPEG/WebP/AVIF images, UV sets 0/1 and texture transforms. USD uses
    **UsdPreviewSurface**, **UsdUVTexture** and `primvars:st`, including inherited bindings,
    face subsets and UV transforms; package textures in **USDZ**. Standalone USDA/USDC
    supports material factors, but external images, composed layers, MaterialX,
    specular/glossiness and compressed GPU textures are not loaded. If PBR materials
    cannot be read, the object still loads with Palette shading and the inspector
    explains why. Textures are mipmapped and capped at 4096 px.
    Lights, shadows, camera, depth of field and motion blur still apply.
- **Scene settings → 3D camera → Depth of field / Focus** works on every 3D Object render, the
  Waveform (line) render included, and on 3D particles. Normal/Polygons/model
  point clouds and particles use a shared world-space focus plane: 50 is the
  scene origin, 0 nearer and 100 farther. Depth of field defaults to 0.
- **Shared 3D depth**: Normal/Polygons objects and 3D particles use the universal
  scene camera and intersect in depth, in Merge and across project layers. Front particles
  remain visible and particles behind opaque surfaces disappear; imported alpha
  masks leave holes and blended materials do not become solid blockers. Normal
  compositing orders colour by depth, independently of Merge input order. Other
  blend modes keep their chosen 2D blend while retaining particle occlusion.
  Stylized wire/point renders are not solid occluders; general
  image effects flatten their result rather than carrying stale 3D depth.
- **Scene settings → 3D camera → Lens → Focal length** (14–200 mm, full-frame; 28 mm is the classic
  view). The subject stays framed, so short lenses exaggerate depth and long lenses
  flatten it. In the Cloner it sets the real field of view; classic 3D modes scale
  their Perspective by the same ratio.
  - **Text**: plain letters (font, weight, colour; **Bounce** scales them with wired audio). It
    outputs an `image`, so it can feed effects, masks or **WebGPU particles → emit**.
  - **Gaussian Splat** (.ply / .splat, demo cloud by default).
- **Compositing**: the last section of every generator (and Tech Lines, Strange Attractor, the other Math / Tech waveforms, Template Morph) sets
  **Opacity** and **Blend** (Normal, Screen, Add, Multiply, Difference, Overlay). The blend
  travels with the picture through Palette, Post FX and other nodes: in a **Merge** it decides how
  that input sits over the earlier ones, and at the Output it blends the layer over the layers
  below (unless the layer's own blend is set to something other than Normal).
- **Masking**: every generator (waveforms, emitters, 3D Object, Cloner, Splat, Text, Image,
  Video, Camera, the EQ nodes) has a **mask** input that takes anything visual, and any
  generator can be the mask. **Mask by** Brightness (default; works on black backgrounds) or
  Alpha; **Invert mask** keeps the rest; **Mask feather** softens the edge. A masked waveform
  keeps its mask through deformers. The settings appear once a mask is wired.
  - **Data** inputs give 0–1 numbers for any knob, with live meters in the inspector:
    - **Computer**: cpu, core (busiest core), gpu, memory, fps, network, battery and
      activity (spikes whenever a reading changes). **Range: Auto** (default) stretches each
      value to its own recent low–high over the *Range window*, so small swings still sweep
      0–1; **Absolute** gives plain percentages. Without help the browser
      can only estimate (Compute Pressure / main-thread lag, render load, JS memory).
      For real values run the local helper `node pro/tools/computer-feed.mjs [port]`
      (no dependencies; macOS, Linux, Windows; listens on 127.0.0.1 only) and pick
      **Local helper**. Chrome / Edge only (allow local network access when Chrome asks); Safari blocks local connections.
    - **Clock**: second, minute, hour, day (phase of each), beat and pulse at a tempo.
    - **Mouse & keys**: x, y, speed, click, held, keys (typing rate), scroll.
    - **Live data**: the ISS orbit, space weather (NOAA), ocean swell and weather (Open-Meteo, for a city or your location), earthquakes (USGS) or Wikipedia edits. Every source gives the same smooth level, change, pulse (events: a quake, a wave crest, the ISS entering sunlight) and phase, plus a palette made from the data; wire it into a Palette's **colors** to let the data pick the colours. Glide smooths slow feeds; Auto range stretches small swings. Offline it keeps moving on a simulated stream.
    - **MIDI**: cc (with **Learn CC**), note, gate, pitch, bend (Chrome / Edge).
- **Waveforms**, grouped in the library: **Classic** (Linear, Circle, Concentric, Spiral, Sine),
  **Organic** (Phyllotaxis, Growth, Water, Scatter), **Math** (Strange Attractor, Fourier Epicycles,
  Polar Plot, Cellular Automaton, Fractal, Sacred, Math), **Tech** (Tech Lines, Oscilloscope, Radar
  Sweep, Graph) and **Media**: **Text EQ**, **Image EQ** and **Video EQ** draw
  your words, a picture or a video as audio-reactive lines (load the picture or video in the node). **Water** drops a stone
  on every beat (anywhere, or always in the centre) and the high frequencies add rain; see the
  rings as audio lines riding the crests (**Rings**), a grid of lines pushed by the water
  (**Field**) or a rippling side-on mesh (**Surface**). Wavelength, Speed, Fade, Rings and Rain
  shape the water. Water starts with short ticks (Height 10); Line style › Angle turns them and
  Outline echoes each ring (or each Surface row).
  **Tech Lines** draws a straight-line path (only 0°, 45° and 90° runs) with its pixel X / Y at
  every corner. How it hears the sound: every hit turns the line (a crosshair flashes on that
  corner) and loudness sets how fast it draws (**Speed from loudness**), so silence crawls and a
  busy track zig-zags. **Turn on** picks the hits (beats, or bass / mids / highs / level jumping
  past **Hit sensitivity**); **Turn chance** is how many hits turn it; the HUD **SIGNAL** meter
  shows what it is listening to. **Random turns** adds turns of its own; **Min run** keeps runs long.
  It never crosses itself; **Hug** makes turns run alongside earlier lines, so paths nest like insets.
  After **Turns per shape** (or when boxed in) it routes home and closes into a solid shape that
  stays; the next shape grows in the empty space (**Shape reach** limits how far one spreads,
  **Gap** keeps them apart). When **Fill until** of the area is covered, they all flash
  (**Flashes**), hold (**Hold**) and it starts over. It draws white (or **Color**): wire a Palette
  after it for colour.
  **Strange Attractor** flows thousands of points (**Particles**) through a chaotic 3D system
  (**System**: Lorenz, Aizawa, Thomas, Halvorsen, Dadras or Rössler, solved with RK4), each with a
  glowing tail (**Trail**) that stays sharp while the view spins. How it hears the sound: the
  **Morph from** band bends the system's parameters toward a wilder set (**Morph**; the HUD prints
  the live equations and values), loudness speeds the flow (**Flow from loudness**) and the spin
  (**Spin from loudness**), and every beat kicks the points outward (**Beat kick**) before the
  attractor pulls them back. **Vibrate** shakes every point off its route with the **Vibrate from**
  band (each its own direction and rate; the flow itself is untouched). The framing eases over a few
  seconds, so the picture never bobs. **Probes** follow single points with a crosshair and their x, y, z;
  **Tilt**, **Perspective** and **Size** frame it. It draws in greys (or shades of **Color**) by
  **Shade by** Speed or Depth, tails fading with age, so a Palette after it spreads its whole ramp over
  the attractor; **Glow** adds the tails up instead (dense parts burn to the top colour). **Resolution**
  (1–8×) takes that many tail samples per frame, so fast flows curve smoothly instead of in jagged steps.
  **Fourier Epicycles** chains spinning circles (**Circles**) whose tip draws a Fourier series of a
  **Shape** (star, heart, infinity, square, trefoil) or of the live spectrum / waveform. Loudness speeds
  the drawing (**Speed from loudness**), the **Wobble from** band swells the circles (**Wobble**) and hits
  jolt them (**Beat jolt**); the HUD lists the biggest terms and the tip's complex value.
  **Polar Plot** draws r(θ): a rose r = cos(kθ), the superformula, the butterfly curve, a limaçon or
  the spectrum wrapped round a circle, over a polar grid. The sound swells the radius (**Swell**) and
  bends k (**Morph**); **Echoes** repeat the curve as fading rings; the HUD prints the live equation.
  **Cellular Automaton** runs Conway's Life, Brian's Brain, HighLife or a scrolling 1D rule (**1D rule**:
  30, 90, 110…). Loudness speeds the generations, hits **Inject** fresh life and the spectrum
  **sprinkles** cells along the bottom; cells shade by age and dead ones leave a **Ghost**.
  **Oscilloscope** reads the waveform itself on a phosphor screen with graticule and readouts: **XY**
  plots the signal against a delayed copy, **Time** is a triggered trace and **Lissajous** follows the
  sound's pitch; **Persistence** sets the afterglow, **Gain** the scale.
  **Radar Sweep** paints the spectrum as returns around a sweeping beam (**Sweep**, faster with
  loudness; **Fade**), with **Contacts** drifting across the dial, labelled with bearing and range, that
  flare on hits. All five draw in shades of **Color**, so a Palette after them spreads its ramp.
  **Line style** (Tech Lines, Strange Attractor and all five above): Solid, Dashed, Long dash, Dotted or
  Dash-dot, running along each curve. **Cell shape** (Cellular Automaton) and **Returns as** (Radar)
  draw cells as Squares, Dots, Rings or Crosses.
- **3D**: **3D Object** — one node for every shape: Sphere, Cube, Torus, Cylinder,
  Cone, Icosphere, Pyramid, Frame, Knot, Tetrahedron, DNA, Terrain, **3D text** (your words
  extruded from the letters' outlines, smooth curves and crisp corners, with Font and Depth) and **3D model** (your
  imported OBJ, the built-in knot until you load one). **Render** is **Normal** (a
  solid, lit object with size, detail and stretch), **Waveform** (reactive
  lines), **Polygons** (filled faces in palette colours: each face hears its own
  band, brightens and moves out along its normal; Elevation, Noise, Gap and Edges
  shape it; animated models play) or, for a Model, **Point cloud** (framed like the other renders).
  Every model uses the camera in **Scene settings**. Dragging the preview rotates
  and tilts that camera, the wheel zooms it, and double-click resets it. Object
  **Transforms** on Objects and Cloners contains **Gizmo: Off / Move / Rotate / Scale**,
  aligned XYZ controls for each transform, Size and Uniform scale. Gizmo drags edit the
  object, not the camera, and undo as one change. All four renders use the same scale
  and world pose. Standalone objects are sound-neutral: connect a **Sound effector**
  to make them react. A model's colours come from the Palette:
  loud lines / faces take the top of the ramp; a point cloud uses Look › Colour.
  Normal-rendered Objects offer **Palette mapping** with UV, Front or Box projection,
  axis, tiling, offset and rotation. Imported PBR models must select **Materials: Palette**
  to use it. Every 3D Object has an `object` output:
  **Cloner** (layout, counts, spacing, steps, **Scale** (uniform and X / Y / Z, on top of the object's own size and stretch), rotation, variety) takes up to three and
  clones whatever is wired, imported Models included. **Effectors** (Sound, Field, Random, Links with width, glow and sound pulse) and **Look** (Material,
  Light). **Light** adds soft cast shadows, a light size for softer penumbras and highlights,
  and coloured bounce light. Ground and HDR/EXR lighting belong to Scene settings.
  New Cloners start entirely above the enabled Scene ground, with a Sound effector.
  Its single **Response** section controls Intensity, Attack, Release, Bass reaction,
  Beat burst, Dynamics, Spectrum tilt and Sound impulse. Overlapping Sensitivity,
  Energy, Bass punch and Bass release knobs are no longer shown; saved calibration
  still loads unchanged. **Transforms** contains Move XYZ, Rotate XYZ,
  Scale XYZ, Uniform scale and Grow from base. **Spectrum distribution** assigns
  frequency bands by clone order, distance, axis or randomly; Spread and Delay vary
  the response across clones. Cloner **Palette** chooses colour distribution across
  instances. Chain effectors and look nodes after the Cloner. Older Primitive, 3D Object and Waveform 3D nodes open as 3D Objects. Older cloner projects split
  into these nodes automatically.
- **Frame scene**: press **F**, or use **Scene settings → 3D camera → Frame scene**, to fit
  all rendered 3D objects and cloner instances, including moved rigid bodies. The ground
  does not affect framing. **Cmd+F** (Ctrl+F on Windows/Linux) toggles fullscreen;
  **Tab** opens node search, with **Shift+A** as a graph shortcut.
- **Viewport camera**: drag in the preview to orbit the whole 3D scene (right- or Shift-drag pans), or to move a 2D
  layer; the wheel, a trackpad pinch (Chrome, Edge, Safari) or a two-finger touch pinch zooms, and a double-click resets.
  Classic 3D renders (Waveform, Polygons) zoom natively, so lines stay sharp. The
  3D view is saved in Scene settings, not on individual layers. Camera movement
  starts **Static**; choose **Orbit**, **Pendulum**, **Dolly** or **Spiral**, with
  speed, range, height and audio influence where applicable. All paths loop;
  pause freezes movement and **Restart movement** resets its phase.
- **Emitters**: **Simple emitters** includes **Simple particles**;
  **WebGPU emitters** includes Particles, Fluid, 3D Fluid and Smoke. The original simulations use their own
  band envelopes and onset detector. Lower **Bass reaction** or **Audio contrast**
  to calm sustained motion; **Beat burst** controls emphasis on new hits separately.
  **Emission** holds the source and simulation settings, including Time scale,
  Pressure and Quality where available. **Look** changes only the rendered image.
  Visual inputs, waveforms and WebGPU emitters show the original's own options in the inspector
  (knobs and choice chips) plus audio response
  (Intensity, Bass punch, Bass release, Dynamics). They take `audio` and `drive`
  inputs and give a `shape` output.
  New 2D waveform nodes (including the starting Spiral) use **85% Intensity**,
  **65% Bass punch**, and **150 ms Bass release**. The lower overall gain leaves
  room for kicks; the shorter release lets the visual settle sooner between hits.
  Every renderer also carries its geometry in grouped, collapsible inspector
  sections: Lines, Transform (scale, rotation, offset, 3D tilt and rotate, zoom on
  loud). Spin lives in a Spin node (Forces) and symmetry in Symmetry and Mirror
  nodes (Deformers). Option knobs are grouped (Setup, Sound, Emission, Forces, Look,
  Quality, Form). Projects with the old Geometry nodes fold them into the renderer.
  A simulation's physics knobs are not on the simulation: they live in Forces
  nodes, offered as one-click shortcuts in its inspector.
- **Spin** (Forces) keeps any shape turning (negative = the other way) and sets
  its animation speed. **Symmetry** (Deformers) mirrors across X / Y or repeats
  3/4/6/8-fold with a gap; **Mirror** flips H / V and adds a reflection. Wire them
  after a renderer. Older projects move these renderer settings into the nodes.
- **Forces** (WebGPU simulations): Gravity (gravity, sand gravity, smoke
  buoyancy), Drag (drag, viscosity, friction), Swirl (swirl and emitter
  spin), Attract (centre pull), Wind and Vorticity. Wire one after a simulation; it shows only the knobs for that
  simulation and lists the others it works on. Defaults match the simulation, so
  adding one changes nothing until you turn it. Older projects move their physics
  knobs into Forces nodes automatically.
  Without a Palette node a renderer draws in grayscale.
- **Knobs** turn like the original's: drag around the knob (270° = full range,
  Shift for fine). The dot in the middle switches the knob to **Auto**: it drifts
  by itself around its value (saved with the project). Every Auto knob (Mapping ones too) takes its own
  random path, gliding to a new random target every 3–14 s, and starts a fresh one each time Auto is switched on.
- **Deformers**: **Symmetry** and **Mirror** (above), **Bend** (Twist, Bulge, Wave, Shear, Depth, Ripple, **Water ripples**:
  beats drop stones onto the shape and the travelling rings push it around, Webcam:
  camera brightness displaces the shape and can color it) and **Noise** (Jitter,
  Disorder, Randomize, Flow field for classic Particles, Turbulence for WebGPU
  Particles and Smoke).
- **Color**: Palette (tone ramp, simple ramp or solid, with the original's 14
  presets). Its colours live on the ramp itself: click the ramp to add a colour
  (2–8), click a stop to pick its colour, drag a stop off the ramp (or right-click)
  to remove it. The dot under each stop is **Auto**: that colour's hue slowly
  wanders on its own path. The box under it is that colour's **opacity** (type a %
  or drag it up/down), like the original's stops. **Opacity** makes the recoloured result see-through
  (Mix still blends it with the original colours). Hue shift (static or cycling) and
  Color correct (brightness, contrast, saturation, hue, invert). Palette and Hue
  shift take a shape *or* any image (a Merge, Post FX…), so
  they fit anywhere in a chain. Palette **Blend** Normal replaces the colors that
  came before; Multiply, Screen, Overlay, Soft/Hard light, Color, Hue,
  Saturation, Luminosity, Dodge, Burn, Add, Difference and Exclusion mix the
  palette's gradient map with them (**Mix** sets how much).
- **Line style & Outline** are groups on every waveform node (13 line styles; outline off by default). Line style is the first
  section, right under the mode menu, and also holds the line knobs (Line count, Height, Thickness, Vary height / thickness).
- **Reset node** (next to Duplicate and Delete in the inspector) returns a node's settings to their defaults; it keeps
  its mode, wires and loaded media (Undo brings the settings back).
- **Post FX**: Bloom, Blur, Lens, Kaleido, Trails, Fracture. These
  run the original GPU per-layer shaders.
  **Color adjust** (WebGL2, `color-grade.js`) is the full grading node: Exposure, Brightness,
  Contrast, Saturation, Vibrance, Hue, White balance (Temperature, Tint), Shadows/Highlights,
  Invert, Levels (input black/white, gamma, output black/white) and Mix. The older **Color
  correct** node in Color stays for existing projects.
  **LUT** applies a `.cube` look-up table (3D, or 1D curves) with an Amount slider. The file is
  parsed in the browser and stored in the node, so saved projects and shares keep the look.
  Both keep 3D depth, so a graded scene still joins the shared Z-depth, haze and lighting.
  **Liquid glass** (WebGL2, `glass.js`) floats merging metaballs of glass over the
  picture: each refracts and flips what is behind it, with chromatic fringes, a
  bright rim and highlight. Its knobs are split into Blobs, Glass, Tint (tint, amount,
  dim outside) and Sound (bass swell, beat pulse, wobble).
  **Glitch** breaks the picture up with slice shifts, RGB split, displaced blocks and stutter
  (repeating the last frame), driven by the sound: **Hits on** Beats / Bass / Highs / Loudness / Always,
  with Threshold, Decay and Speed; the **Look** fold mixes the four effects. Quiet passages stay clean.
  **Strobe** flashes on Beats (every 1, 2, 4 or 8), when Bass / Highs / Loudness cross the Threshold, or
  at a Steady rate; Style is Flash (any colour), Blackout or Invert, and Decay sets the fade.
  **Safe** (on by default) keeps it to 3 flashes a second, the photosensitivity guideline.
  **Motion blur** smears movement: **Shutter** averages the last **Samples** frames (**Tail fade**
  weights older ones less), **Smear** leaves a fading trail behind a crisp picture, and
  **Directional** (**Angle**), **Zoom** and **Spin** streak the frame itself. **Amount** sets how
  much; **React** (Beats / Bass / Loudness…) with **Sound** lets the music push it.
  **Melt** drips the bright parts down like hot wax (each column at its own pace) while the
  sound is up (React: Beats / Bass / Loudness / Always; Sound sets how much it depends on it) and
  heals when it calms; Threshold picks what melts, Length how long drips last.
  **Warp tunnel** is a depth motion blur: every pixel is smeared along a curving path toward a
  drifting vanishing point, with trails flying outward, like light streaks at warp speed.
  Intensity sets streak length, Curve how much the tunnel bends around, Swirl the spiral twist,
  Speed the flight speed and Trails how long streaks linger. Sound (React: Bass / Beats / Loudness /
  Always) stretches, bends and speeds it up; Centre drift wanders the vanishing point (or pin it
  with Centre X/Y). Autopilot uses it for words like *warp speed*, *hyperspace* or *wormhole*.
  **Zoom tunnel** zooms endlessly into recursive copies of the picture (Scale = size of each copy),
  pushed by Speed and Bass and kicked by beats, with Twist per copy; Key lets dark areas show the
  copies behind.
  **Shader** runs custom GLSL in Shadertoy style: `void mainImage(out vec4 fragColor, in vec2 fragCoord)`.
  `iChannel0` is the input picture (optional: without one it is a generator), `iChannel1` the
  sound (512×2: row y=0.25 spectrum, y=0.75 waveform), `iChannel2` the node's previous output
  (feedback; enabled when the code uses it). Also `iTime`, `iTimeDelta`, `iFrame`, `iResolution`,
  and `uBass`, `uMids`, `uHigh`, `uLevel`, `uBeat` (0–1). Up to four `uniform float name; // @knob min..max =default`
  lines become knobs (wireable). Examples: Sound rings, Wobble, Kaleidoscope, Plasma, Edge glow.
  Apply with ⌘/Ctrl+Enter; compile errors show under the code (with line numbers) and the picture
  passes through untouched.
  **Cutter** (Deformers) cuts any picture — shapes, video, images, a whole chain — into pieces and
  shuffles them like a puzzle with the music. *Cut*: Golden ratio (Fibonacci squares), Random shards,
  Grid, Columns, Rows, Mondrian, Triangles; Pieces and Seed vary it. *Moves on*: beat (every N),
  bass, highs, level or a steady rate; Re-cut every N hits flips to a new layout. *Pieces*: Shuffle
  swaps where pieces show (gliding over Glide ms), Scale pops, Move nudges, Flip / turn mirrors or turns.
  *Colour* recolours the hit pieces (or all): Hues, Duo (two colours), Black & white, Invert, Chromatic
  (RGB split) or Mix. Gap and Lines draw the seams. Presets: Golden, Puzzle, Random shards, Collage,
  Glitch, Pop art, Noir.
  All of these take an optional audio input (otherwise the project's audio). Older projects' Glitch
  deformers open as the Post FX.
  **Smooth** on Trails (with Feedback) and on the Feedback node fills the gaps
  between zoomed echoes so they read as one continuous smear instead of rings
  (default 100; lower it for a stepped, echo look).
  **Corner pin** does projection mapping: with it selected, drag the four
  corners on the preview (or drive them with any number).
- **Controls**: Value, LFO (sine, triangle, saw, square, random), Map range,
  Smooth (attack and release), Math, Random (per beat, at a rate, or when its
  `trigger` input rises above 0.5), and **Amplify**: a pass-through for any
  wire that multiplies a number, makes audio louder, boosts the sound driving a
  shape, or brightens an image.
- **Audio analysis**: Audio band (bass, mids, high, full) and Beat read an
  `audio` wire (or the project sound if unwired). **Audio EQ** (10 bands) sits
  in an audio wire and reshapes what follows it.
- **Composite**: Background (flat, vertical, radial), Blend, Output.
- **Lights** (Composite) is a second kind of output, for real LED lights. Wire any picture into
  it (the same one as Output, or another) and press **Connect lights**: Chrome or Edge sends it
  over USB, as Adalight frames, to a WLED controller (ESP32 boards sold with WLED, e.g. Gledopto
  or Athom, with a USB data port) or any ESP32/Arduino running `tools/audiograph-lights.ino`
  (FastLED, WS2812B strip). Set **LEDs** to the strip length and pick a **Layout**: a strip across
  the middle of the picture, around its edges (like a TV backlight) or one colour for the whole
  picture. Each LED takes the brightest pixels it covers. Brightness, Sound (pumps with the
  music), Smooth and Baud rate (match WLED's Sync settings) shape the result. The strip needs its
  own 5 V power supply; only the colours travel over USB.
- **AI** (needs the local AI bridge, see [`ai/README.md`](../ai/README.md)): **AI Model**
  (SD-Turbo, SDXL-Turbo, SD 1.5 + LCM; bridge address), **AI Prompt** (prompt, negative,
  a second prompt and an audio-drivable Mix between them, plus a Style preset such as Oil
  painting or Cyberpunk), **Prompt list** (one prompt per line, advancing every N beats or
  seconds in Loop / Ping-pong / Random order with a Morph crossfade; Index output),
  **ControlNet** (canny or depth) and **AI Render**, which restyles any picture live
  (Strength, Steps, Guidance, Seed, New seed per beat/bar, Size, Smooth, Mix, and Dream
  feedback with Zoom and Spin). One frame is in flight at a time; with no bridge running the
  picture passes through and the inspector shows the one-line setup command. On an
  M2 Max SD-Turbo at 512 px runs at about 7–9 fps (canny 5–6 fps).

Audio → Input, Waveform or Emitter → shape nodes → Post FX → Output. Audio wires are lime.
Shape nodes (amber wires) change *how it draws*. Post FX nodes (blue wires)
process the finished image.

## Using it

- **Guide** (?): starts with the credit (Made by Vladimir Petković,
  www.vladimirpetkovic.com) and explains the screen, nodes and wires, every library
  category, audio, driving knobs, layers, Mapping, Autopilot, saving and keys.
- **Transport** (under the preview): play/pause, record, export, snapshot and the audio
  source on the left, the live spectrum in the centre, **Detach** on the right.
- Buttons and selected states are grayscale; colour is kept for node categories
  (the inspector title takes its category colour) and wire types.
- **Quick build**: select a node, then click a library node. It is inserted right
  after the selection. Deleting a node heals the chain.
- **Node search**: press Tab, or Shift+A with the mouse over the graph, type (e.g. "fluid",
  "bloom"), and press Enter. The node drops at the cursor; over a wire, it is
  inserted into that wire.
- **Bypass** (⏻ on the node, or **B** for the selection): the node is switched off
  and its input passes straight through, like a pedal. A bypassed emitter draws
  nothing. Saved with the scene and undoable.
- **Preview** (◉ on the node, or **V**): the viewport shows just that node's
  picture, wherever it sits in the chain (even in a hidden layer). V again, Esc
  or "Show output" returns to the full composition.
- **Detach**: press and hold a node's title (or Alt-drag it) and pull it out. Its
  wires are removed and the chain heals.
- **Wedge**: drag an unconnected node (or a library item) onto a wire; the wire
  lights up, and on release the node is inserted between the two nodes. No need to
  aim: any wire passing under the dragged node's body (or within ~20 px of a library
  item or the node-search cursor) counts, and only wires whose ports fit light up.
- **Replace**: drop a library item onto a node, or drag a node already in the graph onto another, and it
  takes that node's place and keeps its wires (each on the matching port where it fits). The node is outlined
  only when it applies: never the Output, and only if the newcomer can keep at least one wire. One undo.
- **Drive any knob**: drag a number output (teal) onto a node and pick the knob.
  On an Emitter, the menu also lists that emitter's own options (e.g. Fluid
  viscosity), so audio or an LFO can drive them.
  An input of 0 keeps the knob value and 1 pushes it to the maximum. A node with a
  single knob connects directly.
- **Wires**: drag from an output dot to an input dot or to a node. Clicking an
  output and then an input also works. Click a wire to delete it. Wiring a node that
  feeds the Output into a fresh FX whose output is still unwired splices that FX in
  (A → Output becomes A → FX → Output); one undo puts it back.
- **Audio**: select an Audio node (or click the source name in the transport) to
  load a file, use the Mic, or **System** (desktop Chrome/Edge: share a screen or
  tab and enable "Share audio"). Files play through the speakers; mic and system
  input are analysed only. The **input menu** under the buttons picks (and remembers) the
  Mic's device. For one-click system audio install a loopback device (BlackHole or
  Loopback on Mac, VB-Cable or Stereo Mix on Windows): System then records it directly,
  with no screen-share picker. There is no default sound: until you pick one the
  visuals stay still and the Audio node glows with **Select your audio source**
  (the splash's **Start** selects it). `?demo` (used by the tests) feeds a silent
  synthetic beat instead. Wiring a
  number into an emitter's Drive replaces the music for that emitter.
- **Keys**: ⌘Z / ⇧⌘Z undo and redo, ⌘D duplicates, Delete removes, Space pauses,
  F frames the 3D scene, Cmd+F toggles fullscreen, Tab or Shift+A opens node search.
- **Templates**: **User templates** (Save → Save as template, kept in the browser) and the **Audiograph presets** (the originals plus saved scenes in `scenes.js`: **Cloned**, **Doppler**, **Cell**, **Eternity**, **Firepit**, **Fractal** and **Globe**; a saved scene replaces the original preset of the same name, and Sacred circle, Spiral planes and Organica are retired from the menu and the Template morph list but still load in old projects). The **×** next to a user template deletes it (after a confirm). All presets sit on plain black (no Background node).
- **Save**: Save scene writes an .ag file wherever you choose (⌘S); Save as template (⇧⌘S) adds a User template.
- **Media files** (images, videos, 3D models, splats, emitter images, mapping models) are kept in this
  browser's storage by content (`media-store.js`, IndexedDB), and the project records each one by key, so
  undo, templates and reopened scenes bring them back. A scene that uses files saves as an .ag bundle (a zip of
  `scene.ag` plus the files) that opens with everything on any computer. Share links don't carry files; a
  missing file shows a Relink button. Files no scene has used for 30 days are cleared.
- **Tips stay hidden**: node descriptions and help notes sit behind the **?** in
  the inspector header (and the graph toolbar); click it to show them. The choice is
  remembered.
- **Multi-select**: drag on empty graph space to box-select (Shift adds, ⌘A selects
  all, Shift/⌘-click toggles a node). Drag any selected node to move the group;
  ⌘C / ⌘X / ⌘V copy, cut and paste (at the pointer), Delete removes, ⌘D duplicates.
  Pan with Alt-drag, middle-drag or two fingers. **Save as custom node** keeps the
  selected group in a **Custom** library category at the bottom (stored in this
  browser); click it, or find it with Shift+A, to add the whole group.
- The **Camera** node shows a live thumbnail of your webcam in its inspector.
- **Media inputs** (Image, Video, OBJ, splat) have a single Choose button; a loaded
  file shows as a thumbnail (or its name) with × to remove it. Image, Video and Camera
  stay still until audio is wired into them.
- **Transport**: Play / pause (Space) also pauses the visuals; Stop stops the audio and
  freezes the picture. Fullscreen (F) sits next to Detach.
- **Port colours**: every port label and wire is tinted by its type (audio, shape,
  image, number, colors, 3D object).
- **Deformers on every shape**: renderers that ignore the classic deformers (WebGPU
  simulations, the Cloner, Growth, Fractal…) get Twist, Bulge, Wave, Shear, Depth,
  Ripple, Water ripples and Jitter as a GPU image warp, and Symmetry on the rendered picture.
- **Inspector sections** work like an accordion: the basics sit at the top, and
  opening a section (Lines, Outline, Sound…) closes the others. The open
  section is remembered per node type. Choice chips such as Growth's Type sit at the
  top; Growth starts as Coral.
- **Open/Save .ag scene files** (⌘O, ⌘S, ⇧⌘S Save As; drop an .ag on the window
  to open it). **Reset** starts over from the starting scene (Undo brings your scene back); the sound
  (file, mic or system audio) keeps playing and the Audio nodes keep their settings. On screens
  1440px and wider the whole UI is drawn 20% larger. **Templates**, **Random** and
  **Reset** sit on the graph bar; zoom (−, +, Fit) sits in the graph's bottom-right corner.
  **Random** cycles through scene families before repeating: mesh particles, lit cloners, attractors,
  oscilloscope cuts, resonant contours, fluid or smoke, and kinetic typography. Each roll varies the
  look, keeps the audio playing, and leaves an editable graph. Undo restores the previous scene.
  The **Scene settings** gear next to Reset opens the inspector with live camera knobs, output
  and export defaults, performance settings, and the canvas background.
  There is always one universal camera; camera nodes are no longer in the library.
  Older camera nodes migrate into Scene settings and their shape wires reconnect.
  Conflicting cameras produce an import notice identifying the chosen camera.
  Legacy node-based camera automation bindings need reassignment.
  Enable **Rigid body** on 3D Objects and Cloners for shared collisions across
  objects, cloner instances and layers. Collision bounds can be Auto, Box or
  Sphere; Gravity, Wind, Swirl, Drag, Turbulence and Field effectors add forces.
  **Collider body** makes an Object or Cloner a particle/fluid obstacle without enabling
  connected Forces. Cloner instances also separate and bounce when effectors move,
  rotate or scale them; their collision shapes follow random XYZ and uniform scaling.
  Gravity comes only from an attached **Gravity** node; Scene settings has no gravity.
  Its **Body gravity** pulls Cloners and 3D Objects downward when positive and upward
  when negative, even with Rigid body and Collider body off. Setting it to zero or
  removing the node stops acceleration while preserving existing motion.
  Forces still affect 3D Objects and Cloners with **Rigid body**
  enabled; Collider body alone does not enable forces. **Attract**
  has a target input for an Object or Cloner; without a target it attracts to the origin.
  New grid Cloners start just above the ground, almost touching it; explicit positions
  and saved scenes are preserved. **Ground** is enabled by default; choose Square or Circle, set colour, size and height,
  or hide it while keeping collisions. **Global lighting → Shadows** toggles native 3D cast shadows
  scene-wide, including shadow catchers on the shared ground. Ground colour is
  independent of object palettes.
  **Global lighting → Ambient occlusion** adds depth-aware contact and crease shading
  across the shared scene, with Strength and a world-space Radius. It runs at half
  resolution with depth-aware smoothing. **Depth haze** is Z-depth fog: 3D pixels blend
  toward a colour by camera distance (Strength, Start and End; defaults 3–20), and
  empty space takes full haze as the far distance. Both are off by
  default, allocate no resources while unused, and leave flat overlays unchanged.
  Import a Radiance **.hdr** or OpenEXR **.exr** environment under Global lighting to light
  native solid meshes and imported PBR materials. Intensity and rotation adjust its
  illumination; the environment is embedded in the saved scene. It does not replace
  the canvas background. Scene descriptions are behind its **?**.
  Tutorials include **3D Cloner & rigid bodies** and **Particles: Waterfall**.
  Opaque models occlude particles viewed through the same camera;
  transparent surfaces and cutouts still let particles show through.
  **Performance** can cap live FPS, override WebGPU simulation quality, or skip 3D lens effects
  without changing individual nodes. The FPS cap does not affect offline exports.
  In **Autopilot → Describe**, try “blue Aizawa attractor with soft motion blur,” “green oscilloscope
  with flowing fracture,” or “gold particles flow across the surface of a torus, no floor, no trails.”
  For free-flying particles, try “particles from a cube, bounce off the cube, release on sound and motion.”
  **Fit** arranges the active graph into compact left-to-right columns, packs
  disconnected nodes below the signal flow, and frames all nodes. Undo restores
  their former positions.
  The transport has icon buttons: **Play/Pause** (Space; Home rewinds), **Rec** (records the
  preview live with audio and shows elapsed time), **Export** (renders a sound file
  frame by frame to MP4), and **Snap** (saves a PNG).
  **Detach**, in the middle of the transport, opens the live picture in its own
  window for a projector or second display (double-click it for fullscreen).
- **Mapping** (the Studio | Mapping switch at the top) is projection mapping. The library
  becomes the mapping panel and the surfaces appear over the preview. Its colour-coded
  categories use the library colours: **Scene** (Mapping, Test card, Snap, the scene's
  layers with show/hide and the surfaces), **Surface**, **Animate** (3D objects), **Projection** and **Camera**.
  Only one section is open at a time, here and in the library: opening one folds the rest.
  - **+ Surface** opens a menu of flat layouts (Single screen, Cube, Span 2, Triptych,
    Corridor, Curved wall, Circle); the chosen layout is added next to the existing
    surfaces, up to 8 in total.
  - **+ 3D object** opens a menu of 3D layouts: **Load model…** (OBJ, FBX, USD, glTF)
    first, then the Cube, Sphere, Cylinder and Two walls primitives.
  - Drag a point to move it, drag inside a surface to move the whole surface, and
    use the arrow keys to nudge (Shift ×10). Delete removes the selected surface.
    **Snap** (on by default) pulls a dragged point or surface onto the frame corners
    and the points of other surfaces; hold Alt to drag freely.
  - **Warp**: Flat (4 corners, true perspective) or a curved grid of up to 5×5
    points for curved or uneven surfaces.
  - **Crop** chooses which part of the picture a surface shows. **Shows** can
    give a surface one layer of its own; a hidden layer still renders there.
  - Opacity, edge **Feather** (for overlapping projectors), Rectangle / Ellipse
    mask, Match crop, Full frame, Flatten and Flip.
  - **+ 3D object**: Cube, Sphere, Cylinder or Two walls; load OBJ, FBX, USD, GLB or
    self-contained glTF with UVs at full detail (up to 1,000,000 triangles) (planar fallback), Front projection or Box content.
    Normals are smoothed, so faceted models blend cleanly. **Box** content (the default for new
    objects, at 100% Box fade) has a Box fade (soft blend between the three planar projections), Tiling (mirrored repeat)
    and a Box transform (move, rotate, and scale X / Y / Z or uniform).
    **Transform** moves, rotates and scales the object about its centre (X / Y / Z
    or uniform). A **Gizmo** for either transform (Off / Move / Rotate / Scale;
    keys W, E, R, Q) draws coloured handles in the view: drag an arrow to move
    along an axis, a ring to turn about it, a square to stretch one axis, or the
    centre square to scale uniformly. The Box gizmo also outlines the box. Each
    drag is undoable and the knobs follow it. **Lattice**
    (2³, 3³ or 4³ points) bends it to match the real object — drag the yellow points
    in the view (each drag is undoable; Reset lattice straightens it).
    **Shading → Ambient occlusion** (Off by default) darkens creases, corners and
    the wall behind columns: a GPU position prepass, a 16-sample screen-space
    occlusion pass and a depth-aware 4×4 blur. Strength and Radius (% of the
    model size) shape it; it needs float render targets (EXT_color_buffer_float)
    and is skipped otherwise.
    Projection knobs (2D Crop; 3D Tiling, Box fade, Box move / rotate / scale)
    have **Auto**: the centre dot makes the knob drift around its value at draw
    time (the saved value stays put; the surface keeps an `auto` key list). Box scale
    Auto is locked uniform: all its scale knobs grow and shrink together by the same factor,
    so the picture never skews.
    Animated GLB/glTF models (skinned characters, node animation) play on the surface:
    **Animation** toggles Play / Rest pose, picks the clip and sets the speed.
    Flat/unlit WebGL2 rendering includes depth testing and double-sided faces.
    Orbit, Tilt, Distance, Roll, Pan X/Y (lens shift), Focal length (10–200 mm,
    36 mm sensor width), Model units and opacity align the projector. Drag orbits,
    Shift/right-drag pans; wheel zooms focal length, Shift-wheel changes distance.
    Wireframe is opt-in; the test card also draws mesh edges. Neither selection
    nor editing automatically adds lines to the clean projector output.
  - **Import camera…** reads binary FBX 7.x (including deflate arrays), ASCII FBX,
    USDA text and GLB/self-contained glTF perspective cameras. First camera/clip;
    parent transforms, animated translation/rotation/focal and aperture supported.
    Play/Hold, scrub Time, Speed and transport sync control the sampled track
    (up to 30 fps, capped at 2000 samples, stored in the project). Binary USDC/USDZ
    must be exported as USDA. Bake constraints, FBX pivots and inverse USD ops.
    FBX cm and USD stage units/up-axis convert to metres/Y-up; model and camera
    must use the same scene coordinates (OBJ assumes metres; use Model units
    for unit conversion and Object up for native Z-up OBJ files).
    Model geometry stays in memory, not JSON: reopen the named file when loading
    a project (**Relink model** appears on that surface); until then a primitive is a placeholder. Primitives and
    camera tracks require no external files. glTF mapping uses the rest pose.
  - **Animate** (3D objects) plays the picture across the mesh's faces, edges and shape with the music.
    The mesh never moves, so the projection always stays on the real object. **Displace** ripples the
    picture over the surface and shades it like relief (Ripple, Swell or Noise; follows Bass, Full or
    Highs). **Edges** lights the creases of the mesh in the picture's colour (Crease angle sets which
    edges count, so flat diagonals stay hidden) with Trace (dashes run along each edge), Pulse (flashes
    with the level) or Sweep (a band rises up the object), over a dimmable Fill. **Build** lights the
    faces up inside their outlines (bottom up, centre out or random) on a loop or with the loudness,
    with a brighter front. **Explode** breaks the picture into the faces on the beat, with the bass, or
    held: each face slides its picture, with dark seams between. **Flow** moves the picture up,
    sideways or diagonally, rotates it and scales it (pulsing on a loop or with the bass, beat or level). **Scan** moves a band of light up, across or through the object. **Shockwave**
    sends a ring over the surface from the bottom, top or side on the beat. **Flicker** flashes random
    faces. **Snake** crawls lit faces from neighbour to neighbour. **Outline** lights the silhouette as
    the projector sees it. **Curves** makes rounded, detailed parts glow. **Light** moves a light around
    the object's real shape. **Morph** warps the picture with a flowing noise field in object space
    (Liquid, Swirl or Melt), continuous across faces. **Echo** is a time delay across the object
    (like TouchDesigner's Time Machine): higher, nearer, outer or random parts show the picture
    from up to a second ago, so changes roll over the surface. **Reveal** keeps the object in the
    dark and reveals different parts on each beat (or each detected kick, every ½, 1 or 2 beats), with a
    glowing front: *Cells*, *Tiles*, *Bands* or *Organic* regions, or noise (*Clouds*, *Veins*,
    *Dissolve*, *Rings*). *Beat* reveals new parts and lets them fade, *Stack* adds parts through
    the bar and *Swap* cuts; Amount sets how much shows and Dark how dark the rest goes. **Impact**
    hits on drops (the song map's, a jump in loudness or Autopilot's), every 4 bars, every bar or on strong kicks:
    *Flash* bursts white and breaks off cell by cell, *Glitch* tears blocks, splits the colours and
    flips some dark or hue-shifted, *Slam* blacks the object out and snaps the cells back, and
    *Flash + Glitch* does both; Length sets the decay in beats. Highlights always use the picture's own colours.
    Effects stack (turn on any number), and **Combos** switches on a ready-made mix (Neon, Scanner,
    Assemble, Shatter, Living, Impact, Crawl, Fluid, Reveal, Ripple, All off). Every effect has an **Intensity** knob. Each effect's **Map** picks where it shows:
    *All*, *Depth* (the parts nearest the projector), *Sound* (bass at the bottom, highs at the top),
    *UV* (moving bands in the model's UV map), *Parts* (random separate meshes or regions of the model),
    *Random* (random faces), *Noise* (drifting noise blobs), *Levels* (floors light in a chase up
    the object on the beat), *Facades* (one side at a time, then the roof, every 2 beats) or *Mirror*
    (random pieces, the same on both halves), or a noise map for an uneven reveal: *Clouds*
    (drifting cloud islands the bass opens), *Veins* (thin ridged veins), *Dissolve* (grain that
    dissolves in and out over two beats) or *Rings* (rings rolling out from a point that jumps each bar). **Re-pick** sets when Parts and
    Random choose new pieces: Auto (each beat and every 3 s) or every 1, 2, 4 or 8 beats. Each effect's **Fade** eases it in and out
    when switched (about 0.8 s), smooths its music response and crossfades Parts, Random and
    Flicker instead of cutting. **Element** (Explode, Build, Flicker) sets what the picture breaks
    into, an opacity map laid in the object's own space so the mesh's triangles never show: *Cells*
    (organic shards), *Tiles* (panels across each face), *Bands* (floors up the object) or *Organic*
    (soft noise islands), all with soft edges. Random, Levels, Echo and Snake use the same
    object-space maps instead of faces (older Polygon / Edge / Vertex looks load as Cells / Tiles /
    Organic). Each effect
    is a card: its switch on top, then Element, Map, its own settings, Intensity and Fade. The
    **Mix** card holds Combos, Re-pick and **Autopilot**, a choreographer. It plays curated looks
    (Blueprint, Scan lines, Clouds, Contour, Floor by floor, Snake, Facade chase, Morph build, Stack
    floors, Veins, Rings, Levels, Impact, Shatter, Pulse floors, Facade storm, Beat reveal, Glitch
    storm, Vein burst, Mirror, Drift, Echo trace, Dissolve, Melt): one hero effect at
    full strength with quieter supports (**Layers** 1–4 caps them; Echo and Morph count extra). It
    picks looks to suit the song's section (*Intro*, *Build*, *Drop*, *Break*, read from the
    loudness against its recent peak), keeps each for a whole **Phrase** (4, 8 or 16 bars), steps one
    setting every 2 bars on a drop and every 4 otherwise, and never repeats one of its last four. It paces
    itself like a mapping show: intros and breaks crossfade over two bars, sit lower and follow the
    sound softly; builds crossfade over one bar and swell from about half to full strength across the
    phrase (Floor by floor rises with it and completes at the drop); drops crossfade in half a bar at
    full strength. When a drop lands it fires one bar of Impact (Flash + Glitch with cells cut in every
    half beat and a shockwave), then starts a drop look, which hits again every 4 bars (Flash, Glitch,
    Slam in turn), so flashes stay special.
    Each sound has one job: bass hits, highs flicker, mids colour the light, the beat sets the pace.
    Bars come from the **beat clock**: the tempo is read from the detected beats, **Tap** sets it by
    hand and **Resync** makes now bar 1. **Follow** picks the clock: *Song map* (the loaded track is
    analysed once for its tempo, sections and drops, drawn as a timeline; Autopilot changes look on
    each new section and lands Impact exactly on each drop), *Beats* (live beat detection) or
    *MIDI clock* (a DJ mixer or DAW's clock and Start). The card shows the look, section, bar and
    BPM, and what is playing. Autopilot also uses part tags (below).
  - **Cues** save the Animate effects and Post FX playing now (with Autopilot on, its current
    look), up to 9 per surface. Launch one by clicking it, with keys 1–9 or MIDI notes 36–44; it
    crossfades in, and with Autopilot on it holds for one phrase before Autopilot carries on.
  - **Tag parts** names the model's parts: pick Windows, Columns, Roof or Accent and click parts
    in the view (Erase clears one; tagged parts are tinted while tagging). Every Map then offers
    those tags, and Autopilot uses them: Facade looks play on Windows, Mirror on Accents and
    supporting edges trace Columns. Map **Camera** lights the object where the webcam sees movement.
  - **Calibrate** lines the projection up with the real object: pick 6 or more corners spread over
    the model, drag each dot to where that corner really is (watching the projector) and set
    Camera to *Solved*; the projector's position, lens and lens shift are solved from the pairs
    (Error shows the average miss in pixels).
  - **Shows › AI texture** paints a prompt as the surface's picture through the AI bridge
    (`ai/start.command`); **Evolve** repaints a variation on each song section and **Repaint**
    asks again. Effects, masks and Post FX run on top. Without the bridge a stand-in coloured
    from the prompt is shown.
    Effects are saved with the surface. Chip rows that don't fit split into even rows (7 → 4 + 3).
  - **Post FX** (3D objects) finish the picture on the mesh: **Brightness** and **Contrast**,
    **Kaleidoscope** (Segments, Spin; folds each surface's picture into mirrored segments) and
    **Trails** / **Feedback** (the last frame fades, or zooms and turns around the object, for
    tunnels and spirals). Their **Space** is Screen (the view) or Surface (run on the picture
    before it wraps the mesh, so trails flow along the surface). Everything is cut to the mesh outline, so it stays on the object. The
    panel's explanations are hidden; **?** shows them.
  - The **Test card** draws a numbered grid on every surface for alignment.
  - **Projectors** (Mapping › Output) splits the picture across 2–4 side-by-side projectors:
    Output opens one window per projector. **Overlap** is the shared width, across which the two
    fade into each other (edge blending); **Blend** is that fade's gamma.
  - **Remote** (Mapping › Scene) turns a phone into a controller: **Connect phone** shows a QR
    code; the phone (same Wi-Fi) opens `remote.html` and shows a code to paste back or scan with
    the webcam. It connects peer to peer (WebRTC), with no server. The remote has Master,
    Blackout, Autopilot, Next look, Tap tempo and the cues, plus **Describe the look**: type a
    description (or tap an example, or **Surprise me**) and the studio's Autopilot creates it and
    keeps playing. Without a mapped 3D surface, Autopilot and Next look drive the studio's
    Autopilot. **Open remote here** opens it in a window on this computer instead.
  - The handles are only drawn in the studio, so Detach sends the clean mapped
    picture to the projector. The mapping is saved with the project and kept when
    you switch templates.
- A **welcome screen** opens on startup. Its six sections jump straight in:
  Visualize (Studio), Presets (Templates), Auto-play (Autopilot), Project
  (Mapping), Export (video) and Share (link). Each section opens a short guide that
  highlights the real controls, coloured like that section; some end with an action
  (Choose a template, Export video, Create link). **Start** goes to the studio with the Audio node selected;
  **Tutorial** runs the full First Mile tutorial. Close it with × or Esc. Tick
  "Don't show at startup" to skip it; reopen it from the Guide (?) with
  **Welcome screen**, or add `?splash` to the URL. It is skipped for shared scene
  links. Behind the logo, full-HD muted clips (darkened towards the bottom by a gradient) recorded on black from templates (Doppler, Cell,
  Eternity, Fractal, Sacred geometry, Tree, Ripples; without Blur nodes, Cell with softer bloom;
  drawn at two-thirds size (Eternity full size) with an oval fade to black, centred on the logo's circle; `splash/*.mp4`)
  crossfade in a fresh random order each time. Add or replace clips there and in
  `SPLASH_CLIPS`. It is skipped with reduced motion.
- **Tutorial** (top right) lists every tutorial by name: First Mile, then the welcome screen's guides
  (Visualize, Presets, **Autopilot**, **Mapping**, Export, Share).
  Mapping (15 steps) covers surfaces, 3D objects, lining up the projector and
  calibration, projection, Animate effects and their Maps, Combos, the mapping
  Autopilot and its song map, cues, part tags, Post FX, multiple projectors,
  the phone remote and Detach; it adds a Cube if there is no 3D object (one Undo
  removes it) and turns on its Animate Autopilot. Autopilot (12 steps) covers
  Describe, what it understood, Prompt match, Write, the music bar, Changes,
  Layers, Switch on, Next and Hold, Preset Morph and mapping, and ends with
  Start Autopilot. Both play the test track if no sound is chosen.
- The **First Mile** is like the original's interactive
  tutorial: it first highlights each audio source (Load file, Mic and System) and
  explains it (if no source is chosen yet, a short looping test track, shown as
  “Test track (tutorial)”, plays so the preview moves; the tutorial waits for it
  to load before it starts), then builds a real scene step by step,
  starting from a straight Linear waveform (Audio → Waveform → Particles →
  Twist → Palette → Bloom → Trails → Output, an LFO driving a knob, a second
  layer), then highlights Templates, Mapping, Autopilot, recording and saving.
  It is offered once on the first visit (`?notour` skips that), Esc or Skip
  leaves it. When it ends the test track stops, the starting scene returns
  (Undo brings the tutorial scene back, Undo again your previous scene) and the
  Audio node is selected with Load file, Mic and System glowing, so you pick a
  real source. The test track drives the visuals from its live spectrum, like the
  original default track; your own files are read like the classic app.
  Its card always sits beside the highlighted control, never over it.
  The studio opens with a simple starting scene (Audio →
  Spiral waveform drawn as Pins → Palette in the Classic colours, its dark stop at 0% → Output),
  which Reset also returns to.
- **Random** (beside Templates) creates a new wired node graph with random
  emitters, colours, motion and effects. It stops Autopilot; Undo restores your scene.
- **Resolution** (beside fullscreen) sets the actual 16:9 output to 540p, 720p,
  1080p, 1440p or 4K, including snapshots, recordings and Detach. It is remembered
  in this browser and locked during recording. Higher resolutions use more GPU.
- **Export video** (the download arrow beside Rec) renders the song (or a stretch
  of it) frame by frame on a virtual clock and saves an MP4 (H.264 + AAC). Every
  frame makes it in at 720p, 1080p, 1440p or 4K and 30 or 60 fps, whatever the
  scene's weight; the sound analysis follows the song exactly. It needs WebCodecs
  (Chrome, Edge, Safari 17+) and a sound file; for mic or system audio use Rec.
- **MIDI** turns on MIDI learn: click a knob, switch or chip in the inspector (or
  a layer's Opacity / Visible, or Play, Rec or an action in the MIDI panel), then
  move a knob, fader or pad on your controller. Knobs follow CCs across their
  range; pads toggle switches, step through choices or fire actions (Play / pause,
  Blackout, Autopilot, Next scene, Random scene, Record). Alt-click or right-click
  unmaps; Esc or Done leaves learn mode. Knob mappings are saved in the scene;
  action mappings stay in this browser.
- **Share** makes a link that holds the whole scene (layers, nodes, settings,
  mapping, MIDI mappings), compressed into the address. Nothing is uploaded;
  media files and your sound are not included.
- The **Cube** mapping layout uses a folded cap so the image meets both side
  faces at their shared edges. Choose **Cube cap · wrap sides** under Warp to
  restore this on a surface, or **Flat · 4 corners** for ordinary corner pinning.
- **Preset Morph** (its own section of the Autopilot tab) blends the original Audiograph templates.
  Add a playlist, or leave it empty to use all templates; Play cycles it over
  Duration, Random chooses pairs, On Beat offers quarter-beat/full-beat glide
  or Snap, and Ping-pong reverses timer playback. Morph scrubs the sequence.
  Starting it stops generative Autopilot, and Undo restores your prior graph.
  Apply expands the current blend into editable nodes. Stacks exceeding the
  eight-renderer limit remain exactly editable through a Preset Morph node.
  Playlist and playback options are remembered, but playback never starts on reload.
  Templates with WebGPU simulations (Ripples, Ink) morph too: each simulation keeps running through the blend.
- **Autopilot** (third switch at the top) is the original Audiograph's Automation:
  - Turn it **On** and it listens for the song's sections (breakdown, groove,
    build-up, drop) and at each one slowly crossfades to a fitting variation,
    and otherwise every **Every** seconds (8–60, default 24). Changes take
    7–10 s, 2.5 s on a drop, and are at least 8 s apart. The status line shows
    the section, the level and the time to the next change.
  - **Switch on**: *Song* (sections and Every, default) or *Bass*, *Beat*, *Highs* or
    *Loudness*: it switches the look on each hit, a jump above the band's recent level
    (steady loud bass doesn't count). **Level** (default 40) sets how big a hit must be
    (not for Beat); **Gap** is the shortest time between switches (fades take about half).
  - **Changes**: *Colours* (your layers' palettes glide along a hue walk),
    *Mood* (also shape, spin and speed) or *Everything* (default). Everything
    runs its own stack of 1–3 layers (**Layers**: Auto/1/2/3): a main look
    plus lighter companions that share its palette, are finer and spin the
    other way. It replaces the project once (one undo step) with four
    *Autopilot* layers; each change warms the new look up out of sight in a
    free layer and crossfades to it, so it can rewire masks, controls and effects without starting
    new renderer engines. When a whole stack changes (drops, Next) the new looks roll in
    one layer at a time while the old ones keep playing, base first; the
    picture never freezes. The base always draws beneath its accents.
  - Everything is art-directed by **scenes**: curated pairings of a base, a
    lighter accent, post FX (bloom, kaleido, reflect, chromatic, vignette,
    grain, trails, fracture), a colour harmony (analogous, complementary,
    triad, split, mono) and an energy range: Halo, Orbit, Mandala, Liquid,
    Helix lab, Shatter, Tunnel, Constellation, Embers,
    Mirror garden, Prism, Tide, Harmonograph, Dunes, Skyline, Crystal, Garden and Landscape
    (Orbit, Helix lab, Prism, Shatter and Crystal use 3D). A scene holds through a section;
    its phrases swap the accent, then the base, so it evolves instead of
    jumping. Audio response, height and speed are capped (more on drops) to
    keep motion smooth. The scenes were tuned by rendering each one and
    scoring brightness, coverage, clipping, colour and flicker. The status
    line names the scene.
  - The **Curator** (`curator.js`) dresses every look with the rest of the node library, so
    Autopilot uses all of it: movement (wave, twist, bulge, ripple, water drops, depth, flow
    field, turbulence, and the simulations' own forces), texture (jitter, disorder, randomize,
    mirror), sparkles, one signature effect (kaleido, fracture, liquid glass, tunnel, melt,
    cutter, shader, echo, trails, perspective), a finish (lens, soft focus, grade, saturate,
    glow), hue drift and, only on build-ups and drops, a glitch or a safe flash every 4 beats.
    Each node has a cost and each section a budget (calm 2.2, groove 3, build 3.4, drop 4.2;
    supporting layers a third), so calm looks stay sparse and drops get more. Amounts sit in
    ranges taken from the templates, every audio drive is smoothed, the least recently used
    nodes come first, and nothing the scene's post FX already does is doubled. Cuts leave gaps
    without outlines; nothing shears or stretches the picture. A described effect is still
    honoured, eased toward the same ranges. The status line names what was added. If a look
    still blows out to white, its layers ease back to 55% until the next change.
  - The **Array** scene brings in the **Cloner**, rigged like the *Cloned* template: one or two
    primitives (drawn as solids) copied in a grid, ring, sphere, spiral, helix, scatter or
    network, lit by a Light, grown by a Sound effector and shaded by a Material. The Curator
    gives a cloner only the cloner effectors (Field, Random) and picture effects.
  - Particles follow the **Ripples** template's recipe: a ring that wraps, coloured by
    age through a palette whose darkest stop is clear (old particles fade out),
    gentle turbulence and no bloom; energy only nudges the flow (sometimes an orbit
    or rising embers). Embers pairs them with fine phyllotaxis or circle lines, and a
    description that asks only for particles often gets the same line accent.
  - **Describe** is optional: mood, colours, emitters, line style and motion
    (*"slow dreamy blue and gold spirals"*, *"ocean ink"*, *"neon particles,
    fast"*). The line under it shows what it read. Typing builds after a
    pause (Enter at once). Empty, it roams freely through the 2D and 3D
    emitters, solids and simulations (Autopilot leaves Smoke out and keeps
    3D camera angles gentle; smoky words give fluid). **Prompt match** (default 85%) sets how
    closely it sticks to your words.
  - Descriptions also wire **drivers and masks**, not just static settings:
    *“breathing slowly”* uses a sine LFO for size, *“wobbling”* bends the shape,
    *“strobing on the beat”* drives a safe strobe and glow, *“glitchy highs”*
    gates digital glitches, *“tunnel on bass”* pushes zoom, and *“slowly shifting
    colours”* moves hue. *“Random jumps”* samples random motion on beats;
    *“follows the clock”*, mouse, computer activity and live data can drive
    knobs too. *“Masked by text "FLOW"”*, *“inside a circle”* and *“revealed
    by the waveform”* make real masks. The readout names each understood
    driver. Empty descriptions explore energy-matched masks, 1–3 drivers and
    layered post FX; lower Prompt match allows more adventurous combinations. Each look keeps a
    cost budget (Bloom, Trails, Blur, Kaleido and similar post FX count most), so heavy effects
    don't pile up and Autopilot stays smooth.
  - Colours come out as rich gradients: a single colour becomes a dark-to-light ramp that travels
    a little around the colour wheel, and several colours are ordered from dark to light. Cameras
    and tilts stay near eye level (at most about 25°), and Auto drift on angle knobs sways at most
    ±25°. When a look comes out washed out (blown-out white or pale, colourless frames), Autopilot
    recolours it with a richer gradient over a couple of seconds.
  - **Write** lets Autopilot write its own descriptions at each change;
    typing takes over again. **Next** changes now; **Hold** keeps the look.
  - Every change to what is drawn (Autopilot, templates, adding or deleting
    nodes, wires or layers) dissolves from the last frame; new engines start
    behind it, so there is no flash.
- **Panels**: drag the borders between the library, preview, graph and
  properties to resize them. Drag a border nearly closed or double-click it to
  hide that panel, and double-click again to bring it back. The layout is saved in this browser.

## Engine

Each Input or Emitter node that draws loads the trusted same-origin regular app into an isolated frame.
Pro drives the app's own live render loop (`liveAnimLoop`) one frame at a time;
with a loaded song it runs the app's file loop (`animLoop`) on the decoded song instead,
so each line is a slice of the whole song scaled by the current loudness, exactly as
in the regular app (also in video export).
It replaces the app's analyser with a synthetic one that Pro fills from the real
audio (or silence), the test demo beat or a Drive value. Everything the original applies when
compositing (symmetry, flip, mirror, spin, particles, per-layer Post FX) therefore
renders exactly as in Audiograph. Post FX nodes call the original's
`applyLayerFx` on any image. If there are no emitters, a helper engine runs them.

Projects are versioned and validated. Emitter options accept only numeric values
under safe IDs. Code and expressions are never imported. Version 1 and 2
projects are migrated automatically (old Emitter nodes become the matching Input
or Emitter node, and a camera-sourced Video becomes a Camera node). Media files (audio, image, video, OBJ, .ply/.splat) are
not saved in projects.

## Limits

- Output is fixed at 960×540, with Low simulation quality.
- When the computer can't keep up, Mapping renders the 3D projection at 85%, 70% or 55% size
  and scales it up, returning to full size once it catches up. Video export always uses full size.
- Share links grow with the scene; very long ones (lots of custom code) may not
  survive chat apps or email, so send an .ag file instead.
- Each project allows four drawing nodes (Inputs other than Audio, and
  Emitters), four layers and 60 nodes per layer.
- Not included: morphing between presets (use the original Audiograph).

## Tests

```sh
node tests/pro.cjs
```

This uses `tests/node_modules/playwright` and the installed Google Chrome. It
covers:
- native WebGPU output and the emitter option knobs and presets
- click-to-insert and chain healing
- wire dragging and the port menu
- deformers changing pixels
- Post FX without an emitter, and Corner pin warping
- the library layout (Inputs first), Audio node sources, Audio EQ in a wire,
  Camera input and its numbers
- v1/v2 migration and rejection of unsafe imports
- every template, layers, save/restore, and 390px overflow

**Graph navigation**: two-finger trackpad scroll pans in any direction, pinch (or
⌘-scroll) zooms; a mouse wheel zooms, Shift + wheel pans sideways.
