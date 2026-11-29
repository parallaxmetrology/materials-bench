# Serves materials-bench/ with caching off, so edited modules are always fetched fresh.
# python3 tools/serve.py [port]   (default 7861; run from anywhere)
import http.server, os, sys, functools
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class NoCache(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript', '.js': 'text/javascript'}
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()
    def log_message(self, *a): pass
port = int(sys.argv[1]) if len(sys.argv) > 1 else 7861
http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(NoCache, directory=ROOT)).serve_forever()
