"""Reference MCP RCA server.

A minimal HTTP endpoint implementing the contract the AWS agentic RCA Lambda uses when
RCA_MODE=mcp:

  POST /rca   body: {"tool": "rca.analyze", "input": {"alarm_context": {...}}}
              returns: {"output": { ...RCA JSON... }}
  GET  /healthz -> 200 ok

Auth: optional bearer token (env MCP_TOKEN). Standard library only — run anywhere or in the
provided container. This is a reference; for production use a full MCP SDK / streaming transport.
"""
import json
import logging
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import rca_agent

logging.basicConfig(level=os.environ.get("LOG_LEVEL", "INFO"))
LOG = logging.getLogger("mcp-server")
TOKEN = os.environ.get("MCP_TOKEN", "")


class Handler(BaseHTTPRequestHandler):
    def _send(self, code: int, payload: dict) -> None:
        data = json.dumps(payload).encode()
        self.send_response(code)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _authorized(self) -> bool:
        if not TOKEN:
            return True
        return self.headers.get("authorization", "") == f"Bearer {TOKEN}"

    def do_GET(self):  # noqa: N802
        if self.path == "/healthz":
            self._send(200, {"status": "ok"})
        else:
            self._send(404, {"error": "not found"})

    def do_POST(self):  # noqa: N802
        if self.path != "/rca":
            self._send(404, {"error": "not found"})
            return
        if not self._authorized():
            self._send(401, {"error": "unauthorized"})
            return
        length = int(self.headers.get("content-length", 0))
        try:
            req = json.loads(self.rfile.read(length) or b"{}")
        except json.JSONDecodeError:
            self._send(400, {"error": "invalid JSON"})
            return
        ctx = (req.get("input") or {}).get("alarm_context") or req.get("alarm_context") or {}
        self._send(200, {"output": rca_agent.analyze(ctx)})

    def log_message(self, fmt, *args):  # quieter logs
        LOG.info(fmt, *args)


def main():
    port = int(os.environ.get("PORT", "8080"))
    LOG.info("MCP RCA server listening on :%d", port)
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()


if __name__ == "__main__":
    main()
