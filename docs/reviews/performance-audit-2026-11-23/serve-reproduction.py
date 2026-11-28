"""Portable equivalent of the measured stateless Django WSGI harness."""
import os
import sys
from pathlib import Path
from socketserver import ThreadingMixIn
from wsgiref.simple_server import WSGIServer, make_server

workspace = Path(os.environ['AUDIT_WORKSPACE']).resolve()
sys.path.insert(0, str(workspace / 'backend'))
os.environ.update(
    DJANGO_SETTINGS_MODULE='application.settings',
    DJANGO_SECRET_KEY='audit-disposable-local-only',
    DJANGO_DEBUG='1',
    PGHOST=str(workspace.parent / 'no-business-database'),
    PGPORT='1',
    PYTHONDONTWRITEBYTECODE='1',
)
from django.core.wsgi import get_wsgi_application

class Server(ThreadingMixIn, WSGIServer):
    daemon_threads = True

make_server('127.0.0.1', int(os.environ.get('AUDIT_API_PORT', '58173')),
            get_wsgi_application(), server_class=Server).serve_forever()
