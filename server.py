"""DSA Forge: localhost-only server, no third-party dependencies."""
from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
WEB = ROOT / "web"
CATALOG = json.loads((WEB / "catalog.json").read_text(encoding="utf-8"))
DRILLS = {p["id"]: p for p in CATALOG["problems"] if p["platform"] == "local"}
MAX_BODY = 1_000_000
CF_LOCK = threading.Lock()
CF_LAST_CALL = 0.0


def codeforces_submissions(handle: str) -> list[dict]:
    """Official user.status endpoint; at most one request per two seconds."""
    global CF_LAST_CALL
    if not re.fullmatch(r"[A-Za-z0-9_.-]{1,64}", handle):
        raise ValueError("Invalid Codeforces handle.")
    url = "https://codeforces.com/api/user.status?" + urllib.parse.urlencode(
        {"handle": handle, "from": 1, "count": 1000}
    )
    with CF_LOCK:
        remaining = 2.1 - (time.monotonic() - CF_LAST_CALL)
        if remaining > 0:
            time.sleep(remaining)
        CF_LAST_CALL = time.monotonic()
        req = urllib.request.Request(url, headers={"User-Agent": "DSA-Forge/1.0"})
        with urllib.request.urlopen(req, timeout=20) as response:
            data = json.load(response)
    if data.get("status") != "OK":
        raise ValueError(data.get("comment", "Codeforces returned an error."))
    result = []
    for item in data["result"]:
        problem = item.get("problem", {})
        contest, index = problem.get("contestId"), problem.get("index")
        if not contest or not index:
            continue
        result.append({
            "submissionId": str(item["id"]), "title": problem.get("name", ""),
            "platform": "codeforces", "problemId": f"{contest}{index}",
            "url": f"https://codeforces.com/problemset/problem/{contest}/{index}",
            "verdict": item.get("verdict", "UNKNOWN"),
            "timestamp": item.get("creationTimeSeconds", 0),
            "language": item.get("programmingLanguage", ""),
            "rating": problem.get("rating"),
            "tags": problem.get("tags", []),
        })
    return result


def run_drill(problem_id: str, language: str, code: str) -> dict:
    """Run locally authored code. This is NOT a security sandbox."""
    if problem_id not in DRILLS:
        raise ValueError("Only original Forge exercises have local tests.")
    if language not in {"python", "javascript"}:
        raise ValueError("Local test runner supports Python and JavaScript.")
    if not isinstance(code, str) or len(code) > 50_000:
        raise ValueError("Code is too long.")
    if language == "javascript" and not shutil.which("node"):
        raise ValueError("Install Node.js to run JavaScript tests.")
    tests = DRILLS[problem_id]["tests"]
    results = []
    # Individual test subprocesses give each case fresh globals.
    with tempfile.TemporaryDirectory(prefix="forge-run-") as temp:
        folder = Path(temp)
        for i, test in enumerate(tests):
            if language == "python":
                script = folder / "attempt.py"
                script.write_text(code + "\n\nimport json as _forge_json\n"
                                  + "_forge_args = _forge_json.loads(" + repr(json.dumps(test["args"])) + ")\n"
                                  + "print('__FORGE_RESULT__' + _forge_json.dumps(solve(*_forge_args), allow_nan=False))\n",
                                  encoding="utf-8")
                command = [sys.executable, "-I", str(script)]
            else:
                script = folder / "attempt.cjs"
                script.write_text(code + "\n\nconsole.log('__FORGE_RESULT__' + JSON.stringify(solve(..."
                                  + json.dumps(test["args"]) + ")));\n", encoding="utf-8")
                command = [shutil.which("node"), str(script)]
            try:
                proc = subprocess.run(command, cwd=folder, stdin=subprocess.DEVNULL,
                                      capture_output=True, text=True, timeout=3,
                                      encoding="utf-8", errors="replace", check=False)
                markers = [s.removeprefix("__FORGE_RESULT__") for s in proc.stdout.splitlines()
                           if s.startswith("__FORGE_RESULT__")]
                actual = json.loads(markers[-1]) if markers and proc.returncode == 0 else None
                # JSON comparison distinguishes booleans from integers.
                passed = (proc.returncode == 0 and bool(markers) and
                          json.dumps(actual, sort_keys=True) == json.dumps(test["expected"], sort_keys=True))
                results.append({"case": i+1, "args": test["args"], "expected": test["expected"],
                                "actual": actual, "passed": passed,
                                "error": (proc.stderr[-1200:] or "No JSON result returned.") if proc.returncode or not markers else ""})
            except subprocess.TimeoutExpired:
                results.append({"case": i+1, "args": test["args"], "expected": test["expected"],
                                "actual": None, "passed": False, "error": "Execution timed out (3 seconds)."})
            except (ValueError, OSError) as exc:
                results.append({"case": i+1, "args": test["args"], "expected": test["expected"],
                                "actual": None, "passed": False, "error": str(exc)[:1200]})
    return {"passed": sum(r["passed"] for r in results), "total": len(results), "cases": results}


class Handler(SimpleHTTPRequestHandler):
    server_version = "DSAForge/1.0"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB), **kwargs)

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def json_response(self, data, status=200):
        body = json.dumps(data, ensure_ascii=True).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def host_ok(self):
        host = self.headers.get("Host", "")
        return host in {f"127.0.0.1:{self.server.server_port}", f"localhost:{self.server.server_port}"}

    def do_GET(self):
        if not self.host_ok():
            return self.json_response({"error": "Use the localhost URL."}, 403)
        if self.path == "/api/config":
            return self.json_response({"runner": self.server.runner_enabled,
                                       "node": bool(shutil.which("node"))})
        # Only serve explicitly known application files; no directory listing.
        if urllib.parse.urlsplit(self.path).path not in {"/", "/index.html", "/style.css", "/app.js", "/catalog.json", "/favicon.svg"}:
            return self.json_response({"error": "Not found."}, 404)
        return super().do_GET()

    def do_POST(self):
        allowed_origin = f"http://{self.headers.get('Host', '')}"
        if not self.host_ok() or self.headers.get("Origin") != allowed_origin:
            return self.json_response({"error": "Only same-origin localhost requests are allowed."}, 403)
        if self.headers.get("Content-Type", "").split(";")[0] != "application/json":
            return self.json_response({"error": "Expected JSON."}, 415)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= MAX_BODY:
                return self.json_response({"error": "Invalid request size."}, 400)
            body = json.loads(self.rfile.read(size))
            if not isinstance(body, dict):
                raise ValueError("Expected a JSON object.")
            if self.path == "/api/codeforces/sync":
                return self.json_response({"submissions": codeforces_submissions(str(body.get("handle", "")))})
            if self.path == "/api/run":
                if not self.server.runner_enabled:
                    return self.json_response({"error": "Runner is disabled. Start with --enable-runner for your own trusted code."}, 403)
                return self.json_response(run_drill(body.get("problemId"), body.get("language"), body.get("code")))
            return self.json_response({"error": "Not found."}, 404)
        except (ValueError, TypeError, KeyError) as exc:
            return self.json_response({"error": str(exc)}, 400)
        except (urllib.error.URLError, TimeoutError, OSError):
            return self.json_response({"error": "Upstream service or local runtime was unavailable. Try again; your records are unchanged."}, 502)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--host", choices=["127.0.0.1"], default="127.0.0.1", help="Loopback only.")
    parser.add_argument("--strictPort", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("--enable-runner", action="store_true", help="Execute YOUR TRUSTED code locally; not sandboxed.")
    options = parser.parse_args()
    server = ThreadingHTTPServer((options.host, options.port), Handler)
    server.runner_enabled = options.enable_runner
    print(f"DSA Forge: http://127.0.0.1:{options.port}", flush=True)
    if options.enable_runner:
        print("WARNING: runner executes trusted code under your OS account; do not run untrusted code.", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
