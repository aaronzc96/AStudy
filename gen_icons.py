"""
生成 PNG 图标（纯标准库）
图标设计：绿色圆环
"""
import zlib
import struct
import os
import math

ICON_DIR = os.path.join(os.path.dirname(__file__), 'icons')


def write_png(path, width, height, pixels):
    """pixels: list of (r,g,b,a) tuples, length = width*height"""
    def chunk(name, data):
        return (struct.pack('>I', len(data)) + name + data +
                struct.pack('>I', zlib.crc32(name + data) & 0xffffffff))

    raw = b''
    for y in range(height):
        raw += b'\x00'  # filter byte
        for x in range(width):
            r, g, b, a = pixels[y * width + x]
            raw += struct.pack('BBBB', r, g, b, a)

    png = b'\x89PNG\r\n\x1a\n'
    png += chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress(raw, 9))
    png += chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(png)


def draw_icon(size):
    """绿色圆环"""
    green = (125, 185, 168)   # #7db9a8

    pixels = []
    cx = (size - 1) / 2
    cy = (size - 1) / 2
    outer_r = size * 0.5 - 0.5   # 外圆半径
    ring_w = max(1.0, size * 0.14)  # 环宽（随尺寸缩放，最小 1 像素）
    inner_r = outer_r - ring_w

    for y in range(size):
        for x in range(size):
            r, g, b, a = 0, 0, 0, 0
            dx = x - cx
            dy = y - cy
            d = math.sqrt(dx * dx + dy * dy)
            if d <= outer_r and d >= inner_r:
                r, g, b = green
                a = 255
            pixels.append((r, g, b, a))
    return pixels


def main():
    os.makedirs(ICON_DIR, exist_ok=True)
    for size in [16, 48, 128]:
        print(f'生成 icon{size}.png ...')
        pixels = draw_icon(size)
        write_png(os.path.join(ICON_DIR, f'icon{size}.png'), size, size, pixels)
    print('完成！图标位于 icons/ 目录')


if __name__ == '__main__':
    main()
