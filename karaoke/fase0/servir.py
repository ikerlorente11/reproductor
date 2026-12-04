"""
Serves the microphone test: http://localhost:8765/fase0/micro/ (getUserMedia only works on localhost or https).
/lista.json says which separated songs there are and with which melodies.
"""
import http.server
import json
import sys
from functools import partial
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from comun import RAIZ, SALIDA  # noqa: E402


class Manejador(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.split('?')[0] == '/lista.json':
            lista = []
            for c in sorted((SALIDA / 'sep').glob('*/*')):
                if (c / 'instrumental.opus').exists():
                    lista.append({'ruta': c.relative_to(RAIZ).as_posix(), 'separacion': c.parent.name, 'cancion': c.name,
                                  'melodias': sorted(j.stem for j in c.glob('*.json'))})
            datos = json.dumps(lista).encode()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(datos)))
            self.end_headers()
            self.wfile.write(datos)
            return
        super().do_GET()

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


http.server.ThreadingHTTPServer.allow_reuse_address = True
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8765), partial(Manejador, directory=str(RAIZ)))
print('http://localhost:8765/fase0/micro/')
srv.serve_forever()
