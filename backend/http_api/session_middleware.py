from types import SimpleNamespace

from django.contrib.auth import get_user
from django.contrib.sessions.middleware import SessionMiddleware as DjangoSessionMiddleware
from django.utils.cache import patch_vary_headers


class _ObservedSession(dict):
    def cycle_key(self):
        # Django has verified a fallback hash. A regular request can rotate the
        # key and deliver its replacement cookie together.
        pass

    def flush(self):
        self.clear()


def observe_session_user(request):
    """Run Django's auth checks with any session mutations confined to a copy."""
    session = _ObservedSession(request.session.items())
    return get_user(SimpleNamespace(session=session))


class SessionMiddleware(DjangoSessionMiddleware):
    """Keep read-only session observations from changing the browser session."""

    def process_response(self, request, response):
        if getattr(response, 'session_cookie_read_only', False):
            patch_vary_headers(response, ('Cookie',))
            return response
        return super().process_response(request, response)
