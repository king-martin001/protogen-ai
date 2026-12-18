
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro import KPipeline

# ==========================================
# PROTOGEN AI — KOKORO VOICE TESTER
# ==========================================

OUTPUT_DIR = Path(__file__).parent / "samples"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

# Same sentence for every voice so comparisons are fair.
TEXT = """
Hey, what's going on? It's Bro.

I'm here, and I'm ready to help you think things through.
Whether we're building something, solving a problem, or
just having a conversation, let's take it one step at a
time and make something brilliant.

You already know I'm on your side. Let's get to work!
"""

VOICES = [
    "am_michael",
    "am_fenrir",
    "am_puck",
    "am_liam"
]

print("=" * 50)
print("       PROTOGEN AI — KOKORO VOICE TEST")
print("=" * 50)

print("\nLoading Kokoro English pipeline...")
print("The first run may download model files.")

pipeline = KPipeline(lang_code="a")

for voice in VOICES:
    print(f"\nGenerating voice: {voice}")

    try:
        audio_chunks = []

        generator = pipeline(
            TEXT,
            voice=voice,
            speed=1.0,
            split_pattern=r"\n+"
        )

        for index, (graphemes, phonemes, audio) in enumerate(generator):
            if hasattr(audio, "detach"):
                audio = audio.detach().cpu().numpy()

            audio_chunks.append(np.asarray(audio).reshape(-1))

        if not audio_chunks:
            raise RuntimeError("No audio was generated.")

        complete_audio = np.concatenate(audio_chunks)

        output_file = OUTPUT_DIR / f"{voice}.wav"

        sf.write(
            str(output_file),
            complete_audio,
            24000
        )

        print(f"SUCCESS: {output_file}")
        print(f"Duration: {len(complete_audio) / 24000:.1f} seconds")

    except Exception as error:
        print(f"FAILED: {voice}")
        print(f"Reason: {error}")

print("\n" + "=" * 50)
print("VOICE TESTING FINISHED")
print(f"Listen to your samples in: {OUTPUT_DIR}")
print("=" * 50)
