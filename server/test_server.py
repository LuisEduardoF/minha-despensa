import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path

TMP = tempfile.mkdtemp()
os.environ['DESPENSA_DATA'] = TMP
sys.path.insert(0, str(Path(__file__).parent))
import names  # noqa: E402
import server  # noqa: E402
import store  # noqa: E402

ORIGIN = 'https://luiseduardof.github.io'
RECEIPT = {'id': 'r1', 'date': '2026-12-20', 'store': 'Extrabom', 'hash': '', 'fiscal': '', 'hasPhoto': False,
           'items': [{'raw': 'REFR C COLA Z/AC 2L', 'name': 'Refrigerante Coca-Cola Zero 2L', 'cat': 'Bebidas', 'qty': 1, 'unit': 'un', 'cost': 1028},
                     {'raw': 'LARANJA PERA RIO', 'name': 'Laranja Pera Rio', 'cat': 'Hortifruti', 'qty': 0.4, 'unit': 'kg', 'cost': 219}]}


def call(method, path, body=None, origin=ORIGIN, kind='application/json'):
    req = urllib.request.Request(BASE + path, data=body, method=method, headers={'Content-Type': kind, **({'Origin': origin} if origin else {})})
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()


class ServerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        global BASE
        cls.httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        BASE = f'http://127.0.0.1:{cls.httpd.server_address[1]}'
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        shutil.rmtree(TMP, ignore_errors=True)

    def test_receipt_flow_and_name_queue(self):
        status, headers, _ = call('POST', '/receipts', json.dumps(RECEIPT).encode())
        self.assertEqual(status, 200)
        self.assertEqual(headers['Access-Control-Allow-Origin'], ORIGIN)
        # Re-sending the same receipt is idempotent.
        self.assertEqual(call('POST', '/receipts', json.dumps(RECEIPT).encode())[0], 200)
        db = store.connect()
        self.assertEqual(db.execute('select count(*) from items').fetchone()[0], 2)
        queue = names.pending(db)
        self.assertEqual([q['raw'] for q in queue], ['LARANJA PERA RIO', 'REFR C COLA Z/AC 2L'])
        self.assertEqual(queue[1]['store'], 'Extrabom')
        self.assertEqual(names.put(db, [{'raw': 'refr c cola z/ac 2l', 'name': 'Refrigerante Coca-Cola Zero 2L'}]), 1)
        self.assertEqual([q['raw'] for q in names.pending(db)], ['LARANJA PERA RIO'])
        self.assertEqual(names.known(db), ['Refrigerante Coca-Cola Zero 2L'])
        with self.assertRaises(ValueError):
            names.put(db, [{'raw': 'LARANJA PERA RIO', 'name': ' '}])
        db.close()
        status, _, body = call('GET', '/names')
        self.assertEqual(json.loads(body), {'refr c cola z/ac 2l': 'Refrigerante Coca-Cola Zero 2L'})

    def test_rejects_other_origins_and_bad_bodies(self):
        self.assertEqual(call('GET', '/names', origin='https://evil.example')[0], 403)
        self.assertEqual(call('OPTIONS', '/ocr', origin='https://evil.example')[0], 403)
        status, headers, _ = call('OPTIONS', '/ocr')
        self.assertEqual(status, 204)
        self.assertEqual(headers['Access-Control-Allow-Private-Network'], 'true')
        self.assertEqual(call('POST', '/receipts', b'{"id":"x","items":[]}')[0], 400)
        self.assertEqual(call('POST', '/receipts', b'not json')[0], 400)
        self.assertEqual(call('POST', '/ocr', b'GIF89a', kind='image/gif')[0], 415)
        self.assertEqual(call('GET', '/health', origin=None)[0], 200)

    def test_model_falls_back_to_system_por(self):
        self.assertEqual(server.model(), ['-l', 'por'])
        (store.DATA / 'tessdata').mkdir(parents=True, exist_ok=True)
        for l in ('por', 'eng'):
            (store.DATA / 'tessdata' / f'{l}.traineddata').write_bytes(b'x')
        try:
            self.assertEqual(server.model()[-2:], ['-l', 'por+eng'])
        finally:
            shutil.rmtree(store.DATA / 'tessdata')

    def test_clean_makes_binary_image(self):
        try:
            import cv2
            import numpy as np
        except ImportError:
            self.skipTest('opencv not installed (run with uv, see AGENTS.md)')
        # Grey desk, slightly rotated white paper with dark text lines.
        img = np.full((900, 700), 90, np.uint8)
        paper = np.full((700, 400), 235, np.uint8)
        for y in range(60, 660, 40):
            cv2.putText(paper, 'REFR C COLA 2L 10,28', (20, y), cv2.FONT_HERSHEY_SIMPLEX, 0.7, 30, 2)
        img[100:800, 150:550] = paper
        img = cv2.warpAffine(img, cv2.getRotationMatrix2D((350, 450), 4, 1), (700, 900), borderValue=90)
        out = cv2.imdecode(np.frombuffer(server.clean(cv2.imencode('.jpg', img)[1].tobytes()), np.uint8), cv2.IMREAD_GRAYSCALE)
        self.assertTrue(set(np.unique(out)) <= {0, 255})
        self.assertGreater(out.mean(), 200)  # mostly white paper, the grey desk was cropped away
        self.assertGreater(out.shape[1], 1200)  # paper ~480px wide, upscaled 3x (the cap) for small receipt text
        if shutil.which('tesseract'):
            self.assertIn('COLA', server.ocr(server.clean(cv2.imencode('.jpg', img)[1].tobytes())).upper())


if __name__ == '__main__':
    unittest.main()
