import json
import shutil
import threading
import unittest
from unittest.mock import MagicMock, patch
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from http.server import ThreadingHTTPServer

import server


class CatalogueTests(unittest.TestCase):
    def test_catalog_integrity(self):
        topics = {t["id"] for t in server.CATALOG["topics"]}
        problems = server.CATALOG["problems"]
        self.assertEqual(len({p["id"] for p in problems}), len(problems))
        self.assertTrue(all(p["topic"] in topics and len(p["hints"]) == 3 for p in problems))
        self.assertTrue(all(p.get("url", "").startswith("https://") for p in problems if p["platform"] != "local"))

    def test_python_references(self):
        for pid, p in server.DRILLS.items():
            with self.subTest(pid=pid):
                result = server.run_drill(pid, "python", p["solution"]["python"])
                self.assertEqual(result["passed"], result["total"], result)

    @unittest.skipUnless(shutil.which("node"), "Node.js not installed")
    def test_javascript_references(self):
        for pid, p in server.DRILLS.items():
            with self.subTest(pid=pid):
                result = server.run_drill(pid, "javascript", p["solution"]["javascript"])
                self.assertEqual(result["passed"], result["total"], result)

    def test_wrong_solution_does_not_pass(self):
        result = server.run_drill("local:count-cold-mornings", "python", "def solve(readings,limit): return -1")
        self.assertEqual(result["passed"], 0)

    def test_unavailable_platform_runner(self):
        with self.assertRaises(ValueError):
            server.run_drill("lc:two-sum", "python", "print('test')")

    def test_codeforces_adapter(self):
        payload = {"status": "OK", "result": [{"id": 123, "problem": {"contestId": 4, "index": "A", "name": "Watermelon"}, "verdict": "OK", "creationTimeSeconds": 1700000000}]}
        context = MagicMock()
        context.__enter__.return_value.read.return_value = json.dumps(payload).encode()
        with patch("server.urllib.request.urlopen", return_value=context):
            result = server.codeforces_submissions("test_handle")
        self.assertEqual(result[0]["url"], "https://codeforces.com/problemset/problem/4/A")
        self.assertEqual(result[0]["verdict"], "OK")
        self.assertEqual(result[0]["submissionId"], "123")
        with self.assertRaises(ValueError):
            server.codeforces_submissions("https://example.com")

    def test_http_origin_and_disabled_runner(self):
        httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        httpd.runner_enabled = False
        t = threading.Thread(target=httpd.serve_forever, daemon=True)
        t.start()
        base = f"http://127.0.0.1:{httpd.server_port}"
        try:
            with urlopen(base + "/api/config") as response:
                self.assertFalse(json.load(response)["runner"])
            with urlopen(base + "/") as response:
                self.assertIn(b"DSA Forge", response.read())
            payload = json.dumps({"problemId": "local:count-cold-mornings", "language": "python", "code": "def solve(*a): return 0"}).encode()
            for origin in ["https://other.example", base]:
                req = Request(base + "/api/run", data=payload, headers={"Content-Type": "application/json", "Origin": origin})
                with self.assertRaises(HTTPError) as exc:
                    urlopen(req)
                self.assertEqual(exc.exception.code, 403)
        finally:
            httpd.shutdown()
            httpd.server_close()
            t.join(timeout=2)


if __name__ == "__main__":
    unittest.main()
