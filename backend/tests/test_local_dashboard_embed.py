from types import SimpleNamespace

import pytest
from wsgiref.util import setup_testing_defaults
from urllib.parse import urlsplit

from app.local_dashboard_embed import LocalDashboardEmbed, validate_local_app


def client(role="hitter", headers=None, status="200 OK"):
    port=5000 if role=="hitter" else 8080
    def upstream(env,start):
        start(status, headers if headers is not None else [
            ("Content-Type","text/html"),("X-Frame-Options","DENY"),
            ("X-Content-Type-Options","nosniff"),("Referrer-Policy","strict-origin-when-cross-origin")])
        return [b"unchanged body"]
    return LocalDashboardEmbed(upstream,role,port),f"http://127.0.0.1:{port}"


def request(c,origin,path,**kw):
    parsed=urlsplit(origin+path)
    env={}
    setup_testing_defaults(env)
    env.update(REMOTE_ADDR="127.0.0.1",HTTP_HOST=parsed.netloc,
               PATH_INFO=parsed.path,QUERY_STRING=parsed.query,REQUEST_METHOD="GET")
    env.update(kw)
    result=SimpleNamespace()
    def start(status,headers,exc_info=None):
        result.status=status
        result.headers=dict(headers)
    result.data=b"".join(c(env,start))
    return result


@pytest.mark.parametrize("role,path",[("hitter","/hitter-dashboard"),("pitcher","/savant-card")])
def test_only_explicit_report_is_embeddable(role,path):
    c,origin=client(role)
    r=request(c,origin,path+"?season=2026&hub_embed=1")
    assert r.data==b"unchanged body"
    assert r.headers["Content-Security-Policy"]=="frame-ancestors http://localhost:5174 http://127.0.0.1:5174"
    assert "X-Frame-Options" not in r.headers
    assert r.headers["X-Content-Type-Options"]=="nosniff"
    assert r.headers["Cache-Control"]=="no-store"
    for target in (path,path+"?hub_embed=1&hub_embed=0","/api/v1/players?hub_embed=1","/?hub_embed=1"):
        assert request(c,origin,target).headers["X-Frame-Options"]=="DENY"


def test_nested_hitter_panels_preserve_same_origin_and_allow_hub_ancestor():
    c,origin=client(headers=[("Content-Type","text/html"),("X-Frame-Options","SAMEORIGIN"),
                              ("Content-Security-Policy","frame-ancestors 'self'")])
    for path in ("/contact-explorer/","/projection-lab/"):
        r=request(c,origin,path+"?compact=1&mlbam_id=123")
        assert r.headers["Content-Security-Policy"]=="frame-ancestors 'self' http://localhost:5174 http://127.0.0.1:5174"
        assert request(c,origin,path).headers["Content-Security-Policy"]=="frame-ancestors 'self'"


def test_remote_forwarded_untrusted_host_and_errors_are_not_embeddable():
    c,origin=client()
    path="/hitter-dashboard?hub_embed=1"
    for env in ({"REMOTE_ADDR":"192.168.1.2"},{"HTTP_X_FORWARDED_FOR":"127.0.0.1"},
                {"HTTP_FORWARDED":"for=127.0.0.1"},{"HTTP_HOST":"other.example:5000"}):
        assert request(c,origin,path,**env).headers["X-Frame-Options"]=="DENY"
    c,origin=client(status="404 Not Found")
    assert request(c,origin,path).headers["X-Frame-Options"]=="DENY"


def test_unknown_csp_untouched():
    c,origin=client(headers=[("Content-Type","text/html"),("X-Frame-Options","DENY"),
                              ("Content-Security-Policy","default-src 'self'; frame-ancestors 'none'")])
    assert request(c,origin,"/hitter-dashboard?hub_embed=1").headers["X-Frame-Options"]=="DENY"


def test_refuse_public_or_proxied_app():
    for config in ({"APP_ENV":"production"},{"APP_ENV":"development","BEHIND_PROXY":True},
                   {"APP_ENV":"development","PUBLIC_HITTER_SNAPSHOT_DIR":"/snapshot"}):
        with pytest.raises(RuntimeError):
            validate_local_app(SimpleNamespace(config=config,extensions={}))
    validate_local_app(SimpleNamespace(config={"APP_ENV":"development"},extensions={}))
