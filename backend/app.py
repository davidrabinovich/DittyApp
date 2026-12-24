import base64
from argparse import ArgumentParser
from io import BytesIO
from ipaddress import IPv4Address, IPv4Network
from pathlib import Path

from arrangement import lyric_limit
from flask import Flask, Response, request
from music import preview
from scipy.io.wavfile import write
from scores import SONGS
from singer import SR, render, voice
from waitress import serve

app = Flask(
    __name__,
    static_folder=str(Path(__file__).resolve().parents[1] / "frontend" / "dist"),
    static_url_path="",
)
app.json.sort_keys = False
app.config["MAX_CONTENT_LENGTH"] = 4096


@app.get("/")
def index():
    return app.send_static_file("index.html")


@app.get("/api/songs")
def songs():
    if request.args.get("details") == "1":
        return {
            song: {"title": title, "maxSyllables": lyric_limit(song)}
            for song, title in SONGS.items()
        }
    return SONGS


def wav(audio):
    buf = BytesIO()
    write(buf, SR, (audio * 32767).astype("<i2"))
    return buf.getvalue()


@app.get("/api/preview/<song>")
def preview_song(song):
    if song not in SONGS:
        return "Choose a song.", 404
    return Response(wav(preview(song)), mimetype="audio/wav")


@app.post("/api/sing")
def sing():
    data = request.get_json()
    if (
        not isinstance(data, dict)
        or not isinstance(data.get("text"), str)
        or len(data["text"]) > 180
    ):
        return "Enter up to 180 characters.", 400
    try:
        audio, words = render(data.get("song"), data["text"])
    except ValueError as error:
        return str(error), 400
    return {
        "audio": "data:audio/wav;base64,"
        + base64.b64encode(wav(audio)).decode("ascii"),
        "text": data["text"],
        "words": words,
    }


if __name__ == "__main__":
    parser = ArgumentParser(description="Run the Ditty editor and singing engine.")
    parser.add_argument("--lan-host", type=IPv4Address, help="Private Wi-Fi IPv4 address for phone testing.")
    args = parser.parse_args()
    private_ranges = ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")
    if args.lan_host and not any(args.lan_host in IPv4Network(cidr) for cidr in private_ranges):
        parser.error("--lan-host must be the PC's private Wi-Fi IPv4 address.")
    voice()
    serve(app, host=str(args.lan_host or "127.0.0.1"), port=5192, threads=1)
