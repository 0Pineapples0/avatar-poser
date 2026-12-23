import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from pythonosc.udp_client import SimpleUDPClient

SITE = "https://0pineapples0.github.io"

PORT = 8765
JOINTS = ("ArmUp", "ArmFront", "ArmTwist", "Elbow", "Wrist", "LegFront", "LegSide",
          "Knee", "FootPitch", "FootTwist")
CENTER = ("SpineFront", "SpineSide", "SpineTwist", "HeadNod", "HeadTurn", "Height", "PoseMode")
ALLOWED = {f"/avatar/parameters/{side}{joint}" for side in "LR" for joint in JOINTS}
ALLOWED |= {f"/avatar/parameters/{name}" for name in CENTER}
ALLOWED |= {"/input/Vertical", "/input/Horizontal", "/input/LookHorizontal"}

vrc = SimpleUDPClient("127.0.0.1", 9000)


class Handler(BaseHTTPRequestHandler):
    def allowed(self):
        return (self.headers.get("Origin") == SITE
                and self.headers.get("Host") == f"127.0.0.1:{PORT}")

    def reply(self, code):
        self.send_response(code)
        if self.allowed():
            self.send_header("Access-Control-Allow-Origin", SITE)
            self.send_header("Access-Control-Allow-Methods", "POST")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_OPTIONS(self):
        self.reply(204 if self.allowed() else 403)

    def do_POST(self):
        if not self.allowed():
            return self.reply(403)
        length = int(self.headers.get("Content-Length", 0))
        for address, value in json.loads(self.rfile.read(length)):
            if address in ALLOWED:
                vrc.send_message(address, value if isinstance(value, bool) else float(value))
        self.reply(204)

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    print(f"Helper running for {SITE} - press Ctrl+C to quit")
    try:
        ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        for name in ("Vertical", "Horizontal", "LookHorizontal"):
            vrc.send_message(f"/input/{name}", 0.0)
        vrc.send_message("/avatar/parameters/PoseMode", "/avatar/parameters/Height", False)
