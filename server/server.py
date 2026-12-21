# /// script
# requires-python = ">=3.10"
# dependencies = ["opencv-python-headless>=4.9", "numpy>=1.26"]
# ///
"""Laptop server for Minha despensa: reads receipt photos (OpenCV + Tesseract) and keeps receipts in SQLite.

Run:  uv run server/server.py        (listens on 127.0.0.1:8787; expose it with `tailscale serve --bg 8787`)
"""
import hashlib
import json
import os
import subprocess
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import store  # noqa: E402

PORT = int(os.environ.get('DESPENSA_PORT', '8787'))
ORIGINS = set(os.environ.get('DESPENSA_ORIGINS', 'https://luiseduardof.github.io').split(','))
MAX_PHOTO = 25 * 1024 * 1024
MAX_JSON = 5 * 1024 * 1024
KINDS = {'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/webp': 'webp'}


def clean(data):
    """Receipt photo bytes -> black-on-white PNG bytes ready for Tesseract."""
    import cv2
    import numpy as np
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_GRAYSCALE)
    if img is None:
        raise ValueError('imagem ilegível')
    # Crop to the receipt paper: the largest bright region, with a small margin for codes and totals.
    small = cv2.GaussianBlur(img, (9, 9), 0)
    _, bright = cv2.threshold(small, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    contours, _ = cv2.findContours(bright, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if contours:
        x, y, w, h = cv2.boundingRect(max(contours, key=cv2.contourArea))
        if w * h > img.size * 0.2:
            m = int(0.02 * max(w, h))
            img = img[max(0, y - m):y + h + m, max(0, x - m):x + w + m]
    # Receipt text is small: scale so the paper is about 1800px wide.
    k = min(3.0, 1800 / img.shape[1])
    if k > 1.05 or k < 0.95:
        img = cv2.resize(img, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC if k > 1 else cv2.INTER_AREA)
    # Deskew from the angle of the ink pixels; photos are rarely off by more than 15 degrees.
    ink = cv2.adaptiveThreshold(img, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY_INV, 31, 15)
    pts = cv2.findNonZero(ink)
    if pts is not None and len(pts) > 500:
        angle = cv2.minAreaRect(pts)[-1]
        angle = angle - 90 if angle > 45 else angle
        if 0.3 < abs(angle) < 15:
            h, w = img.shape
            rot = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1)
            img = cv2.warpAffine(img, rot, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    # Uneven lighting and thermal-paper fade: local threshold after a light denoise.
    img = cv2.adaptiveThreshold(cv2.medianBlur(img, 3), 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 41, 15)
    ok, png = cv2.imencode('.png', img)
    if not ok:
        raise ValueError('falha ao preparar imagem')
    return png.tobytes()


def model():
    """tessdata_best por+eng in DATA/tessdata reads receipt abbreviations better (measured on 2 receipts: ~+10pt words); else the apt model."""
    best = store.DATA / 'tessdata'
    langs = [l for l in ('por', 'eng') if (best / f'{l}.traineddata').exists()]
    return ['--tessdata-dir', str(best), '-l', '+'.join(langs)] if 'por' in langs else ['-l', 'por']


def ocr(png):
    out = subprocess.run(['tesseract', 'stdin', 'stdout', *model(), '--psm', '6', '-c', 'preserve_interword_spaces=1'],
                         input=png, capture_output=True, timeout=90)
    if out.returncode:
        raise RuntimeError(out.stderr.decode(errors='replace')[-300:])
    return out.stdout.decode('utf-8', errors='replace')


class Handler(BaseHTTPRequestHandler):
    def cors(self):
        origin = self.headers.get('Origin')
        if origin in ORIGINS:
            self.send_header('Access-Control-Allow-Origin', origin)
            self.send_header('Vary', 'Origin')
            self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Content-Type')
            # Chrome asks before an HTTPS page calls a private address such as a 100.x Tailscale IP.
            self.send_header('Access-Control-Allow-Private-Network', 'true')

    def reply(self, code, body):
        data = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        self.cors()
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def allowed(self):
        # Browsers always send Origin on these calls; tools like curl on the laptop itself send none.
        origin = self.headers.get('Origin')
        if origin is not None and origin not in ORIGINS:
            self.reply(403, {'error': 'origem não permitida'})
            return False
        return True

    def body(self, limit):
        n = int(self.headers.get('Content-Length') or 0)
        if n <= 0 or n > limit:
            raise ValueError('corpo vazio ou grande demais')
        return self.rfile.read(n)

    def do_OPTIONS(self):
        self.send_response(204 if self.headers.get('Origin') in ORIGINS else 403)
        self.cors()
        self.send_header('Content-Length', '0')
        self.end_headers()

    def do_GET(self):
        if not self.allowed():
            return
        if self.path == '/health':
            return self.reply(200, {'ok': True})
        if self.path == '/names':
            db = store.connect()
            try:
                return self.reply(200, store.learned(db))
            finally:
                db.close()
        self.reply(404, {'error': 'não encontrado'})

    def do_POST(self):
        if not self.allowed():
            return
        try:
            if self.path == '/ocr':
                kind = KINDS.get((self.headers.get('Content-Type') or '').split(';')[0].strip().lower())
                if not kind:
                    return self.reply(415, {'error': 'envie JPG, PNG ou WebP'})
                data = self.body(MAX_PHOTO)
                photos = store.DATA / 'photos'
                photos.mkdir(parents=True, exist_ok=True)
                (photos / f'{hashlib.sha256(data).hexdigest()}.{kind}').write_bytes(data)
                return self.reply(200, {'text': ocr(clean(data))})
            if self.path == '/receipts':
                r = json.loads(self.body(MAX_JSON))
                photo = next((p.name for p in (store.DATA / 'photos').glob(f"{r.get('hash')}.*")), None) if isinstance(r, dict) and r.get('hash') else None
                db = store.connect()
                try:
                    store.save_receipt(db, r, photo)
                finally:
                    db.close()
                return self.reply(200, {'ok': True})
        except (ValueError, json.JSONDecodeError) as e:
            return self.reply(400, {'error': str(e)})
        except (RuntimeError, subprocess.TimeoutExpired, FileNotFoundError) as e:
            return self.reply(500, {'error': 'falha na leitura: ' + str(e)[:200]})
        self.reply(404, {'error': 'não encontrado'})


if __name__ == '__main__':
    print(f'Minha despensa server on http://127.0.0.1:{PORT}  data={store.DATA}  origins={sorted(ORIGINS)}', flush=True)
    ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
