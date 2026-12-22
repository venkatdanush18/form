import json
import subprocess
import sys
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from backend.assembly import gentle


class Model(BaseHTTPRequestHandler):
    busy = most = sent = 0

    def do_POST(self):
        self.rfile.read(int(self.headers["content-length"]))
        Model.busy += 1
        Model.most = max(Model.most, Model.busy)
        self.send_response(200)
        self.end_headers()
        try:
            for _ in range(20):
                self.wfile.write(json.dumps({"message": {"content": "a"}}).encode() + b"\n")
                self.wfile.flush()
                Model.sent += 1
                time.sleep(0.01)
        except OSError:
            pass
        Model.busy -= 1

    def log_message(self, *_):
        pass


class GentleTest(unittest.TestCase):
    def setUp(self):
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Model)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.before, gentle.OLLAMA = gentle.OLLAMA, f"http://127.0.0.1:{self.server.server_port}"
        Model.busy = Model.most = Model.sent = 0

    def tearDown(self):
        gentle.OLLAMA = self.before
        self.server.shutdown()
        self.server.server_close()

    def test_one_question_at_a_time(self):
        replies = []
        threads = [threading.Thread(target=lambda: replies.append(gentle.reply({"model": "m"}))) for _ in range(3)]
        [thread.start() for thread in threads]
        [thread.join() for thread in threads]
        self.assertEqual(replies, ["a" * 20] * 3)
        self.assertEqual(Model.most, 1)

    def test_stop_ends_the_reply_and_frees_the_turn(self):
        said = []
        gentle.stop_when(lambda: len(said) > 3)
        try:
            for event in gentle.chat({"model": "m"}):
                said.append(gentle.said(event))
        finally:
            gentle.stop_when(None)
        self.assertEqual(len(said), 4)
        self.assertEqual(len(gentle.reply({"model": "m"})), 20)

    def test_builders_run_in_the_background_and_can_be_stopped(self):
        command, options = gentle.background([sys.executable, "-c", "import time; print('up', flush=True); time.sleep(30)"])
        process = subprocess.Popen(command, **options, stdout=subprocess.PIPE, text=True)
        self.assertEqual(process.stdout.readline().strip(), "up")
        process.terminate()
        self.assertNotEqual(process.wait(5), 0)
        process.stdout.close()


if __name__ == "__main__":
    unittest.main()
