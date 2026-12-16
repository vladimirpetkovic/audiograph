import asyncio
import json
import struct
import time
import unittest
from types import SimpleNamespace

import numpy as np
from websockets.asyncio.client import connect
from websockets.asyncio.server import serve
from websockets.exceptions import ConnectionClosed, InvalidStatus

import bridge


def decode(data):
    size = struct.unpack_from("<I", data)[0]
    assert size % 4 == 0
    header = json.loads(data[4:4 + size])
    start = 4 + size
    count = header["width"] * header["height"]
    depth = np.frombuffer(data, dtype="<f4", count=count, offset=start)
    mask = data[start + count * 4:start + count * 5] if header["mask"] else b""
    return header, depth, mask


class FramesTest(unittest.TestCase):
    def test_record3d_copies_scales_and_filters_confidence(self):
        depth = np.array([[1, 2, np.nan], [3, 4, -1]], dtype=np.float32)
        confidence = np.array([[0, 1, 2], [2, 0, 2]], dtype=np.uint8)
        sdk = SimpleNamespace(
            get_depth_frame=lambda: depth,
            get_rgb_frame=lambda: np.zeros((4, 12, 3), dtype=np.uint8),
            get_confidence_frame=lambda: confidence,
            get_intrinsic_mat=lambda: SimpleNamespace(fx=80, fy=60, tx=6, ty=2),
            get_device_type=lambda: 1)
        frame = bridge.record3d_frame(sdk, 10)
        depth[:] = 99
        self.assertEqual(frame.intrinsics, (20, 30, 1.5, 1))
        np.testing.assert_array_equal(frame.depth, [[0, 2, 0], [3, 0, 0]])
        self.assertIsNone(frame.mask)
        header, decoded, mask = decode(bridge.encode(frame, now=10.05))
        self.assertEqual(header["source"], "record3d")
        self.assertFalse(header["mask"])
        self.assertAlmostEqual(header["ageMs"], 50)
        self.assertEqual(mask, b"")
        np.testing.assert_array_equal(decoded, [0, 2, 0, 3, 0, 0])

    def test_confidence_absent_or_bad_shape(self):
        sdk = SimpleNamespace(
            get_depth_frame=lambda: np.ones((2, 3)),
            get_rgb_frame=lambda: np.zeros((2, 3, 3)),
            get_intrinsic_mat=lambda: SimpleNamespace(fx=1, fy=1, tx=0, ty=0),
            get_device_type=lambda: 1,
            get_confidence_frame=lambda: np.empty((0, 0)))
        self.assertEqual(bridge.record3d_frame(sdk, 0).depth.sum(), 6)
        sdk.get_confidence_frame = lambda: np.ones((1, 1))
        with self.assertRaises(ValueError):
            bridge.record3d_frame(sdk, 0)

    def test_truedepth_unmirrors_and_adjusts_principal_point(self):
        rgb = np.arange(18, dtype=np.uint8).reshape(2, 3, 3)
        sdk = SimpleNamespace(
            get_depth_frame=lambda: np.array([[1., 2., 3.], [4., 5., 6.]]),
            get_rgb_frame=lambda: rgb,
            get_confidence_frame=lambda: np.array([[0, 1, 2], [2, 1, 0]]),
            get_intrinsic_mat=lambda: SimpleNamespace(fx=2, fy=2, tx=0.25, ty=0),
            get_device_type=lambda: 0)
        frame = bridge.record3d_frame(sdk, 0)
        np.testing.assert_array_equal(frame.depth, [[3, 2, 0], [0, 5, 4]])
        self.assertEqual(frame.intrinsics, (2, 2, 1.75, 0))
        np.testing.assert_array_equal(frame.rgb, rgb[:, ::-1])

    def test_rgb_is_bounded_and_owned(self):
        rgb = np.zeros((1440, 1920, 3), dtype=np.uint8)
        rgb[:, :, 0] = np.arange(1920, dtype=np.uint16) % 256
        sdk = SimpleNamespace(
            get_depth_frame=lambda: np.ones((240, 320)),
            get_rgb_frame=lambda: rgb,
            get_confidence_frame=lambda: np.empty((0, 0)),
            get_intrinsic_mat=lambda: SimpleNamespace(fx=1000, fy=1000, tx=960, ty=720),
            get_device_type=lambda: 1)
        frame = bridge.record3d_frame(sdk, 0)
        self.assertEqual(frame.rgb.shape, (720, 960, 3))
        self.assertEqual(frame.rgb[3, 5, 0], rgb[7, 11, 0])
        rgb[:] = 0
        self.assertEqual(frame.rgb[3, 5, 0], 11)
        header, _, _ = decode(bridge.encode(frame, now=0, include_rgb=True))
        self.assertEqual(header["rgb"], {"width": 960, "height": 720})

    def test_native_detail_and_legacy_decimation_preserve_intrinsics(self):
        depth = np.arange(480 * 640, dtype=np.float32).reshape(480, 640) + 1
        sdk = SimpleNamespace(
            get_depth_frame=lambda: depth,
            get_rgb_frame=lambda: np.zeros((480, 640, 3), dtype=np.uint8),
            get_confidence_frame=lambda: np.full((480, 640), 2, dtype=np.uint8),
            get_intrinsic_mat=lambda: SimpleNamespace(fx=500, fy=400, tx=320, ty=240),
            get_device_type=lambda: 1)
        frame = bridge.record3d_frame(sdk, 0)
        self.assertEqual(frame.depth.shape, (480, 640))
        self.assertEqual(frame.intrinsics, (500, 400, 320, 240))
        header, decoded, _ = decode(bridge.encode(frame, now=0))
        self.assertEqual((header["width"], header["height"]), (320, 240))
        self.assertEqual((header["fx"], header["fy"], header["cx"], header["cy"]), (250, 200, 160, 120))
        self.assertEqual(decoded.reshape(240, 320)[3, 5], depth[6, 10])
        header, decoded, _ = decode(bridge.encode(frame, now=0, detail=True))
        self.assertEqual((header["width"], header["height"]), (640, 480))
        np.testing.assert_array_equal(decoded.reshape(480, 640), depth)
        sdk.get_depth_frame = lambda: np.empty((0, 0), dtype=np.float32)
        with self.assertRaises(bridge.EmptyFrame):
            bridge.record3d_frame(sdk, 0)

    def test_origins(self):
        for origin in (None, "http://localhost:3000", "https://127.0.0.1:8080",
                       "http://[::1]:7862", "https://vladimirpetkovic.github.io",
                       "https://vladimirpetkovic.com", "https://www.vladimirpetkovic.com"):
            self.assertTrue(bridge.allowed_origin(origin), origin)
        for origin in ("null", "https://localhost.evil.test", "http://vladimirpetkovic.com",
                       "https://vladimirpetkovic.com.evil.test",
                       "https://vladimirpetkovic.com:444", "https://x@localhost",
                       "https://vladimirpetkovic.com/path", "http://localhost:bad"):
            self.assertFalse(bridge.allowed_origin(origin), origin)

    def test_device_reconnect_and_ignore_old_callbacks(self):
        sessions = []

        class FakeStream:
            @staticmethod
            def get_connected_devices():
                return [object()]

            def __init__(self):
                sessions.append(self)

            def connect(self, device):
                self.on_new_frame()
                return True

            def disconnect(self):
                self.on_stream_stopped()

            def get_depth_frame(self):
                return np.ones((2, 2))

            def get_rgb_frame(self):
                return np.zeros((2, 2, 3))

            def get_confidence_frame(self):
                return np.empty((0, 0))

            def get_intrinsic_mat(self):
                return SimpleNamespace(fx=1, fy=1, tx=0, ty=0)

            def get_device_type(self):
                return 1

        latest = bridge.Latest()
        provider = bridge.Record3D(latest, FakeStream)
        provider.start()
        try:
            deadline = time.monotonic() + 4
            while not sessions and time.monotonic() < deadline:
                time.sleep(0.01)
            self.assertTrue(sessions)
            while latest.get()[0] is None and time.monotonic() < deadline:
                time.sleep(0.01)
            self.assertEqual(latest.get()[0].sequence, 1)
            sessions[0].on_stream_stopped()
            while len(sessions) < 2 and time.monotonic() < deadline:
                time.sleep(0.01)
            self.assertEqual(len(sessions), 2)
            while latest.get()[0] is None and time.monotonic() < deadline:
                time.sleep(0.01)
            self.assertEqual(latest.get()[0].sequence, 2)
            sessions[0].on_new_frame()
            sessions[0].on_stream_stopped()
            self.assertEqual(latest.get()[0].sequence, 2)
        finally:
            provider.stop()


class WebsocketTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.latest = bridge.Latest()
        self.bridge = bridge.Bridge(self.latest)
        self.server = await serve(self.bridge.handle, "127.0.0.1", 0,
                                  process_request=self.bridge.handshake,
                                  max_size=bridge.MAX_CONTROL_BYTES, max_queue=1)
        self.url = f"ws://127.0.0.1:{self.server.sockets[0].getsockname()[1]}"

    async def asyncTearDown(self):
        self.server.close()
        await self.server.wait_closed()

    async def test_synthetic_pull_and_status(self):
        provider = bridge.Synthetic(self.latest)
        provider.start()
        try:
            async with connect(self.url + "/depth", origin="http://localhost:1234") as ws:
                await ws.send('{"type":"next"}')
                first, depth, mask = decode(await ws.recv())
                self.assertEqual(first["source"], "synthetic")
                self.assertTrue(first["mask"])
                self.assertEqual(len(mask), len(depth))
                self.assertEqual(set(mask), {0, 255})
                self.assertEqual(set(depth), {1.5, 3})
                await ws.send('{"type":"next"}')
                second, _, _ = decode(await ws.recv())
                self.assertGreater(second["sequence"], first["sequence"])
                provider.stop()
                self.latest.set_status("No USB device found; retrying", clear=True)
                await ws.send('{"type":"next"}')
                started = time.monotonic()
                self.assertEqual(json.loads(await ws.recv())["message"], "No USB device found; retrying")
                self.assertLess(time.monotonic() - started, 1.2)
        finally:
            provider.stop()

    async def test_rgb_negotiation_preserves_depth_only_clients(self):
        rgb = np.arange(72, dtype=np.uint8).reshape(4, 6, 3)
        mask = np.ones((2, 3), dtype=np.uint8)
        self.latest.publish(bridge.Frame("record3d", np.ones((2, 3), dtype=np.float32),
                                         (1, 1, 0, 0), time.monotonic(), mask=mask, rgb=rgb))
        async with connect(self.url + "/depth") as legacy, connect(self.url + "/depth") as camera:
            await legacy.send('{"type":"next"}')
            old_data = await legacy.recv()
            old_header, _, old_mask = decode(old_data)
            self.assertNotIn("rgb", old_header)
            self.assertEqual(old_mask, mask.tobytes())
            await camera.send('{"type":"next","rgb":true}')
            data = await camera.recv()
            header, _, decoded_mask = decode(data)
            self.assertEqual(header["rgb"], {"width": 6, "height": 4})
            self.assertEqual(decoded_mask, mask.tobytes())
            self.assertEqual(data[-rgb.size:], rgb.tobytes())

    async def test_detail_negotiation_keeps_legacy_frames_small(self):
        depth = np.ones((480, 640), dtype=np.float32)
        mask = np.zeros_like(depth, dtype=np.uint8)
        mask[:, 100:200] = 255
        self.latest.publish(bridge.Frame("record3d", depth, (500, 400, 320, 240),
                                         time.monotonic(), mask=mask))
        async with connect(self.url + "/depth") as legacy, connect(self.url + "/depth", max_size=8388608) as mesh:
            await legacy.send('{"type":"next"}')
            header, _, legacy_mask = decode(await legacy.recv())
            self.assertEqual((header["width"], header["height"]), (320, 240))
            self.assertEqual(legacy_mask, mask[::2, ::2].tobytes())
            await mesh.send('{"type":"next","detail":true}')
            header, native, native_mask = decode(await mesh.recv())
            self.assertEqual((header["width"], header["height"]), (640, 480))
            self.assertEqual(header["fx"], 500)
            self.assertEqual(native.size, depth.size)
            self.assertEqual(native_mask, mask.tobytes())

    async def test_reject_origin_path_and_invalid_control(self):
        for url, origin in ((self.url + "/depth", "https://evil.test"),
                            (self.url + "/wrong", "http://localhost")):
            with self.assertRaises(InvalidStatus):
                async with connect(url, origin=origin):
                    pass
        async with connect(self.url + "/depth") as ws:
            await ws.send('{"type":"other"}')
            with self.assertRaises(ConnectionClosed) as error:
                await ws.recv()
            self.assertEqual(error.exception.rcvd.code, 1008)
        async with connect(self.url + "/depth") as ws:
            await ws.send('{"type":"next","rgb":"yes"}')
            with self.assertRaises(ConnectionClosed) as error:
                await ws.recv()
            self.assertEqual(error.exception.rcvd.code, 1008)
        async with connect(self.url + "/depth") as ws:
            await ws.send('{"type":"next","detail":"yes"}')
            with self.assertRaises(ConnectionClosed) as error:
                await ws.recv()
            self.assertEqual(error.exception.rcvd.code, 1008)
        async with connect(self.url + "/depth") as ws:
            await ws.send("x" * (bridge.MAX_CONTROL_BYTES + 1))
            with self.assertRaises(ConnectionClosed) as error:
                await ws.recv()
            self.assertEqual(error.exception.rcvd.code, 1009)

    async def test_old_frames_discarded(self):
        self.latest.publish(bridge.Frame("synthetic", np.ones((2, 2), dtype=np.float32),
                                         (1, 1, 0, 0), time.monotonic() - 3))
        async with connect(self.url + "/depth") as ws:
            await ws.send('{"type":"next"}')
            self.assertEqual(json.loads(await ws.recv())["type"], "status")

    async def test_client_limit(self):
        clients = []
        try:
            for _ in range(bridge.MAX_CLIENTS):
                clients.append(await connect(self.url + "/depth"))
            with self.assertRaises(InvalidStatus):
                await connect(self.url + "/depth")
        finally:
            await asyncio.gather(*(client.close() for client in clients))


if __name__ == "__main__":
    unittest.main()
