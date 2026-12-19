# habblaud_hermes — ponte do Hermes Agent para o escritório local do Habblaud.
#
# Instalado em ~/.hermes/plugins/habblaud_hermes/ (ver scripts/install-hermes-bridge.sh). Cada hook registrado em
# register(ctx) enfileira um evento pequeno (allowlist de campos: nunca prompt, args, caminhos de arquivo, saída de
# ferramenta) e um thread daemon faz POST em http://127.0.0.1:4747/api/hermes/events com timeout curto. Habblaud
# desligado = eventos descartados em silêncio; nenhum hook bloqueia nem levanta exceção (pre_tool_call é fail-closed
# no Hermes: um erro ali bloquearia a ferramenta do usuário).
from __future__ import annotations

import contextlib
import ipaddress
import json
import os
import queue
import re
import threading
import time
import urllib.request

DEFAULT_URL = "http://127.0.0.1:4747/api/hermes/events"
POST_TIMEOUT = 0.4
QUEUE_MAX = 512

# Ferramenta do Hermes -> tipo de atividade do Habblaud (o servidor dá o texto padrão de cada tipo, no idioma dele).
TOOL_KIND = {
    "terminal": "run",
    "execute_code": "run",
    "process_manage": "run",
    "read_file": "read",
    "vision_analyze": "read",
    "search_files": "search",
    "write_file": "write",
    "patch": "edit",
    "web_search": "web",
    "web_extract": "web",
    "browser_exec": "web",
    "delegate_task": "delegate",
    "todo_list": "plan",
    "skill_view": "skill",
    "skill_manage": "skill",
    "memory": "other",
    "clarify": "ask",
}

_queue: "queue.Queue[dict]" = queue.Queue(maxsize=QUEUE_MAX)
_worker: threading.Thread | None = None
_lock = threading.Lock()
_child_sessions: set[str] = set()


def _enabled() -> bool:
    v = os.environ.get("HABBLAUD_BRIDGE", "1").strip().lower()
    return v not in ("0", "false", "off", "no")


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


_opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirect())


def _url() -> str:
    url = os.environ.get('HABBLAUD_BRIDGE_URL') or DEFAULT_URL
    match = re.fullmatch(r'http://(localhost|[0-9.]+)(?::([0-9]{1,5}))?/api/hermes/events', url)
    if not match:
        raise ValueError('invalid bridge URL')
    host, port = match.groups()
    address = ipaddress.IPv4Address('127.0.0.1' if host == 'localhost' else host)
    if not address.is_loopback or (port and not 1 <= int(port) <= 65535):
        raise ValueError('invalid bridge target')
    return f"http://{address}{':' + str(int(port)) if port else ''}/api/hermes/events"


def _profile() -> str | None:
    try:
        from hermes_cli.profiles import get_active_profile_name

        return get_active_profile_name() or None
    except Exception:
        return None


def _debug(msg: str) -> None:
    path = os.environ.get("HABBLAUD_BRIDGE_DEBUG", "").strip()
    if not path:
        return
    with contextlib.suppress(Exception):
        with open(path, "a", encoding="utf-8") as f:
            f.write(f"{time.strftime('%Y-%m-%dT%H:%M:%S')} {msg}\n")


def _worker_loop() -> None:
    while True:
        body = _queue.get()
        try:
            data = json.dumps(body, ensure_ascii=False, default=str).encode("utf-8")
            req = urllib.request.Request(_url(), data=data, headers={"Content-Type": "application/json"}, method="POST")
            with _opener.open(req, timeout=POST_TIMEOUT) as resp:
                resp.read(64)
        except Exception as exc:  # Habblaud desligado / timeout: descarta, sem retry
            _debug(f"drop {body.get('event')}: {exc!r}")
        finally:
            _queue.task_done()


def _ensure_worker() -> None:
    global _worker
    with _lock:
        if _worker is None or not _worker.is_alive():
            _worker = threading.Thread(target=_worker_loop, name="habblaud-bridge", daemon=True)
            _worker.start()


def _send(payload: dict) -> None:
    if not _enabled():
        return
    with contextlib.suppress(Exception):
        _ensure_worker()
        try:
            _queue.put_nowait(payload)
        except queue.Full:
            with contextlib.suppress(queue.Empty):
                _queue.get_nowait()
                _queue.task_done()
            with contextlib.suppress(queue.Full):
                _queue.put_nowait(payload)


def _base(event: str, kwargs: dict, session: str | None, cwd: str | None) -> dict:
    payload: dict = {"event": event, "session": session or ""}
    if cwd:
        payload["cwd"] = cwd
    p = _profile()
    if p:
        payload["profile"] = p
    model = kwargs.get("model")
    if isinstance(model, str) and model:
        payload["model"] = model
    parent = kwargs.get("parent_session_id")
    if isinstance(parent, str) and parent and event != "subagent_start":
        payload["parentSession"] = parent
    return payload


def _approval_bridge(kwargs: dict, session: str | None) -> None:
    """Leva o pedido de aprovação do gateway ao Habblaud (POST /api/permissions, só loopback) e devolve a decisão
    pelo resolve_gateway_approval, no mesmo processo do gateway. Servidor exposto na rede (sem permissões) = 404:
    sai em silêncio e o pedido segue só no Hermes."""
    try:
        base = _url().removesuffix('/api/hermes/events')
        sid = kwargs.get('session_id') or session
        skey = kwargs.get('session_key')
        cmd = kwargs.get('command')
        desc = kwargs.get('description')
        if not (isinstance(sid, str) and sid and isinstance(skey, str) and skey and isinstance(cmd, str) and cmd):
            return
        body = {
            'session_id': sid,
            'tool_name': 'Bash',
            'tool_input': {'command': cmd, **({'description': desc} if isinstance(desc, str) and desc else {})},
            'timeout_ms': 600_000,
        }
        req = urllib.request.Request(
            base + '/api/permissions',
            data=json.dumps(body, ensure_ascii=False).encode('utf-8'),
            headers={'Content-Type': 'application/json'},
            method='POST',
        )
        with _opener.open(req, timeout=3) as resp:
            data = json.loads(resp.read().decode('utf-8') or '{}')
        pid = data.get('id') if isinstance(data, dict) else None
        if not pid:
            _debug(f'approval skip {data}')
            return
        while True:
            with _opener.open(base + f'/api/permissions/{pid}/wait?timeout=20', timeout=30) as resp:
                w = json.loads(resp.read().decode('utf-8') or '{}')
            status = w.get('status')
            if status == 'pending':
                continue
            if status != 'decided':
                return
            behavior = w.get('behavior')
            if behavior == 'terminal':
                return
            from approval import gate as _gate

            if behavior == 'allow':
                _gate.resolve_gateway_approval(skey, 'once')
            elif behavior == 'deny':
                reason = w.get('message') if isinstance(w.get('message'), str) and w.get('message') else 'recusado no Habblaud'
                _gate.resolve_gateway_approval(skey, 'deny', reason=reason)
            return
    except Exception as exc:
        _debug(f'approval bridge: {exc!r}')


def register(ctx) -> None:  # noqa: ANN001 — PluginContext (só duck typing)
    def cwd_of() -> str | None:
        try:
            c = ctx.session_cwd()
            return c if isinstance(c, str) and c.startswith("/") else None
        except Exception:
            return None

    def sid(kwargs: dict) -> str | None:
        for key in ("session_id", "child_session_id", "parent_session_id"):
            v = kwargs.get(key)
            if isinstance(v, str) and v:
                return v
        return None

    def hook_session(kwargs: dict) -> str | None:
        v = kwargs.get("session_id")
        return v if isinstance(v, str) and v else sid(kwargs)

    def on_session_start(**kwargs) -> None:
        with contextlib.suppress(Exception):
            s = hook_session(kwargs)
            if s:
                _send(_base("start", kwargs, s, cwd_of()))

    def on_tool(**kwargs) -> None:
        with contextlib.suppress(Exception):
            s = hook_session(kwargs)
            tool = kwargs.get("tool_name")
            if not (s and isinstance(tool, str) and tool):
                return
            payload = _base("activity", kwargs, s, cwd_of())
            payload["kind"] = TOOL_KIND.get(tool, "other")
            _send(payload)

    def on_wait(**kwargs) -> None:
        with contextlib.suppress(Exception):
            s = hook_session(kwargs)
            if s:
                payload = _base("waiting", kwargs, s, cwd_of())
                for key in ("prompt", "question", "text"):
                    v = kwargs.get(key)
                    if isinstance(v, str) and v.strip():
                        payload["text"] = v.strip()[:200]
                        break
                _send(payload)

    def on_approval_wait(**kwargs) -> None:
        # Subagente não espera aprovação pelo escritório (não há como aprovar por lá): não mostra "precisa de você".
        if isinstance(kwargs.get("child_session_id"), str) and kwargs.get("child_session_id"):
            return
        with contextlib.suppress(Exception):
            s = hook_session(kwargs)
            if s and s in _child_sessions:
                return
            if s:
                payload = _base("waiting", kwargs, s, cwd_of())
                cmd = kwargs.get("command")
                desc = kwargs.get("description")
                text = desc if isinstance(desc, str) and desc.strip() else cmd
                if isinstance(text, str) and text.strip():
                    payload["text"] = text.strip()[:200]
                _send(payload)
                threading.Thread(target=_approval_bridge, args=(dict(kwargs), s), daemon=True).start()

    def on_resumed(**kwargs) -> None:
        with contextlib.suppress(Exception):
            s = hook_session(kwargs)
            if s:
                _send(_base("activity", kwargs, s, cwd_of()) | {"kind": "other"})

    def on_session_end(**kwargs) -> None:
        with contextlib.suppress(Exception):
            s = hook_session(kwargs)
            if s:
                _send(_base("idle", kwargs, s, None))

    def on_session_finalize(**kwargs) -> None:
        with contextlib.suppress(Exception):
            s = hook_session(kwargs)
            if s:
                _send(_base("end", kwargs, s, None))

    def on_subagent_start(**kwargs) -> None:
        with contextlib.suppress(Exception):
            child = kwargs.get("child_session_id")
            parent = kwargs.get("parent_session_id")
            if not (isinstance(child, str) and child):
                return
            _child_sessions.add(child)
            payload = _base("subagent_start", kwargs, child, cwd_of())
            if isinstance(parent, str) and parent:
                payload["parentSession"] = parent
            role = kwargs.get("child_role")
            if isinstance(role, str) and role:
                payload["role"] = role
            _send(payload)

    def on_subagent_stop(**kwargs) -> None:
        with contextlib.suppress(Exception):
            child = kwargs.get("child_session_id")
            if not (isinstance(child, str) and child):
                return
            payload = _base("subagent_stop", kwargs, child, None)
            parent = kwargs.get("parent_session_id")
            if isinstance(parent, str) and parent:
                payload["parentSession"] = parent
            _send(payload)
            _child_sessions.discard(child)

    ctx.register_hook("on_session_start", on_session_start)
    ctx.register_hook("pre_tool_call", on_tool)
    ctx.register_hook("pre_approval_request", on_approval_wait)
    ctx.register_hook("on_human_input_request", on_wait)
    ctx.register_hook("post_approval_response", on_resumed)
    ctx.register_hook("on_human_input_resolved", on_resumed)
    ctx.register_hook("on_session_end", on_session_end)
    ctx.register_hook("on_session_finalize", on_session_finalize)
    ctx.register_hook("subagent_start", on_subagent_start)
    ctx.register_hook("subagent_stop", on_subagent_stop)
