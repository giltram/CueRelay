import os,sys
from socketserver import ThreadingMixIn
from wsgiref.simple_server import WSGIServer,make_server
sys.path.insert(0,'/private/tmp/cuerelay-perf-audit-stmtom0i/workspace/backend')
os.environ.update(DJANGO_SETTINGS_MODULE='application.settings',DJANGO_SECRET_KEY='audit-disposable-local-only',DJANGO_DEBUG='1',PGHOST='/private/tmp/cuerelay-perf-audit-stmtom0i/no-database',PGPORT='1',PYTHONDONTWRITEBYTECODE='1')
from django.core.wsgi import get_wsgi_application
class Server(ThreadingMixIn,WSGIServer): daemon_threads=True
make_server('127.0.0.1',58173,get_wsgi_application(),server_class=Server).serve_forever()
