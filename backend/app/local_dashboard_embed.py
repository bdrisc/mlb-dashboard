"""Opt-in, loopback-only launcher for the existing Flask dashboard WSGI apps.

Run this file with the dashboard's own Python environment and working directory.
Never install this wrapper on a hosted dashboard or bind it to a network address.
No changes to the dashboard's files, data, calculations or upstream API routes.
"""
from __future__ import annotations

import argparse
import importlib
import os
from pathlib import Path
import sys
from urllib.parse import parse_qs

HUB_ORIGINS = "http://localhost:5174 http://127.0.0.1:5174"
REPORT_PATH = {"pitcher": "/savant-card", "hitter": "/hitter-dashboard"}
PORTS = {"pitcher": 8080, "hitter": 5000}


def permitted_policy(environ, role, port):
    # Only direct loopback HTTP requests with the actual local server host.
    if (environ.get("REMOTE_ADDR") != "127.0.0.1"
            or environ.get("HTTP_HOST") not in (f"127.0.0.1:{port}", f"localhost:{port}")
            or environ.get("wsgi.url_scheme") != "http"
            or environ.get("REQUEST_METHOD") not in ("GET", "HEAD")
            or any(k == "HTTP_FORWARDED" or k.startswith("HTTP_X_FORWARDED_") for k in environ)):
        return None
    path = environ.get("PATH_INFO")
    args = parse_qs(environ.get("QUERY_STRING", ""), keep_blank_values=True)
    if path == REPORT_PATH[role] and args.get("hub_embed") == ["1"]:
        return "frame-ancestors " + HUB_ORIGINS
    # CSP evaluates ALL ancestors, not only the immediate same-origin parent.
    # Preserve compact hitter panels inside the embedded hitter dashboard.
    if role == "hitter" and path in ("/contact-explorer/", "/projection-lab/") and args.get("compact") == ["1"]:
        return "frame-ancestors 'self' " + HUB_ORIGINS
    return None


class LocalDashboardEmbed:
    def __init__(self, app, role, port):
        if role not in REPORT_PATH or port != PORTS[role]:
            raise ValueError("Unsupported local dashboard role or port")
        self.app, self.role, self.port = app, role, port

    def __call__(self, environ, start_response):
        policy = permitted_policy(environ, self.role, self.port)
        if policy is None:
            return self.app(environ, start_response)

        def headers_only(status, headers, exc_info=None):
            # Only the known upstream framing policies may be replaced.
            # Unknown CSP directives or policies must never be silently removed.
            content_types = [v for k,v in headers if k.lower() == "content-type"]
            csp = [v for k,v in headers if k.lower() == "content-security-policy"]
            xfo = [v.upper() for k,v in headers if k.lower() == "x-frame-options"]
            if (status.startswith("200 ") and len(content_types) == 1
                    and content_types[0].lower().startswith("text/html")
                    and (not csp or csp == ["frame-ancestors 'self'"] or csp == ["frame-ancestors 'none'"])
                    and len(xfo) <= 1 and all(v in ("DENY","SAMEORIGIN") for v in xfo)):
                headers = [(k,v) for k,v in headers if k.lower() not in
                           ("x-frame-options","content-security-policy","cache-control","expires")]
                headers.extend([("Content-Security-Policy",policy),("Cache-Control","no-store")])
            return start_response(status, headers, exc_info)

        return self.app(environ, headers_only)


def validate_local_app(app):
    if (app.config.get("APP_ENV") != "development" or app.config.get("BEHIND_PROXY")
            or app.config.get("PUBLIC_HITTER_SNAPSHOT_DIR")
            or "public_hitter_snapshot" in app.extensions):
        raise RuntimeError("Embedding requires a full local development dashboard, without a proxy or public snapshot")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--role",choices=tuple(PORTS),required=True)
    parser.add_argument("--port",type=int,required=True)
    args = parser.parse_args()
    if args.port != PORTS[args.role]:
        parser.error(f"Use the established local {args.role} port {PORTS[args.role]}")
    root = Path.cwd().resolve()
    if not (root / "wsgi.py").is_file() or not (root / "app" / "__init__.py").is_file():
        parser.error("Run from the existing dashboard project directory with its virtual environment active")
    template = "savant_card.html" if args.role == "pitcher" else "hitter_dashboard.html"
    if not (root / "app" / "templates" / template).is_file():
        parser.error("Dashboard directory does not match requested role")
    if os.getenv("APP_ENV", "development").lower() != "development" or os.getenv("PUBLIC_HITTER_SNAPSHOT_DIR"):
        parser.error("Use local development configuration, not a public snapshot")
    # Match flask --app wsgi run dotenv behavior, without overriding shell variables.
    from flask.cli import load_dotenv
    load_dotenv()
    sys.path.insert(0,str(root))
    module = importlib.import_module("wsgi")
    if Path(module.__file__).resolve() != root / "wsgi.py":
        raise RuntimeError("Imported unexpected dashboard WSGI module")
    app = module.app
    validate_local_app(app)
    from werkzeug.serving import run_simple
    print(f"Hub local {args.role} report launcher: http://127.0.0.1:{args.port}",flush=True)
    print("Frame permissions restricted to approved Hub localhost origins; normal dashboard URLs retain existing headers.",flush=True)
    run_simple("127.0.0.1",args.port,LocalDashboardEmbed(app,args.role,args.port),
               threaded=True,use_reloader=False,use_debugger=False)


if __name__ == "__main__":
    main()
