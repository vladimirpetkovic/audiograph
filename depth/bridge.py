#!/usr/bin/env python3
"""Local pull-based depth bridge."""

import argparse
import asyncio
from dataclasses import dataclass
import json
import math
import struct
import threading
import time
from urllib.parse import urlsplit

import numpy as np
from websockets.asyncio.server import serve
from websockets.exceptions import ConnectionClosed

HOST, PORT, PATH = "127.0.0.1", 7862, "/depth"
MAX_DIMENSION = 1024
MAX_PIXELS = 262144
MAX_DETAIL_PIXELS = 1048576
MAX_CLIENTS = 4
MAX_FRAME_AGE = 1.0
MAX_CONTROL_BYTES = 1024
MAX_SOURCE_DIMENSION = 8192
MAX_RGB_DIMENSION = 960


@dataclass(frozen=True)
class Frame:
    source: str
    depth: np.ndarray
    intrinsics: tuple
    arrived: float
    sequence: int = 0
    mask: np.ndarray | None = None
    rgb: np.ndarray | None = None


def validate_dimensions(width, height, detail=False):
    if not (2 <= width <= MAX_DIMENSION and 2 <= height <= MAX_DIMENSION
            and width * height <= (MAX_DETAIL_PIXELS if detail else MAX_PIXELS)):
        raise ValueError(f"depth dimensions {width}x{height} out of bounds")


class EmptyFrame(ValueError):
    pass


def decimation(width, height, detail=False):
    """Smallest integer stride that fits a valid source frame in the stream bounds."""
    if not (2 <= width <= MAX_SOURCE_DIMENSION and 2 <= height <= MAX_SOURCE_DIMENSION):
        raise ValueError(f"depth dimensions {width}x{height} out of bounds")
    step = 1
    while True:
        w, h = -(-width // step), -(-height // step)
        if w <= MAX_DIMENSION and h <= MAX_DIMENSION and w * h <= (MAX_DETAIL_PIXELS if detail else MAX_PIXELS):
            return step
        step += 1


def scale_intrinsics(coeffs, rgb_shape, depth_shape):
    """Record3D publishes RGB intrinsics; scale pixel coordinates to depth."""
    rh, rw = rgb_shape[:2]
    dh, dw = depth_shape
    if not (0 < rw <= 8192 and 0 < rh <= 8192):
        raise ValueError("RGB dimensions out of bounds")
    values = (coeffs.fx * dw / rw, coeffs.fy * dh / rh,
              coeffs.tx * dw / rw, coeffs.ty * dh / rh)
    if not all(math.isfinite(x) for x in values) or values[0] <= 0 or values[1] <= 0:
        raise ValueError("invalid camera intrinsics")
    return tuple(float(x) for x in values)


def record3d_frame(session, arrived):
    # Called on the SDK callback thread, while all accessors refer to this frame.
    depth = np.array(session.get_depth_frame(), dtype=np.float32, copy=True)
    if depth.ndim != 2:
        raise ValueError("invalid depth frame")
    if depth.size == 0:
        raise EmptyFrame("waiting for Record3D depth data")
    h, w = depth.shape
    step = decimation(w, h, detail=True)
    rgb = session.get_rgb_frame()  # SDK exposes RGB dimensions only via this copy.
    if rgb.ndim != 3 or rgb.shape[2] != 3:
        raise ValueError("invalid RGB frame")
    if rgb.size == 0:
        raise EmptyFrame("waiting for Record3D RGB intrinsics")
    intrinsics = scale_intrinsics(session.get_intrinsic_mat(), rgb.shape, depth.shape)
    confidence = np.array(session.get_confidence_frame(), copy=True)
    valid = np.isfinite(depth) & (depth > 0)
    if confidence.size:
        if confidence.shape != depth.shape:
            raise ValueError("confidence dimensions do not match depth")
        valid &= confidence >= 1
    depth[~valid] = 0
    if session.get_device_type() == 0:  # SDK demo unmirrors TrueDepth.
        depth = np.ascontiguousarray(depth[:, ::-1])
        rgb = rgb[:, ::-1]
        fx, fy, cx, cy = intrinsics
        intrinsics = (fx, fy, w - 1 - cx, cy)
    fx, fy, cx, cy = intrinsics
    if not (0.01 <= fx <= 100000 and 0.01 <= fy <= 100000 and
            -w <= cx <= 2 * w and -h <= cy <= 2 * h):
        raise ValueError("camera intrinsics out of bounds")
    if step > 1:
        # Nearest-sample decimation preserves metric depth; sample i is source pixel i*step.
        depth = np.ascontiguousarray(depth[::step, ::step])
        intrinsics = (fx / step, fy / step, cx / step, cy / step)
    rh, rw = rgb.shape[:2]
    if min(rh, rw) < 2:
        raise ValueError("RGB dimensions out of bounds")
    scale = max(1, max(rh, rw) / MAX_RGB_DIMENSION)
    oh, ow = max(2, int(rh / scale)), max(2, int(rw / scale))
    # Preserve normalized RGB/depth coordinates, including their pixel centers.
    ys = np.floor((np.arange(oh) + 0.5) * rh / oh).astype(int)
    xs = np.floor((np.arange(ow) + 0.5) * rw / ow).astype(int)
    color = np.asarray(rgb[ys[:, None], xs[None, :]], dtype=np.uint8)
    return Frame("record3d", depth, intrinsics, arrived, rgb=color)


class Latest:
    def __init__(self):
        self.lock = threading.Lock()
        self.frame = None
        self.sequence = 0
        self.status = "Waiting for frames"

    def publish(self, frame):
        with self.lock:
            self.sequence += 1
            self.frame = Frame(frame.source, frame.depth, frame.intrinsics,
                               frame.arrived, self.sequence, frame.mask, frame.rgb)
            self.status = "Waiting for new frames"

    def set_status(self, message, clear=False):
        with self.lock:
            self.status = message
            if clear:
                self.frame = None

    def get(self):
        with self.lock:
            return self.frame, self.status


class Synthetic:
    def __init__(self, latest):
        self.latest = latest
        self.stop_event = threading.Event()
        self.thread = threading.Thread(target=self.run, daemon=True)

    def start(self):
        self.thread.start()

    def stop(self):
        self.stop_event.set()
        self.thread.join(timeout=2)

    def run(self):
        width, height = 160, 120
        y, x = np.mgrid[:height, :width]
        start = time.monotonic()
        while not self.stop_event.is_set():
            arrived = time.monotonic()
            center = 80 + 20 * math.sin((arrived - start) * 1.2)
            torso = ((x - center) / 30) ** 2 + ((y - 72) / 44) ** 2 < 1
            head = ((x - center) / 14) ** 2 + ((y - 24) / 16) ** 2 < 1
            person = torso | head
            depth = np.full((height, width), 3.0, dtype=np.float32)
            depth[person] = 1.5
            mask = np.where(person, 255, 0).astype(np.uint8)
            self.latest.publish(Frame("synthetic", depth, (145., 145., 80., 60.),
                                      arrived, mask=mask))
            self.stop_event.wait(1 / 20)


class Record3D:
    # The upstream SDK's detached receive thread may outlive disconnect().
    # Retain sessions until process exit so that thread never references freed memory.
    sessions = []

    def __init__(self, latest, stream_class=None):
        self.latest = latest
        self.stream_class = stream_class
        self.stop_event = threading.Event()
        self.thread = threading.Thread(target=self.run, daemon=True)

    def start(self):
        self.thread.start()

    def stop(self):
        self.stop_event.set()
        self.thread.join(timeout=3)

    def run(self):
        try:
            if self.stream_class is None:
                from record3d import Record3DStream
                self.stream_class = Record3DStream
        except Exception as exc:
            self.latest.set_status(f"Record3D SDK unavailable: {exc}", clear=True)
            return

        while not self.stop_event.is_set():
            session = None
            stopped = threading.Event()
            try:
                devices = self.stream_class.get_connected_devices()
                if not devices:
                    self.latest.set_status("No USB device found; retrying", clear=True)
                else:
                    session = self.stream_class()
                    callback_lock = threading.Lock()

                    def on_frame(session=session, stopped=stopped, lock=callback_lock):
                        arrived = time.monotonic()
                        if stopped.is_set() or self.stop_event.is_set():
                            return
                        try:
                            frame = record3d_frame(session, arrived)
                            with lock:
                                if not stopped.is_set() and not self.stop_event.is_set():
                                    self.latest.publish(frame)
                        except EmptyFrame as exc:
                            with lock:
                                if not stopped.is_set() and not self.stop_event.is_set():
                                    self.latest.set_status(f"Connected; {exc}")
                        except Exception as exc:
                            with lock:
                                if not stopped.is_set() and not self.stop_event.is_set():
                                    self.latest.set_status(f"Invalid Record3D frame: {exc}", clear=True)

                    def on_stopped(stopped=stopped, lock=callback_lock):
                        with lock:
                            if not stopped.is_set():
                                stopped.set()
                                self.latest.set_status("Record3D stream stopped; reconnecting", clear=True)

                    session.on_new_frame = on_frame
                    session.on_stream_stopped = on_stopped
                    self.latest.set_status("Connecting to Record3D", clear=True)
                    if not session.connect(devices[0]):
                        self.latest.set_status("Record3D connection failed; retrying", clear=True)
                    else:
                        self.sessions.append(session)
                        self.latest.set_status("Connected; waiting for Record3D frames")
                        while not stopped.wait(0.25) and not self.stop_event.is_set():
                            pass
            except Exception as exc:
                self.latest.set_status(f"Record3D error: {exc}; retrying", clear=True)
            finally:
                if session is not None:
                    with callback_lock:
                        stopped.set()
                    try:
                        session.disconnect()
                    except Exception as exc:
                        self.latest.set_status(f"Record3D disconnect error: {exc}", clear=True)
            self.stop_event.wait(2)


def encode(frame, now=None, include_rgb=False, detail=False):
    h, w = frame.depth.shape
    validate_dimensions(w, h, detail=True)
    if frame.mask is not None and frame.mask.shape != (h, w):
        raise ValueError("mask dimensions do not match depth")
    step = decimation(w, h, detail=detail)
    if step > 1:
        frame = Frame(frame.source, frame.depth[::step, ::step],
                      tuple(v / step for v in frame.intrinsics), frame.arrived,
                      frame.sequence, None if frame.mask is None else frame.mask[::step, ::step], frame.rgb)
        h, w = frame.depth.shape
    header = dict(version=1, source=frame.source, width=w, height=h,
                  fx=frame.intrinsics[0], fy=frame.intrinsics[1],
                  cx=frame.intrinsics[2], cy=frame.intrinsics[3],
                  sequence=frame.sequence,
                  ageMs=max(0, ((time.monotonic() if now is None else now) - frame.arrived) * 1000),
                  mask=frame.mask is not None)
    if include_rgb and frame.rgb is not None:
        if (frame.rgb.ndim != 3 or frame.rgb.shape[2] != 3
                or not all(2 <= d <= MAX_RGB_DIMENSION for d in frame.rgb.shape[:2])):
            raise ValueError("RGB dimensions out of bounds")
        header["rgb"] = dict(width=frame.rgb.shape[1], height=frame.rgb.shape[0])
    raw = json.dumps(header, separators=(",", ":"), allow_nan=False).encode("utf-8")
    raw += b" " * (-len(raw) % 4)
    payload = struct.pack("<I", len(raw)) + raw
    payload += np.asarray(frame.depth, dtype="<f4", order="C").tobytes()
    if frame.mask is not None:
        if frame.mask.shape != (h, w):
            raise ValueError("mask dimensions do not match depth")
        payload += np.asarray(frame.mask, dtype=np.uint8, order="C").tobytes()
    if "rgb" in header:
        payload += np.asarray(frame.rgb, dtype=np.uint8, order="C").tobytes()
    return payload


def allowed_origin(origin):
    if origin is None:
        return True  # Non-browser clients have no Origin header.
    try:
        parts = urlsplit(origin)
        if parts.path or parts.query or parts.fragment or parts.username or parts.password:
            return False
        host, port = parts.hostname, parts.port
        if host in ("localhost", "127.0.0.1", "::1"):
            return parts.scheme in ("http", "https")
        return (parts.scheme == "https" and port in (None, 443) and
                host in ("vladimirpetkovic.github.io", "vladimirpetkovic.com",
                         "www.vladimirpetkovic.com"))
    except ValueError:
        return False


class Bridge:
    def __init__(self, latest):
        self.latest = latest
        self.clients = 0

    def handshake(self, connection, request):
        if request.path != PATH:
            return connection.respond(404, "Not found\n")
        origins = request.headers.get_all("Origin")
        if len(origins) > 1 or not allowed_origin(origins[0] if origins else None):
            return connection.respond(403, "Origin not allowed\n")
        if self.clients >= MAX_CLIENTS:
            return connection.respond(503, "Too many clients\n")

    async def handle(self, websocket):
        # Recheck after handshake: concurrent handshakes can have passed the limit.
        if self.clients >= MAX_CLIENTS:
            await websocket.close(1013, "Too many clients")
            return
        self.clients += 1
        last_sequence = 0
        try:
            async for message in websocket:
                if not isinstance(message, str):
                    await websocket.close(1003, "Expected JSON text")
                    return
                try:
                    request = json.loads(message)
                except (ValueError, RecursionError):
                    await websocket.close(1007, "Invalid JSON")
                    return
                if (not isinstance(request, dict) or request.get("type") != "next"
                        or not set(request).issubset({"type", "rgb", "detail"})
                        or not isinstance(request.get("rgb", False), bool)
                        or not isinstance(request.get("detail", False), bool)):
                    await websocket.close(1008, "Expected next request")
                    return
                deadline = time.monotonic() + 1
                while True:
                    frame, status = self.latest.get()
                    now = time.monotonic()
                    if (frame is not None and frame.sequence > last_sequence
                            and now - frame.arrived <= MAX_FRAME_AGE):
                        await websocket.send(encode(frame, now, include_rgb=request.get("rgb", False),
                                                    detail=request.get("detail", False)))
                        last_sequence = frame.sequence
                        break
                    if now >= deadline:
                        await websocket.send(json.dumps({"type": "status", "message": status}))
                        break
                    await asyncio.sleep(min(0.02, deadline - now))
        except ConnectionClosed:
            pass
        finally:
            self.clients -= 1


async def run(source):
    latest = Latest()
    provider = Synthetic(latest) if source == "synthetic" else Record3D(latest)
    bridge = Bridge(latest)
    async with serve(bridge.handle, HOST, PORT, process_request=bridge.handshake,
                     max_size=MAX_CONTROL_BYTES, max_queue=1, write_limit=65536):
        provider.start()
        print(f"Depth bridge: ws://{HOST}:{PORT}{PATH} ({source})", flush=True)
        try:
            await asyncio.Future()
        finally:
            provider.stop()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--synthetic", action="store_true", help="use synthetic scene instead of USB")
    args = parser.parse_args()
    try:
        asyncio.run(run("synthetic" if args.synthetic else "record3d"))
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
