
"""
PROTOGEN AI — LOCAL KOKORO SPEECH SERVER

Default voice: am_puck
Address: http://127.0.0.1:8765

The Kokoro model is loaded once when this server starts.
Speech requests then reuse the same loaded model.
"""

import os

# Force local Hugging Face cache usage.
# The model and voice were already downloaded during testing.
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"

import io
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np
import soundfile as sf
from kokoro import KPipeline


HOST = "127.0.0.1"
PORT = 8765
VOICE = "am_puck"
SAMPLE_RATE = 24000
MAX_TEXT_LENGTH = 200

pipeline = None
generation_lock = threading.Lock()


def generate_audio(text):
    """Generate WAV audio using the already-loaded Kokoro pipeline."""

    audio_chunks = []

    for _, _, audio in pipeline(
        text,
        voice=VOICE,
        speed=1.0
    ):
        if hasattr(audio, "detach"):
            audio = audio.detach().cpu().numpy()

        audio_chunks.append(np.asarray(audio).reshape(-1))

    if not audio_chunks:
        raise RuntimeError("Kokoro did not generate any audio.")

    complete_audio = np.concatenate(audio_chunks)

    output = io.BytesIO()

    sf.write(
        output,
        complete_audio,
        SAMPLE_RATE,
        format="WAV",
        subtype="PCM_16"
    )

    return output.getvalue()


class KokoroHandler(BaseHTTPRequestHandler):

    def send_json(self, status, payload):
        body = json.dumps(payload).encode("utf-8")

        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/health":
            return self.send_json(200, {
                "status": "ready",
                "engine": "Kokoro",
                "voice": VOICE,
                "sample_rate": SAMPLE_RATE,
                "offline": True
            })

        return self.send_json(404, {
            "error": "Endpoint not found."
        })

    def do_POST(self):
        if self.path != "/speech":
            return self.send_json(404, {
                "error": "Endpoint not found."
            })

        try:
            length = int(self.headers.get("Content-Length", "0"))

            if length <= 0 or length > 65536:
                return self.send_json(400, {
                    "error": "Invalid request size."
                })

            raw_body = self.rfile.read(length)
            data = json.loads(raw_body.decode("utf-8"))

            text = data.get("text", "")

            if not isinstance(text, str):
                return self.send_json(400, {
                    "error": "Text must be a string."
                })

            text = text.strip()

            if not text:
                return self.send_json(400, {
                    "error": "No text was provided."
                })

            if len(text) > MAX_TEXT_LENGTH:
                return self.send_json(400, {
                    "error": f"Text cannot exceed {MAX_TEXT_LENGTH} characters."
                })

            print(f"Generating Puck speech: {text[:70]}")

            # Keep model inference safe and sequential.
            with generation_lock:
                audio = generate_audio(text)

            self.send_response(200)
            self.send_header("Content-Type", "audio/wav")
            self.send_header("Content-Length", str(len(audio)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(audio)

            print("Puck speech generated successfully.")

        except BrokenPipeError:
            print("Client disconnected before audio was delivered.")

        except Exception as error:
            print("Kokoro speech error:", error)

            try:
                self.send_json(500, {
                    "error": "Kokoro speech generation failed.",
                    "details": str(error)[:500]
                })
            except Exception:
                pass

    def log_message(self, format_string, *args):
        print("[Kokoro]", format_string % args)


def main():
    global pipeline

    print("=" * 52)
    print("          PROTOGEN LOCAL VOICE ENGINE")
    print("=" * 52)
    print("Loading Kokoro model...")
    print("Selected voice:", VOICE)

    pipeline = KPipeline(lang_code="a")

    # Warm up the model and verify the selected voice is available.
    print("Preparing Puck voice...")

    with generation_lock:
        generate_audio("Hello. Protogen voice is ready.")

    server = ThreadingHTTPServer((HOST, PORT), KokoroHandler)

    print("")
    print("KOKORO VOICE ENGINE READY")
    print("Voice:", VOICE)
    print("Address: http://127.0.0.1:8765")
    print("Health: http://127.0.0.1:8765/health")
    print("Internet required: NO")
    print("=" * 52)

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping Kokoro voice engine...")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
