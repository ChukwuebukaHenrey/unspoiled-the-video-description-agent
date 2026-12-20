"""Render the actual Sentry CLI span trees with allowlisted fields from its JSON.
This is a trace report. It does not reproduce Sentry's web interface.
"""
from pathlib import Path
import json
import re
from PIL import Image, ImageDraw, ImageFont

BASE = Path(__file__).resolve().parent
CACHE = BASE / ".local"
OUT = BASE / "evidence"
FONT = Path("/usr/share/fonts/truetype/dejavu")
REPORTS = [
    ("01-timeout", "c6b80d0e1b04417ca46a9d9c4989e7ab", "The agent returned. Its model failed.", "#ffae9a"),
    ("02-lookup", "5e8b28a6f03349b28756e98aec261ebf", "The same question, answered by dialogue search", "#92e8bd"),
    ("03-paraphrase", "6b2a674109ea495b90c126117f9aaef8", "A paraphrase still needs evidence selection", "#b7c5ff"),
    ("04-tokens", "fbfbd4988cde44f08b0fd4b1d9d8c5ce", "What a successful model lookup cost", "#f9d995"),
    ("05-follow-up", "22b3b56b282540d7a0fc002e80e7be25", "A spoken follow-up with no verified motive", "#9adaf2"),
    ("06-progressive", "70621bad46c64d0b85781b63856080d7", "Two frames recovered a partial description", "#d4e700"),
]
OPERATIONS = {
    "gen_ai.invoke_agent": {"invoke_agent Unspoiled Voice", "invoke_agent Progressive description"},
    "gen_ai.execute_tool": {"execute_tool " + name for name in (
        "transcribe_command check_scope interpret_command limit_to_playhead "
        "answer_scene resolve_follow_up read_player search_dialogue search_movie_history "
        "select_evidence speak_reply player_question sample_movie observe model_ready fit_speech"
    ).split()},
    "gen_ai.transcribe": {"transcribe speech"},
    "gen_ai.chat": {"chat Qwen3-VL-4B-Instruct-Q4_K_M", "chat Qwen3VL-4B-Instruct-Q4_K_M"},
}

def check(condition):
    if not condition:
        raise ValueError("Unrecognized trace content. Stop to verify before sharing.")

def flatten(spans):
    for span in spans:
        yield span
        yield from flatten(span.get("children") or [])

def readback(trace_id):
    raw = (CACHE / (trace_id + ".txt")).read_text()
    doc = json.loads((CACHE / (trace_id + ".json")).read_text())
    check(doc["traceId"] == trace_id and len(doc["spans"]) == 1)
    spans = list(flatten(doc["spans"]))
    tree = raw.split("─── Span Tree ───\n\n", 1)[1].split("\n\n", 1)[0].splitlines()
    check(tree[0] == "Trace — " + trace_id and len(tree) == len(spans) + 1)
    check(len(spans) == doc["spanCount"])
    for line, span in zip(tree[1:], spans):
        op, name = span["op"], span["description"]
        check(span["project_slug"] == "unspoiled" and name in OPERATIONS[op])
        check(re.fullmatch(r"[ └─├│]+" + re.escape(op + " — " + name) + r"  \([0-9.ms ]+\)  [a-f0-9]{16}", line))
        check(line.endswith(span["span_id"]))
    root = spans[0]
    data = root["data"]
    check(data["span.status"] == "ok")
    fields = [f"invoke_agent    {root['duration']:,.2f} ms    span.status = {data['span.status']}"]
    if root['description'] == 'invoke_agent Progressive description':
        check(data['progressive.sampling'] == 'shot_trial' and data['progressive.action'] == 'narrate')
        fields.append('progressive.sampling = shot_trial    progressive.action = narrate')
    else:
        check(data["voice.outcome"] in ("answered", "unknown") and data["voice.evidence"] in ("none", "dialogue"))
        fields.append(f"voice.outcome = {data['voice.outcome']}    voice.evidence = {data['voice.evidence']}")
    for span in spans:
        if span["op"] != "gen_ai.chat":
            continue
        data = span["data"]
        check(data["span.status"] in ("error", "ok"))
        fields.append(f"gen_ai.chat     {span['duration']:,.2f} ms    span.status = {data['span.status']}")
        if "gen_ai.usage.total_tokens" in data:
            values = [int(data["gen_ai.usage." + key + "_tokens"]) for key in ("input", "output", "total")]
            check(sum(values[:2]) == values[2])
            fields.append("gen_ai.usage    {} input + {} output = {} tokens".format(*values))
    return tree, fields

def render(name, trace_id, title, accent):
    tree, fields = readback(trace_id)
    heading = "UNSPOILED    /    SENTRY CLI    /    HOSTED TRACE REPORT"
    footer = "SELECTED JSON FIELDS    /    MILLISECONDS ROUNDED TO TWO DECIMALS"
    lines = [heading, title, "", *tree, "", footer, *fields]
    (OUT / (name + ".txt")).write_text("\n".join(lines) + "\n")
    heading_font = ImageFont.truetype(str(FONT / "DejaVuSans-Bold.ttf"), 23)
    title_font = ImageFont.truetype(str(FONT / "DejaVuSans-Bold.ttf"), 48)
    body_font = ImageFont.truetype(str(FONT / "DejaVuSansMono.ttf"), 27)
    width = 1700
    bottom = 204 + 43 * len(tree)
    image = Image.new("RGB", (width, bottom + 108 + 42 * len(fields)), "#101823")
    draw = ImageDraw.Draw(image)
    def line(y, text, font, color):
        check(draw.textlength(text, font=font) < width - 110)
        draw.text((54, y), text, font=font, fill=color)
    line(39, heading, heading_font, accent)
    line(84, title, title_font, "#f6f7fa")
    draw.line((54, 161, width-54, 161), fill="#5e6c80", width=2)
    for index, text in enumerate(tree):
        emphasis = "gen_ai.chat" in text or (
            name == "02-lookup" and "search_dialogue" in text or
            name == "05-follow-up" and "resolve_follow_up" in text
        )
        line(183 + 43 * index, text, body_font, accent if emphasis else "#edf1f7")
    draw.rectangle((0, bottom, width, image.height), fill="#1d293c")
    line(bottom + 24, footer, heading_font, "#becde1")
    for index, text in enumerate(fields):
        line(bottom + 67 + 42 * index, text, body_font, accent if "gen_ai." in text else "#fff")
    image.save(OUT / (name + ".png"), optimize=True)

if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    for report in REPORTS:
        render(*report)
