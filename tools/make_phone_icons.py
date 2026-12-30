"""Draw the phone app's icons: Raya's lamp, lit, on the dark wall.

    python tools/make_phone_icons.py
"""
import os
from pathlib import Path

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PyQt6.QtCore import QByteArray, QRectF, Qt              # noqa: E402
from PyQt6.QtGui import QColor, QGuiApplication, QImage, QPainter      # noqa: E402
from PyQt6.QtSvg import QSvgRenderer                         # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "dashboard" / "static" / "img"
LAMP = b"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>
<linearGradient id="s" x1="0" x2="1"><stop offset="0" stop-color="#BFB398"/><stop offset=".3" stop-color="#FBF4E2"/><stop offset=".62" stop-color="#E9DEC5"/><stop offset="1" stop-color="#A89C80"/></linearGradient>
<linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFC978" stop-opacity=".95"/><stop offset="1" stop-color="#E08E35" stop-opacity="0"/></linearGradient></defs>
<path d="M210 292 60 560H452L302 292z" fill="url(#b)"/>
<path d="M256-80V130" stroke="#05080A" stroke-width="10"/>
<ellipse cx="256" cy="291" rx="58" ry="20" fill="#FFF6DF"/>
<path d="M212 136h88c40 26 78 76 94 128q5 22-18 22H136q-23 0-18-22C134 212 172 162 212 136z" fill="url(#s)"/>
<rect x="237" y="118" width="38" height="24" rx="5" fill="#05080A"/></svg>"""


def draw(size: int, share: float) -> QImage:
    """`share` shrinks the drawing towards the middle, for icons a phone cuts to its own shape."""
    img = QImage(size, size, QImage.Format.Format_RGB32)
    img.fill(QColor("#131D22"))
    p = QPainter(img)
    p.setRenderHint(QPainter.RenderHint.Antialiasing)
    w = size * share
    svg = QSvgRenderer(QByteArray(LAMP))
    svg.setAspectRatioMode(Qt.AspectRatioMode.KeepAspectRatio)
    svg.render(p, QRectF((size - w) / 2, (size - w) / 2, w, w))
    p.end()
    return img


if __name__ == "__main__":
    app = QGuiApplication([])
    OUT.mkdir(exist_ok=True)
    for name, size, share in (("icon-192", 192, 1), ("icon-512", 512, 1),
                              ("icon-maskable-512", 512, .8), ("apple-touch-icon", 180, 1)):
        draw(size, share).save(str(OUT / f"{name}.png"))
        print(OUT / f"{name}.png")
