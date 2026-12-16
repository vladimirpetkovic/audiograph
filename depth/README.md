# Local depth bridge

On macOS, use Python 3 and double-click `start.command`, or run:

```sh
cd sourcecode/web/depth
./start.command                 # Record3D over USB
./start.command --synthetic     # moving synthetic torso, no device required
```

The launcher installs dependencies **only** into `depth/.venv`. Record3D 1.4.1
and CMake are installed only for USB mode; the native build may require a
compatible Python and a C++ toolchain already available on the machine. Set `PYTHON`
before the first run to select Python, and remove `.venv` to change it.
On this Mac the Python 3.14/Apple Command Line Tools build succeeded using the
SDK's libc++ headers. The launcher obtains the SDK with `xcrun` and adds that
header directory automatically; a functioning Apple compiler and macOS SDK
must already be installed and selected (`xcode-select -p`, `xcrun --show-sdk-path`).
Connect and trust the iPhone, open Record3D 1.10 or later, enable **USB Streaming
mode** in Settings and press record. No device, connection failures and stopped
streams produce status messages and are retried. The bridge never falls back
silently to synthetic data. Stop with Ctrl-C or close the terminal.

Run tests after launching once in synthetic mode:

```sh
.venv/bin/python -m unittest -v test_bridge
```

For the separate Pro browser fixture test (from `sourcecode/web/depth`):

```sh
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install --prefix .browser-deps --no-save --no-package-lock playwright ws
NODE_PATH="$PWD/.browser-deps/node_modules" node ../tests/depth.cjs
```

This uses installed Google Chrome at `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`;
set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to another Chromium executable if needed.
The test starts and stops its own HTTP/WebSocket fixture; it does not exercise
the Python bridge or USB device. Remove `.browser-deps` when finished.

## Audiograph live depth

1. Start the bridge, then in Chrome open **Mapping → Scene → + Live Depth**.
   Select that surface, open its **Surface** controls, and select **Connect**.
   Approve the site's local-network access prompt. If
   previously denied, allow local-network access in site settings and reconnect.
   If the depth preview looks mirrored, use **Flip view**; projector output is unchanged.
2. New surfaces use **Mapping → 3D mesh**: visuals are textured onto temporary
   triangles reconstructed from the current depth frame, then reprojected into
   the calibrated projector. Select **View → Mesh**, drag to orbit and scroll to
   zoom; **Reset 3D view** restores and refits the inspection camera. Its framing
   stays stable when depth samples flicker; newly visible geometry can expand
   the view without repeatedly zooming back in. Scale, X, Y and Rotate
   place the visual on the mesh. Inspection does not move the physical projector
   or change its calibration. Existing saved surfaces retain **Mask** mode;
   select **3D mesh** to switch from clipping flat projector imagery.
   This is live, single-view visible geometry, not an accumulated whole-room scan.
   Keep the phone fixed; geometry hidden from its camera is not reconstructed.
   Select a depth range, or clear the area, select **Capture room**, and use
   **Empty-room subtraction**. For the synthetic scene, a far limit of 2.8 m
   excludes the simulated room at 3 m.
   **Softness · px** fades the valid side of geometry edges and holes (default
   2 px; set 0 for hard edges). It works in Mesh and Mask projection without
   blurring artwork or filling unknown geometry. Missing depth, real occlusion
   and sharp depth discontinuities can still leave gaps; softness does not
   reconstruct those surfaces.
3. Keep the phone and projector fixed. Select **Calibrate** to open the projector
   output and enlarged **Camera** view. Move the output window onto the projector
   display and double-click it for fullscreen. **Show output** brings it forward
   or reopens it; calibration pauses if the output closes or Blackout is on.
   Allow browser pop-ups if prompted. Put a matte target in the projected cross, then click that
   cross in the camera picture. Take samples at three or more distances.
   **Flip view** changes only the preview; clicks remain aligned with depth.
   If calibration fails, all nine pairs are retained. Redo the suggested point,
   or select a numbered point to replace it; **Back** removes the last sample.
   Providers without RGB use the **Depth** view. This supports one projector only.
4. Select **Projection On**; the projector output opened during calibration is reused.
   Projection and mesh inspection request depth without RGB; the camera stream
   runs at up to 10 Hz for calibration or a non-projecting Camera preview.
   A frame 500 ms or older blanks only its own depth surface.

Saved calibrations do not save the room snapshot or automatically connect the
bridge. Connect and recapture the empty room each session. Offline export
rejects enabled live depth; use live recording instead. Actual physical
alignment and sensor-to-projector latency have not been verified.

## Protocol

Connect to `ws://127.0.0.1:7862/depth`. Browser origins are restricted to
localhost/loopback HTTP(S), `https://vladimirpetkovic.github.io`,
`https://vladimirpetkovic.com` and `https://www.vladimirpetkovic.com`.
Origin-less non-browser clients are allowed. The local service has no
authentication; any permitted origin or local process can access it.
At most four clients are accepted. Send `{"type":"next"}` and wait for exactly
one response before sending another. A request returns the newest unseen,
at-most-one-second-old frame, or after at most one second a text message
`{"type":"status","message":"..."}`; poll again after either response.
To request the aligned camera preview, send `{"type":"next","rgb":true}` instead.
Depth-only requests retain their original packet layout.
The optional boolean `detail:true` preserves native depth up to 1024 pixels
per dimension and 1,048,576 pixels in total; omitted or false retains the
legacy 262,144-pixel limit through nearest-sample decimation and scaled
intrinsics. RGB and detail may be requested together. Update/restart the bridge
for full mesh detail; older bridges continue at legacy detail after negotiation.

Binary messages consist of a little-endian uint32 **padded** UTF-8 JSON byte
length, the JSON padded with ASCII spaces to a 4-byte boundary, then `width*height`
little-endian float32 depths in metres, row-major. If `mask` is true, exactly
`width*height` row-major uint8 values (0 or 255) follow. When requested and available,
the header also contains `rgb:{"width":W,"height":H}` and the mask/depth is followed
by exactly `W*H*3` row-major uint8 RGB bytes. RGB dimensions are at most 960 each.
The camera image shares normalized image coordinates with depth; it may have
a higher resolution. RGB stays local to the bridge and browser.
Clients requesting native depth and RGB should allow binary messages up to 8 MiB.
JSON fields are `version` (1), `source` (`record3d` or `synthetic`), `width`,
`height`, `fx`, `fy`, `cx`, `cy`, `sequence`, `ageMs`, and `mask`. `ageMs` is
elapsed time since the SDK callback arrived (or synthetic generation). It is a
callback-to-send age, not true sensor-to-projector latency; subsequent
transport adds further delay. Sequences increase across reconnects; intermediate
frames are discarded.

Depth zero means invalid. Record3D confidence values below 1 invalidate depth;
confidence is **not** a person mask, so Record3D frames have `mask:false`.
Synthetic frames include a simulated person mask. Coordinates are x right,
y down, z forward: `x=(u-cx)*z/fx`, `y=(v-cy)*z/fy`. The SDK returns
intrinsics for RGB, so they are scaled independently by depth/RGB width and
height. As in the SDK demo, TrueDepth images are horizontally unmirrored; the
principal point is reflected to match. LiDAR depth is not flipped.

The SDK API and RGB-intrinsics contract were checked against
[demo-main.py](https://github.com/marek-simonik/record3d/blob/master/demo-main.py)
and the upstream bindings/header. Physical calibration alignment and total
sensor-to-projector latency still need hardware verification.
