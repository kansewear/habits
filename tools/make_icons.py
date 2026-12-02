"""Рисует PNG-иконки приложения без сторонних библиотек: python tools/make_icons.py"""
import math, struct, zlib, pathlib

OUT = pathlib.Path(__file__).resolve().parent.parent / "icons"
A, B = (124, 108, 255), (255, 107, 139)  # фиолетовый -> розовый

def seg(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - ax - t * dx, py - ay - t * dy)

def render(S):
    rows = []
    for y in range(S):
        row = bytearray([0])
        for x in range(S):
            u, v = (x + .5) / S, (y + .5) / S
            t = (u * .6 + v * .4)
            col = [A[i] + (B[i] - A[i]) * t for i in range(3)]
            # мягкое свечение сверху
            glow = max(0, .25 - math.hypot(u - .3, v - .2)) * 1.2
            col = [c + (255 - c) * glow for c in col]
            d = min(seg(u, v, .30, .53, .44, .67), seg(u, v, .44, .67, .72, .37))
            a = max(0, min(1, (.062 - d) * S + .5))
            ring = abs(math.hypot(u - .5, v - .52) - .34)
            a = max(a, max(0, min(1, (.022 - ring) * S + .5)) * .35)
            row += bytes(int(c + (255 - c) * a) for c in col)
        rows.append(bytes(row))
    raw = b"".join(rows)
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xffffffff)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", S, S, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))

for s in (180, 192, 512):
    (OUT / f"icon-{s}.png").write_bytes(render(s))
    print("ok", s)
