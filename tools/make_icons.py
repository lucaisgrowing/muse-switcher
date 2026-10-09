#!/usr/bin/env python3
"""生成扩展图标（纯 stdlib，无需 PIL）。圆角方块 + 白色 M。"""
import os
import struct
import zlib

BG = (91, 75, 255)
FG = (255, 255, 255)
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "icons")

# 8x8 位图里画一个 M，放大到任意尺寸
M = [
    "        ",
    " X    X ",
    " XX  XX ",
    " X XX X ",
    " X XX X ",
    " X    X ",
    " X    X ",
    "        ",
]


def rounded(x, y, size, radius):
    """判断像素是否在圆角方块内。"""
    for cx, cy in ((radius, radius), (size - 1 - radius, radius),
                   (radius, size - 1 - radius), (size - 1 - radius, size - 1 - radius)):
        in_x = x < radius if cx == radius else x > size - 1 - radius
        in_y = y < radius if cy == radius else y > size - 1 - radius
        if in_x and in_y:
            return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2
    return True


def render(size):
    radius = max(2, size // 5)
    rows = []
    for y in range(size):
        row = bytearray([0])  # filter type 0
        for x in range(size):
            if not rounded(x, y, size, radius):
                row += bytes((0, 0, 0, 0))
                continue
            mx = x * 8 // size
            my = y * 8 // size
            colour = FG if M[my][mx] == "X" else BG
            row += bytes(colour) + b"\xff"
        rows.append(bytes(row))
    return b"".join(rows)


def chunk(tag, data):
    return (struct.pack(">I", len(data)) + tag + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF))


def write_png(path, size):
    header = struct.pack(">2I5B", size, size, 8, 6, 0, 0, 0)
    png = (b"\x89PNG\r\n\x1a\n"
           + chunk(b"IHDR", header)
           + chunk(b"IDAT", zlib.compress(render(size), 9))
           + chunk(b"IEND", b""))
    with open(path, "wb") as fh:
        fh.write(png)


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for s in (16, 32, 48, 128):
        write_png(os.path.join(OUT, f"icon{s}.png"), s)
        print(f"icons/icon{s}.png")
