#!/usr/bin/env python3
"""Builds SecureBank.pptx. Every code block is read from ../java/src, so slides match the code."""
import re
from pathlib import Path

from lxml import etree
from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LABEL_POSITION, XL_LEGEND_POSITION
from pptx.enum.shapes import MSO_CONNECTOR, MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Inches, Pt

HERE = Path(__file__).resolve().parent
SRC = HERE.parent / "java" / "src"
IMG = HERE / "img"
OUT = HERE / "SecureBank.pptx"

NAVY, PANEL, INK, MUTED, LIGHT, LINE, WHITE = "0B1020", "121A2E", "0F172A", "5B6B86", "F3F6FB", "D6DEEB", "FFFFFF"
SOFT = "93A1BD"
TEAL, TEAL_D, AMBER, AMBER_D, RED, RED_D, BLUE, BLUE_D, VIOLET = (
    "0E9F7E", "2FD6A7", "C27803", "F4B342", "E11D48", "F2546B", "3B6FE0", "6C9CFF", "7C3AED")
BODY, MONO = "Calibri", "Consolas"
C, L, R = PP_ALIGN.CENTER, PP_ALIGN.LEFT, PP_ALIGN.RIGHT
MID = MSO_ANCHOR.MIDDLE

prs = Presentation()
prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
BLANK = prs.slide_layouts[6]
warnings = []


def rgb(h):
    return RGBColor.from_string(h)


# ---------- drawing helpers ----------

def box(sl, x, y, w, h, fill=None, line=None, lw=1.0, shape=MSO_SHAPE.RECTANGLE, radius=None, dash=False):
    s = sl.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h))
    s.shadow.inherit = False
    if fill:
        s.fill.solid()
        s.fill.fore_color.rgb = rgb(fill)
    else:
        s.fill.background()
    if line:
        s.line.color.rgb = rgb(line)
        s.line.width = Pt(lw)
        if dash:
            etree.SubElement(s.line._get_or_add_ln(), qn("a:prstDash")).set("val", "dash")
    else:
        s.line.fill.background()
    if radius is not None:
        s.adjustments[0] = radius
    return s


def rbox(sl, x, y, w, h, fill=None, line=None, lw=1.0, radius=0.08, dash=False):
    return box(sl, x, y, w, h, fill, line, lw, MSO_SHAPE.ROUNDED_RECTANGLE, radius, dash)


def runs_into(para, content, size, color, bold, font, italic=False):
    items = [(content, {})] if isinstance(content, str) else content
    for item in items:
        t, o = (item, {}) if isinstance(item, str) else item
        run = para.add_run()
        run.text = t
        f = run.font
        f.size = Pt(o.get("size", size))
        f.bold = o.get("bold", bold)
        f.italic = o.get("italic", italic)
        f.name = o.get("font", font)
        f.color.rgb = rgb(o.get("color", color))


def text(sl, x, y, w, h, content, size=16, color=INK, bold=False, font=BODY, align=L, anchor=MSO_ANCHOR.TOP,
         italic=False, after=0, bullets=None, wrap=True):
    """content: a string, or a list of paragraphs; a paragraph is a string or a list of (text, opts) runs."""
    tb = sl.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = wrap
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = anchor
    paras = [content] if isinstance(content, str) else content
    for i, p in enumerate(paras):
        para = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        para.alignment = align
        if after:
            para.space_after = Pt(after)
        if bullets:
            pPr = para._p.get_or_add_pPr()
            pPr.set("marL", str(Inches(0.25)))
            pPr.set("indent", str(-Inches(0.25)))
            etree.SubElement(etree.SubElement(pPr, qn("a:buClr")), qn("a:srgbClr")).set("val", bullets)
            etree.SubElement(pPr, qn("a:buFont")).set("typeface", "Arial")
            etree.SubElement(pPr, qn("a:buChar")).set("char", "\u2022")
        runs_into(para, p, size, color, bold, font, italic)
    return tb


def shape_text(s, content, size=12, color=INK, bold=False, font=BODY, align=C, anchor=MID):
    tf = s.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = Inches(0.05)
    tf.margin_top = tf.margin_bottom = Inches(0.02)
    tf.vertical_anchor = anchor
    paras = [content] if isinstance(content, str) else content
    for i, p in enumerate(paras):
        para = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        para.alignment = align
        runs_into(para, p, size, color, bold, font)
    return s


def pill(sl, x, y, w, label, color, size=12, h=0.34, fill=None, text_color=None):
    s = rbox(sl, x, y, w, h, fill=fill, line=color, lw=1.25, radius=0.5)
    return shape_text(s, label, size, text_color or color, True)


def dot(sl, cx, cy, d, fill, label="", size=11, color=WHITE, line=None, lw=1.5, font=BODY):
    s = box(sl, cx - d / 2, cy - d / 2, d, d, fill=fill, line=line, lw=lw, shape=MSO_SHAPE.OVAL)
    if label:
        tf = s.text_frame
        tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
        shape_text(s, label, size, color, True, font)
    return s


def arrow(sl, x1, y1, x2, y2, color=MUTED, w=1.5, head=True, dash=False):
    c = sl.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(x1), Inches(y1), Inches(x2), Inches(y2))
    c.line.color.rgb = rgb(color)
    c.line.width = Pt(w)
    ln = c.line._get_or_add_ln()
    if dash:
        etree.SubElement(ln, qn("a:prstDash")).set("val", "dash")
    if head:
        tail = etree.SubElement(ln, qn("a:tailEnd"))
        tail.set("type", "triangle")
        tail.set("w", "med")
        tail.set("len", "med")
    return c


def table(sl, x, y, col_w, rows, size=13, row_h=0.5, mono_cols=(), header=NAVY, first_bold=False):
    gf = sl.shapes.add_table(len(rows), len(col_w), Inches(x), Inches(y), Inches(sum(col_w)), Inches(row_h * len(rows)))
    t = gf.table
    for j, w in enumerate(col_w):
        t.columns[j].width = Inches(w)
    for i, row in enumerate(rows):
        t.rows[i].height = Inches(row_h)
        for j, val in enumerate(row):
            c = t.cell(i, j)
            c.fill.solid()
            c.fill.fore_color.rgb = rgb(header if i == 0 else (WHITE if i % 2 else LIGHT))
            c.margin_left = c.margin_right = Inches(0.12)
            c.margin_top = c.margin_bottom = Inches(0.04)
            c.vertical_anchor = MID
            para = c.text_frame.paragraphs[0]
            runs_into(para, val, size if i else size - 1, WHITE if i == 0 else INK,
                      i == 0 or (first_bold and j == 0), MONO if (i and j in mono_cols) else BODY)
    return gf


def picture(sl, path, x, y, w, border="26324D"):
    pic = sl.shapes.add_picture(str(path), Inches(x), Inches(y), width=Inches(w))
    pic.line.color.rgb = rgb(border)
    pic.line.width = Pt(1.5)
    return pic


# ---------- Java code blocks ----------

KW = set("public private protected static final class new return if else for while void int long double "
         "boolean char null true false this throw extends implements enum try catch break continue super".split())
TOK = re.compile(r"(?P<com>//.*$|/\*.*?\*/)|(?P<str>\"(?:\\.|[^\"\\])*\"|'(?:\\.|[^'\\])')|(?P<ann>@\w+)"
                 r"|(?P<num>\b\d[\d_]*(?:\.\d+)?\b)|(?P<id>[A-Za-z_]\w*)|(?P<ws>\s+)|(?P<op>.)")
COL = dict(com="7C8BA6", str="FCD34D", ann="FB923C", num="FDA4AF", kw="C4A1FF", type="7DD3FC",
           call="5EEAD4", id="E2E8F0", ws="E2E8F0", op="CBD5E1")


def java_tokens(line):
    out = []
    for m in TOK.finditer(line):
        kind, t = m.lastgroup, m.group()
        if kind == "id":
            rest = line[m.end():].lstrip()
            kind = "kw" if t in KW else "type" if t[0].isupper() else "call" if rest.startswith("(") else "id"
        out.append((t, kind))
    return out


def method(file, signature):
    """Source of the method whose header contains `signature`, with its annotation and one-line doc comment."""
    lines = (SRC / file).read_text().split("\n")
    i = next(k for k, line in enumerate(lines) if signature in line)
    start = i
    while start > 0:
        above = lines[start - 1].strip()
        if above.startswith("@") or (above.startswith("/**") and above.endswith("*/")) or above.startswith("//"):
            start -= 1
        else:
            break
    depth, end, opened = 0, i, False
    for k in range(i, len(lines)):
        depth += lines[k].count("{") - lines[k].count("}")
        opened = opened or "{" in lines[k]
        if opened and depth <= 0:
            end = k
            break
    block = lines[start:end + 1]
    indent = min(len(l) - len(l.lstrip()) for l in block if l.strip())
    return "\n".join(l[indent:] for l in block)


def code(sl, x, y, w, src, filename, size=12):
    lines = src.split("\n")
    line_h = size * 1.18 / 72
    h = 0.55 + len(lines) * line_h + 0.15
    rbox(sl, x, y, w, h, fill=NAVY, radius=0.03)
    for i, col in enumerate([RED_D, AMBER_D, TEAL_D]):
        dot(sl, x + 0.25 + i * 0.2, y + 0.22, 0.11, col)
    text(sl, x + 0.9, y + 0.1, w - 1.1, 0.25, filename, size=11, color=SOFT, font=MONO)
    tb = sl.shapes.add_textbox(Inches(x + 0.25), Inches(y + 0.48), Inches(w - 0.4), Inches(h - 0.55))
    tf = tb.text_frame
    tf.word_wrap = False
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    for i, line in enumerate(lines):
        para = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        para.line_spacing = 1.0
        for t, kind in java_tokens(line) or [(" ", "ws")]:
            run = para.add_run()
            run.text = t
            f = run.font
            f.name, f.size, f.italic = MONO, Pt(size), kind == "com"
            f.color.rgb = rgb(COL[kind])
    widest = max(len(l) for l in lines) * size * 0.6 / 72
    if widest > w - 0.45:
        warnings.append(f"{filename}: code {widest:.2f}in wide in a {w - 0.45:.2f}in box")
    if y + h > 6.95:
        warnings.append(f"{filename}: code ends at {y + h:.2f}in, past the footer")
    return y + h


# ---------- slide frames ----------

def new_slide(kicker, title, notes, dark=False):
    sl = prs.slides.add_slide(BLANK)
    sl.background.fill.solid()
    sl.background.fill.fore_color.rgb = rgb(NAVY if dark else WHITE)
    if kicker:
        text(sl, 0.6, 0.38, 11, 0.3, kicker.upper(), size=12, color=TEAL_D if dark else TEAL, bold=True)
    if title:
        text(sl, 0.6, 0.64, 12.1, 0.7, title, size=30, color=WHITE if dark else INK, bold=True)
    n = len(prs.slides._sldIdLst)
    if n > 1:
        text(sl, 0.6, 7.03, 6, 0.25, "SecureBank  \u00b7  Data Structures  \u00b7  Section 2, Group 2", size=10,
             color=SOFT if dark else MUTED)
        text(sl, 11.73, 7.03, 1.0, 0.25, str(n), size=10, color=SOFT if dark else MUTED, align=R)
    sl.notes_slide.notes_text_frame.text = notes
    return sl


def ds_chips(sl, x, y, labels, dark=False, size=11, h=0.3):
    for label, color in labels:
        w = 0.22 + len(label) * size * 0.55 / 72
        pill(sl, x, y, w, label, color, size=size, h=h, fill=PANEL if dark else WHITE)
        x += w + 0.1
    return x


# ===================================================================== slides

# 1. Title
sl = new_slide(None, None, "Hello, we are group 2. Our project joins two topics from the list: number 8, banking "
               "transaction management, and number 3, cyberattack detection. Today every banking request is also a "
               "possible attack, so we built one system that does both.", dark=True)
s = rbox(sl, 0.6, 0.65, 0.72, 0.72, fill=TEAL_D, radius=0.22)
shape_text(s, "SB", 20, NAVY, True)
text(sl, 0.6, 1.85, 6.2, 0.3, "DATA STRUCTURES  \u00b7  TERM PROJECT  \u00b7  TOPICS 8 + 3", size=13, color=TEAL_D, bold=True)
text(sl, 0.6, 2.2, 6.2, 1.1, "SecureBank", size=64, color=WHITE, bold=True)
text(sl, 0.6, 3.4, 5.9, 1.0, "Banking transactions with real-time cyberattack detection", size=24, color="C9D3E6")
ds_chips(sl, 0.6, 4.65, [("Queue", TEAL_D), ("Stack", BLUE_D), ("Hash table", AMBER_D), ("Trie", RED_D),
                         ("Graph", "A78BFA")], dark=True, size=12, h=0.36)
for i, (name, sid) in enumerate([("Dhafer Hamza Sfaxi", "240504529"), ("Phoo Thet Chal", "240504505")]):
    text(sl, 0.6, 5.35 + i * 0.4, 6.2, 0.35, [[(name + "  ", {"bold": True}), (sid, {"color": SOFT, "font": MONO, "size": 14})]],
         size=16, color=WHITE)
text(sl, 0.6, 6.25, 6.2, 0.3, "Section 2  \u00b7  Group 2  \u00b7  Atlas University  \u00b7  Software Engineering  \u00b7  Fall 2026",
     size=12, color=SOFT)
picture(sl, IMG / "ops.png", 6.95, 0.95, 5.6)
picture(sl, IMG / "map.png", 8.3, 3.85, 4.43)

# 2. Problem
sl = new_slide("The problem", "Every bank transaction is also a security event",
               "Topic 8 asks for queues, stacks and hash tables to run transactions. Topic 3 asks for hash tables, "
               "graphs and tries to catch attacks. In a real bank these are the same requests, so we put both in "
               "one pipeline: nothing touches a balance before the detector scores it.")
for x, topic, name, desc, chips in [
    (0.6, "TOPIC 8", "Banking transactions", "Serve requests in order, keep the history, undo mistakes.",
     [("Queue", TEAL), ("Stack", BLUE), ("Hash table", AMBER)]),
    (3.85, "TOPIC 3", "Cyberattack detection", "Spot bad IPs, injected payloads and account takeover.",
     [("Hash table", AMBER), ("Graph", VIOLET), ("Trie", RED)]),
]:
    rbox(sl, x, 1.65, 3.05, 2.35, fill=LIGHT, radius=0.06)
    text(sl, x + 0.25, 1.85, 2.6, 0.25, topic, size=11, color=MUTED, bold=True)
    text(sl, x + 0.25, 2.12, 2.6, 0.4, name, size=19, bold=True)
    text(sl, x + 0.25, 2.6, 2.6, 0.7, desc, size=13, color=MUTED)
    ds_chips(sl, x + 0.25, 3.45, chips, size=10.5, h=0.28)
arrow(sl, 2.12, 4.05, 2.9, 4.5, TEAL, 2)
arrow(sl, 5.38, 4.05, 4.6, 4.5, TEAL, 2)
rbox(sl, 0.6, 4.6, 6.3, 1.95, fill=NAVY, radius=0.06)
text(sl, 0.9, 4.82, 5.8, 0.45, "SecureBank", size=22, color=WHITE, bold=True)
text(sl, 0.9, 5.3, 5.8, 0.9, "One pipeline: the detector scores every request before the bank touches a balance, "
     "and every applied transaction can be undone.", size=14, color="C9D3E6")
text(sl, 7.45, 1.65, 5.2, 0.35, "Who uses it", size=17, bold=True)
for i, (letter, color, who, need) in enumerate([
    ("C", TEAL, "Customer", "sends deposits, withdrawals, transfers"),
    ("O", BLUE, "Bank operator", "processes the queue, undoes mistakes"),
    ("A", RED, "Fraud analyst", "reads alerts, traces attackers"),
]):
    y = 2.15 + i * 0.62
    dot(sl, 7.67, y + 0.22, 0.44, color, letter, 14)
    text(sl, 8.05, y, 4.7, 0.5, [[(who + "  ", {"bold": True}), (need, {"color": MUTED})]], size=14)
text(sl, 7.45, 4.15, 5.2, 0.35, "Requirements", size=17, bold=True)
text(sl, 7.45, 4.6, 5.25, 2.1, [
    "Serve requests first come, first served",
    "Undo the latest transaction safely",
    "Find any account instantly",
    "Block known-bad IPs and attack payloads",
    "Trace everything an attacker touched",
], size=14, after=6, bullets=TEAL)

# 3. Architecture
sl = new_slide("Architecture", "One request, one pipeline",
               "Follow one request from left to right. It waits in the queue. The detector runs four checks, each "
               "on its own structure. ALLOW and FLAG go to the bank, which finds the accounts in a hash table and "
               "pushes the transaction on the history stack. BLOCK goes to the alert list and never moves money.")
Y = 2.0
stages = [
    (0.6, 1.45, "Request", "client sends", "form / scenario", None),
    (2.4, 1.6, "Pending", "Queue", "circular array, FIFO", TEAL),
    (9.4, 1.5, "Bank", "Hash table", "id \u2192 account", AMBER),
    (11.25, 1.45, "History", "Stack", "undo = pop", BLUE),
]
for x, w, name, ds, sub, col in stages:
    rbox(sl, x, Y + 0.55, w, 1.9, fill=LIGHT, line=col or LINE, lw=1.5, radius=0.08)
    text(sl, x, Y + 0.75, w, 0.35, name, size=16, bold=True, align=C)
    if col:
        pill(sl, x + 0.15, Y + 1.2, w - 0.3, ds, col, size=11.5, h=0.32, fill=WHITE)
    else:
        text(sl, x, Y + 1.22, w, 0.3, ds, size=12, color=MUTED, align=C)
    text(sl, x + 0.05, Y + 1.7, w - 0.1, 0.6, sub, size=11.5, color=MUTED, align=C)
rbox(sl, 4.35, 1.65, 3.2, 3.6, fill=NAVY, radius=0.05)
text(sl, 4.55, 1.8, 2.8, 0.35, "Fraud detector", size=16, color=WHITE, bold=True)
for i, (ds, what, col) in enumerate([
    ("Trie", "IP in a blocked range?", RED_D),
    ("Trie", "attack text in memo?", RED_D),
    ("Queue + Hash", "> 5 requests in 10 s?", TEAL_D),
    ("Graph", "IP on 3+ accounts?", "A78BFA"),
]):
    y = 2.3 + i * 0.7
    rbox(sl, 4.55, y, 2.8, 0.58, fill=PANEL, line="26324D", radius=0.12)
    text(sl, 4.7, y + 0.06, 2.6, 0.25, ds, size=11, color=col, bold=True)
    text(sl, 4.7, y + 0.29, 2.6, 0.25, what, size=11.5, color="E2E8F0")
for i, (v, col) in enumerate([("ALLOW", TEAL), ("FLAG", AMBER), ("BLOCK", RED)]):
    pill(sl, 7.9, 2.45 + i * 0.62, 1.15, v, col, size=12, h=0.4, fill=WHITE)
arrow(sl, 2.05, Y + 1.5, 2.4, Y + 1.5, MUTED, 2)
arrow(sl, 4.0, Y + 1.5, 4.35, Y + 1.5, MUTED, 2)
arrow(sl, 7.55, 3.27, 7.9, 3.27, MUTED, 2)
arrow(sl, 9.05, 2.65, 9.4, 3.1, TEAL, 2)
arrow(sl, 9.05, 3.27, 9.4, 3.4, AMBER, 2)
arrow(sl, 10.9, Y + 1.5, 11.25, Y + 1.5, MUTED, 2)
arrow(sl, 8.47, 4.25, 8.47, 5.05, RED, 2)
rbox(sl, 7.62, 5.05, 1.7, 0.75, fill="FDECEF", line=RED, lw=1.25, radius=0.12)
text(sl, 7.62, 5.12, 1.7, 0.3, "Alerts", size=14, bold=True, color=RED, align=C)
text(sl, 7.62, 5.42, 1.7, 0.3, "no money moves", size=11, color=MUTED, align=C)
rbox(sl, 0.6, 6.05, 12.13, 0.7, fill=LIGHT, radius=0.2)
text(sl, 0.85, 6.05, 11.7, 0.7, [[("Cost of one request:  ", {"bold": True}),
     ("1 enqueue + 2 trie walks + 2 hash lookups + 1 graph update + 1 push.  ", {}),
     ("Nothing grows with the number of accounts.", {"color": TEAL, "bold": True})]], size=14, anchor=MID)

# 4. Selection
sl = new_slide("Data structure selection", "Why these structures, and what we rejected",
               "For each need we picked the structure whose key operation does not grow with the data. The right "
               "column is the comparison the brief asks for: the simple alternative and why it loses.")
table(sl, 0.6, 1.6, [3.0, 2.45, 2.35, 4.33], [
    ["Need", "Our structure", "Key operation", "Alternative we rejected"],
    ["Serve requests in arrival order", "Queue (circular array)", "O(1) enqueue / dequeue",
     "ArrayList.remove(0) shifts every element: O(n)"],
    ["Undo the latest transaction", "Stack (linked list)", "O(1) push / pop",
     "Search a log for the newest entry: O(n)"],
    ["Find an account or IP counters", "Hash table (chaining)", "O(1) average get / put",
     "Linear array O(n); sorted array + binary search O(log n) but O(n) insert"],
    ["Match IP ranges and attack text", "Trie", "O(L) per IP, L \u2264 16",
     "Test every rule: O(N \u00b7 L). A hash table cannot match prefixes"],
    ["Link IPs to accounts, trace attackers", "Graph (adjacency lists) + BFS", "O(V + E) search",
     "Adjacency matrix: O(V\u00b2) memory for a very sparse graph"],
], size=13, row_h=0.78, first_bold=True)
rbox(sl, 0.6, 6.4, 12.13, 0.45, fill=LIGHT, radius=0.3)
text(sl, 0.85, 6.4, 11.7, 0.45, [[("Rule from the brief: ", {"bold": True}),
     ("we wrote every structure ourselves. No HashMap, ArrayList, Map or Set anywhere.", {})]], size=13, anchor=MID)

# 5. Queue
sl = new_slide("Queue  \u00b7  circular array", "Requests are served in the order they arrive",
               "The queue never shifts elements. front points at the oldest request, and rear is computed with a "
               "modulo, so the array wraps around. When it is full, grow copies it into an array twice as big, "
               "which keeps enqueue O(1) amortized. The same class runs the 10-second window per IP and the BFS.")
code(sl, 0.6, 1.6, 7.3, method("ArrayQueue.java", "public void enqueue(T x)") + "\n\n"
     + method("ArrayQueue.java", "public T dequeue()"), "ArrayQueue.java", 12)
X0, CW = 8.3, 0.5
text(sl, X0, 1.62, 4.4, 0.3, "8 slots, front = 6, size = 4", size=13, bold=True)
fill_ids = {6: "T013", 7: "T014", 0: "T015", 1: "T016"}
for i in range(8):
    x = X0 + i * (CW + 0.05)
    text(sl, x, 2.0, CW, 0.22, str(i), size=10, color=MUTED, align=C)
    filled = i in fill_ids
    s = rbox(sl, x, 2.25, CW, 0.72, fill=LIGHT if filled else WHITE, line=TEAL if filled else LINE, lw=1.25,
             radius=0.12, dash=not filled)
    if filled:
        shape_text(s, fill_ids[i], 9.5, INK, True, MONO)
text(sl, X0 + 6 * 0.55 - 0.15, 3.03, 0.8, 0.25, "front", size=11, color=TEAL, bold=True, align=C)
text(sl, X0 + 1 * 0.55 - 0.15, 3.03, 0.8, 0.25, "rear", size=11, color=BLUE, bold=True, align=C)
cx7, cx0 = X0 + 7 * 0.55 + CW / 2, X0 + CW / 2
arrow(sl, cx7, 2.97, cx7, 3.55, VIOLET, 1.75, head=False)
arrow(sl, cx7, 3.55, cx0, 3.55, VIOLET, 1.75, head=False)
arrow(sl, cx0, 3.55, cx0, 3.0, VIOLET, 1.75)
text(sl, X0 + 1.2, 3.6, 2.0, 0.25, "wraps to index 0", size=11, color=VIOLET, bold=True, align=C)
rbox(sl, X0, 4.05, 4.4, 0.5, fill=NAVY, radius=0.2)
text(sl, X0, 4.05, 4.4, 0.5, "rear = (front + size) % capacity", size=14, color=TEAL_D, font=MONO, align=C, anchor=MID)
text(sl, X0, 4.8, 4.4, 2.0, [
    "No element ever moves: O(1)",
    "Full? grow() doubles the array: O(1) amortized",
    "Reused for the 10-second window per IP and the BFS frontier",
], size=14, after=8, bullets=TEAL)

# 6. Stack
sl = new_slide("Stack  \u00b7  linked list", "Undo pops the newest transaction first",
               "Every applied transaction is pushed. Undo pops the top one and moves the money back. If the money is "
               "already gone, for example the customer spent it, the undo fails and we push the transaction back, "
               "so no balance can go negative. Both operations are O(1).")
end = code(sl, 0.6, 1.55, 7.3, method("LinkedStack.java", "public T pop()"), "LinkedStack.java", 12)
code(sl, 0.6, end + 0.15, 7.3, method("Bank.java", "public String undoLast()"), "Bank.java", 12)
text(sl, 9.2, 1.62, 3.5, 0.3, "History after the attack wave", size=13, bold=True)
for i, (tid, what, col) in enumerate([("T011", "transfer 9,500", AMBER), ("T010", "withdraw 1,200", AMBER),
                                       ("T009", "transfer 500", AMBER), ("T008", "withdraw 800", TEAL)]):
    y = 2.35 + i * 0.68
    s = rbox(sl, 9.2, y, 2.7, 0.58, fill=LIGHT if i else "FFF4DE", line=col, lw=1.5 if i == 0 else 1, radius=0.15)
    shape_text(s, [[(tid + "  ", {"font": MONO, "bold": True}), (what, {"color": MUTED})]], 12.5)
text(sl, 8.2, 1.72, 1.0, 0.25, "push()", size=12, color=TEAL, bold=True, font=MONO)
arrow(sl, 11.95, 2.64, 12.6, 2.1, BLUE, 2)
text(sl, 11.5, 1.85, 1.2, 0.25, "pop()", size=12, color=BLUE, bold=True, font=MONO, align=R)
arrow(sl, 8.4, 2.0, 9.15, 2.5, TEAL, 2)
rbox(sl, 8.3, 5.12, 4.43, 0.62, fill=NAVY, radius=0.15)
text(sl, 8.45, 5.12, 4.2, 0.62, [[("push(tx): ", {"color": TEAL_D, "bold": True}),
     ("top = new Node<>(tx, top);", {"color": "E2E8F0"})]], size=12.5, font=MONO, anchor=MID)
rbox(sl, 8.3, 5.88, 4.43, 0.98, fill=LIGHT, radius=0.08)
text(sl, 8.5, 5.96, 4.05, 0.85, [[("Safe undo  ", {"bold": True, "color": RED}),
     ("Undo checks the balance first. If the money is already spent, the transaction goes back on the stack.", {})]], size=13)

# 7. Hash table
sl = new_slide("Hash table  \u00b7  separate chaining", "One lookup, however many accounts we have",
               "We hash the key with the same formula as Java's String.hashCode, then take it modulo the number of "
               "buckets. Keys that land in the same bucket form a short linked list. When the table is more than "
               "75 percent full it doubles and re-hashes, so chains stay short and get is O(1) on average.")
code(sl, 0.6, 1.55, 7.3, method("HashTable.java", "private int hash(String key)") + "\n\n"
     + method("HashTable.java", "public void put(String key, V value)") + "\n\n"
     + method("HashTable.java", "public V get(String key)"), "HashTable.java", 11.5)
text(sl, 8.3, 1.62, 4.4, 0.3, "IP table after the attack (16 buckets)", size=13, bold=True)
rows = [("0", []), ("1", ["31.223.8.77"]), ("2", ["198.51.100.23", "46.1.90.15"]), ("\u22ee", None),
        ("9", ["78.172.3.3", "95.10.220.4"]), ("10", ["88.241.90.4", "88.241.17.32"]),
        ("13", ["185.220.101.7", "203.0.113.50"])]
for i, (idx, chain) in enumerate(rows):
    y = 2.1 + i * 0.5
    if chain is None:
        text(sl, 8.3, y, 0.55, 0.4, idx, size=14, color=MUTED, align=C)
        continue
    s = box(sl, 8.3, y, 0.55, 0.4, fill=NAVY)
    shape_text(s, idx, 11, WHITE, True, MONO)
    if not chain:
        text(sl, 9.0, y + 0.05, 1, 0.3, "null", size=11, color=MUTED, font=MONO)
    x = 8.85
    for j, key in enumerate(chain):
        arrow(sl, x, y + 0.2, x + 0.22, y + 0.2, MUTED, 1.25)
        col = AMBER if len(chain) > 1 else LINE
        s = rbox(sl, x + 0.22, y + 0.03, 1.55, 0.34, fill=LIGHT, line=col, radius=0.25)
        shape_text(s, key, 10.5, INK, False, MONO)
        x += 1.77
text(sl, 8.3, 5.65, 4.43, 1.1, [
    [("Amber = collision: ", {"bold": True, "color": AMBER}), ("both keys hashed to one bucket, so they share a chain.", {})],
    [("Load 10 / 16 = 0.63. ", {"bold": True}), ("Above 0.75 the array doubles.", {})],
], size=12.5, after=4)

# 8. Trie
sl = new_slide("Trie  \u00b7  IP blacklist and attack patterns", "A lookup costs the length of the IP, not the size of the list",
               "Each blocked range is stored as a path of characters ending in a dot, so 203.0.113. only matches "
               "whole octets. To check an IP we walk one character per step and stop at the first node that ends "
               "a rule. With 3 rules or 50,000 rules the walk is at most 16 steps. The same class with a printable-"
               "ASCII alphabet scans memo text for SQL injection, XSS and Log4Shell patterns.")
code(sl, 0.6, 1.55, 7.3, method("Trie.java", "public void insert(String word, String label)") + "\n\n"
     + method("Trie.java", "public String matchAt(String text, int from)"), "Trie.java", 11.5)
text(sl, 8.3, 1.62, 4.4, 0.3, "Our blacklist trie (3 rules, 33 nodes)", size=13, bold=True)
X0, ST, D = 8.42, 0.335, 0.27
root_y = 3.35


def trie_row(chars, x, y, prev, col, end_col):
    for k, ch in enumerate(chars):
        cx = x + k * ST
        arrow(sl, prev[0], prev[1], cx, y, col, 1.25, head=False)
        last = k == len(chars) - 1
        dot(sl, cx, y, D, end_col if last else WHITE, ch, 10, WHITE if last else INK, line=col, lw=1.25, font=MONO)
        prev = (cx, y)


dot(sl, X0, root_y, 0.32, NAVY, "", 9)
text(sl, X0 - 0.3, root_y + 0.2, 0.6, 0.25, "root", size=10, color=MUTED, align=C)
dot(sl, X0 + ST, 2.75, D, WHITE, "1", 10, INK, line=MUTED, lw=1.25, font=MONO)
arrow(sl, X0, root_y, X0 + ST, 2.75, MUTED, 1.25, head=False)
trie_row("85.220.101.", X0 + 2 * ST, 2.4, (X0 + ST, 2.75), MUTED, RED)
trie_row("92.0.2.66.", X0 + 2 * ST, 3.1, (X0 + ST, 2.75), MUTED, RED)
trie_row("203.0.113.", X0 + ST, 4.0, (X0, root_y), TEAL, RED)
text(sl, 9.6, 2.58, 3.1, 0.2, "anonymizer exit nodes", size=10, color=MUTED, align=R)
text(sl, 9.6, 3.28, 3.1, 0.2, "reported phishing host", size=10, color=MUTED, align=R)
text(sl, 9.6, 4.18, 3.1, 0.2, "botnet range", size=10, color=MUTED, align=R)
text(sl, 8.3, 4.5, 4.4, 0.3, [[("Walk for 203.0.113.50: ", {"bold": True}), ("10 steps \u2192 BLOCK", {"color": RED, "bold": True})]], size=12.5)
rbox(sl, 8.3, 5.0, 2.12, 1.7, fill=NAVY, radius=0.08)
text(sl, 8.45, 5.1, 1.85, 0.6, "\u2264 16", size=30, color=TEAL_D, bold=True)
text(sl, 8.45, 5.75, 1.85, 0.9, "steps per IP check, whatever the number of rules", size=11.5, color="C9D3E6")
rbox(sl, 10.6, 5.0, 2.13, 1.7, fill=LIGHT, radius=0.08)
text(sl, 10.75, 5.1, 1.85, 1.55, [[("Same class, ", {"bold": True}), ("95-char alphabet, scans memos for ", {}),
     ("union select", {"font": MONO, "size": 11}), (", ", {}), ("<script", {"font": MONO, "size": 11}),
     (", ", {}), ("${jndi:", {"font": MONO, "size": 11})]], size=11.5)

# 9. Graph
sl = new_slide("Graph  \u00b7  adjacency lists + BFS", "Following the attacker through the network",
               "Every request adds an edge between the client IP and the account it touched; transfers also link two "
               "accounts. The degree of an IP is how many accounts it touched, which catches credential stuffing. "
               "BFS from the attacker finds every account it reached and every other IP that used those accounts: "
               "the list of customers to warn.")
code(sl, 0.6, 1.55, 7.3, method("Graph.java", "public ArrayQueue<String> bfs(String start)"), "Graph.java", 12)
text(sl, 8.3, 1.62, 4.4, 0.3, "BFS from 198.51.100.23 (numbers = visit order)", size=13, bold=True)
ax, ay = 8.65, 4.15
accts = [("ACC-1001", 6), ("ACC-1002", 5), ("ACC-1003", 4), ("ACC-1004", 2), ("ACC-1005", 3), ("ACC-1006", 1)]
for i, (name, order) in enumerate(accts):
    y = 2.3 + i * 0.68
    arrow(sl, ax, ay, 10.0, y, RED, 1.5, head=False)
    for k in range(2 if i in (0, 5) else 1):
        arrow(sl, 10.0, y, 12.45, y - 0.14 + k * 0.28, LINE, 1, head=False)
        dot(sl, 12.45, y - 0.14 + k * 0.28, 0.14, TEAL)
for i, (name, order) in enumerate(accts):
    y = 2.3 + i * 0.68
    dot(sl, 10.0, y, 0.42, BLUE, str(order), 12)
    text(sl, 10.3, y - 0.14, 1.5, 0.28, name, size=11.5, font=MONO, bold=True)
dot(sl, ax, ay, 0.62, RED, "0", 16, line=WHITE)
text(sl, 7.95, ay + 0.4, 0.95, 0.25, "attacker IP", size=11, color=RED, bold=True, align=C)
text(sl, 11.45, 6.45, 1.3, 0.3, "+ 9 other IPs", size=11, color=TEAL, bold=True, align=R)
rbox(sl, 8.3, 6.35, 3.05, 0.5, fill=LIGHT, radius=0.3)
text(sl, 8.3, 6.35, 3.05, 0.5, "16 nodes reached: who to warn", size=12, bold=True, align=C, anchor=MID)

# 10. Detection
sl = new_slide("Putting it together", "assess(): five checks, one risk score",
               "This is the heart of the project. Each numbered block uses one structure from the previous slides. "
               "Points add up; 70 or more blocks the request, 40 to 69 lets it through but raises an alert for the "
               "analyst.")
code(sl, 0.6, 1.42, 8.05, method("FraudDetector.java", "public Risk assess(Transaction tx)"), "FraudDetector.java", 10.5)
text(sl, 8.95, 1.5, 3.8, 0.3, "Scoring rules", size=15, bold=True)
for i, (rule, pts, ds, col) in enumerate([
    ("IP in blocked range", "+100", "Trie", RED), ("Attack text in memo", "+80", "Trie", RED),
    ("> 5 requests in 10 s", "+40", "Queue", TEAL), ("IP on 3+ accounts", "+40", "Graph", VIOLET),
    ("Amount \u2265 10,000", "+20", "Rule", MUTED),
]):
    y = 1.95 + i * 0.56
    rbox(sl, 8.95, y, 3.78, 0.46, fill=LIGHT, radius=0.2)
    text(sl, 9.1, y, 2.0, 0.46, rule, size=12.5, anchor=MID)
    text(sl, 10.95, y, 0.65, 0.46, pts, size=13, bold=True, font=MONO, align=R, anchor=MID)
    pill(sl, 11.72, y + 0.09, 0.9, ds, col, size=10, h=0.28, fill=WHITE)
text(sl, 8.95, 4.95, 3.8, 0.3, "Verdict", size=15, bold=True)
for x, w, label, rng, col in [(8.95, 1.15, "ALLOW", "0-39", TEAL), (10.15, 1.15, "FLAG", "40-69", AMBER),
                              (11.35, 1.38, "BLOCK", "70+", RED)]:
    s = box(sl, x, 5.4, w, 0.55, fill=col)
    shape_text(s, label, 13, WHITE, True)
    text(sl, x, 6.02, w, 0.25, rng, size=11.5, color=MUTED, align=C)
text(sl, 8.95, 6.35, 3.8, 0.5, "FLAG: money moves, analyst alerted", size=11.5, color=MUTED)

# 11. Attack replay
sl = new_slide("Results", "Replaying the attack wave: detection escalates",
               "These are the real scores from the demo. One unknown IP tries six accounts in three seconds. The "
               "first two look normal. From the third account the graph flags it, and at the sixth request the "
               "time window adds the burst: blocked. The last four are stopped on the first try by the tries.")
seq = [("WIT 900", 0, "ALLOW", "clean"), ("WIT 800", 0, "ALLOW", "clean"), ("TRA 500", 40, "FLAG", "3 accounts"),
       ("WIT 1,200", 40, "FLAG", "4 accounts"), ("TRA 9,500", 40, "FLAG", "5 accounts"),
       ("WIT 3,000", 80, "BLOCK", "burst + 6 accts"), ("TRA 5,000", 100, "BLOCK", "botnet range"),
       ("TRA 50", 80, "BLOCK", "SQL injection"), ("DEP 10", 80, "BLOCK", "XSS"), ("WIT 50", 100, "BLOCK", "anonymizer")]
VC = {"ALLOW": TEAL, "FLAG": AMBER, "BLOCK": RED}
x0, step, ty = 1.05, 1.25, 3.25
arrow(sl, x0 - 0.3, ty, x0 + 9 * step + 0.4, ty, LINE, 2, head=False)
for i, (req, score, verdict, why) in enumerate(seq):
    cx = x0 + i * step
    text(sl, cx - 0.6, 2.35, 1.2, 0.25, f"#{i + 1}", size=11, color=MUTED, bold=True, align=C)
    text(sl, cx - 0.6, 2.58, 1.2, 0.25, req, size=11, color=MUTED, align=C, font=MONO)
    dot(sl, cx, ty, 0.72, VC[verdict], str(score), 16)
    text(sl, cx - 0.62, 3.7, 1.24, 0.25, verdict, size=12, color=VC[verdict], bold=True, align=C)
    text(sl, cx - 0.62, 3.95, 1.24, 0.5, why, size=10.5, color=INK, align=C)
box(sl, x0 - 0.4, 1.85, 5 * step + 0.8, 0.04, fill=VIOLET)
text(sl, x0 - 0.4, 1.5, 5 * step + 0.8, 0.3, "one IP: 198.51.100.23, six accounts in 3 seconds", size=12,
     color=VIOLET, bold=True, align=C)
box(sl, x0 + 6 * step - 0.4, 1.85, 3 * step + 0.8, 0.04, fill=RED)
text(sl, x0 + 6 * step - 0.4, 1.5, 3 * step + 0.8, 0.3, "known-bad sources and payloads", size=12, color=RED,
     bold=True, align=C)
for i, (head, body, col) in enumerate([
    ("Unknown attacker", "caught by behaviour at request 3: graph degree, then the 10 s queue window", VIOLET),
    ("Known attacks", "blocked on the first try: tries match blocked ranges and injected text", RED),
    ("Damage control", "flagged transfers are reversible: the analyst pops them off the stack", BLUE),
]):
    x = 0.6 + i * 4.11
    rbox(sl, x, 4.85, 3.91, 1.85, fill=LIGHT, radius=0.06)
    dot(sl, x + 0.4, 5.27, 0.36, col, str(i + 1), 13)
    text(sl, x + 0.75, 5.1, 3.0, 0.35, head, size=16, bold=True)
    text(sl, x + 0.25, 5.6, 3.45, 1.0, body, size=13, color=MUTED)

# 12. Complexity
sl = new_slide("Complexity analysis", "Time and space of every operation",
               "n is the number of stored items, L the length of an IP string, m the longest attack pattern, V and "
               "E the vertices and edges of the graph. The only cost that grows with the text is the memo scan; "
               "Aho-Corasick would make it linear, which is our main improvement idea.")
table(sl, 0.6, 1.6, [3.6, 3.0, 3.0, 2.53], [
    ["Operation", "Structure", "Time", "Space"],
    ["Submit request / take the oldest", "Queue (circular array)", "O(1) amortized", "O(n)"],
    ["Record / undo a transaction", "Stack (linked list)", "O(1)", "O(n)"],
    ["Find account or IP counters", "Hash table (chaining)", "O(1) average, O(n) worst", "O(n)"],
    ["Check an IP against blocked ranges", "Trie, 11-char alphabet", "O(L), L \u2264 16", "O(total chars \u00b7 11)"],
    ["Scan memo text (length n)", "Trie, 95-char alphabet", "O(n \u00b7 m)", "O(total chars \u00b7 95)"],
    ["Link IP to account, read degree", "Graph (adjacency lists)", "O(deg) add, O(1) degree", "O(V + E)"],
    ["Trace everything an attacker touched", "Graph + BFS", "O(V + E)", "O(V)"],
    ["Score one request (all checks)", "all of the above", "O(L + n \u00b7 m + deg)", "O(1) extra"],
], size=13, row_h=0.56, mono_cols=(2, 3), first_bold=True)

# 13. Performance
sl = new_slide("Performance comparison", "Our structures against a plain linear scan",
               "Same lookups, two ways. The linear scan grows with N: ten times more data, ten times slower. The hash "
               "table and the trie stay flat. At 100,000 accounts the hash table is almost 1,900 times faster. The "
               "Performance tab in the app runs this live, and Main.java runs it in Java.")
BENCH = {"Find an account by ID": (["1,000", "10,000", "100,000"], [1.085, 12.219, 121.170], [0.023, 0.030, 0.065], "Hash table"),
         "Is this IP blacklisted?": (["1,000", "10,000", "50,000"], [2.656, 38.338, 127.792], [0.050, 0.069, 0.087], "Trie")}
for i, (title, (cats, slow, fast, name)) in enumerate(BENCH.items()):
    cd = CategoryChartData()
    cd.categories = cats
    cd.add_series("Linear scan", slow)
    cd.add_series(name, fast)
    x = 0.6 + i * 6.17
    ch = sl.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(x), Inches(1.55), Inches(5.95), Inches(3.75), cd).chart
    ch.has_title = True
    ch.chart_title.text_frame.text = title + "  (\u00b5s per lookup, log scale)"
    tp = ch.chart_title.text_frame.paragraphs[0]
    tp.runs[0].font.size, tp.runs[0].font.bold, tp.runs[0].font.name = Pt(14), True, BODY
    tp.runs[0].font.color.rgb = rgb(INK)
    ch.font.size, ch.font.name = Pt(11), BODY
    ch.has_legend = True
    ch.legend.position, ch.legend.include_in_layout = XL_LEGEND_POSITION.BOTTOM, False
    va = ch.value_axis
    va.minimum_scale, va.maximum_scale = 0.001, 1000
    va.has_major_gridlines = True
    va.major_gridlines.format.line.color.rgb = rgb("E5EAF2")
    va.tick_labels.font.color.rgb = rgb(MUTED)
    va.tick_labels.number_format, va.tick_labels.number_format_is_linked = "#,##0.###", False
    va.format.line.fill.background()
    va._element.find(qn("c:scaling")).insert(0, etree.fromstring(
        '<c:logBase xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" val="10"/>'))
    ch.category_axis.tick_labels.font.color.rgb = rgb(MUTED)
    ch.category_axis.format.line.color.rgb = rgb(LINE)
    plot = ch.plots[0]
    plot.gap_width, plot.overlap = 60, -10
    for s, col in zip(plot.series, [RED, TEAL]):
        s.format.fill.solid()
        s.format.fill.fore_color.rgb = rgb(col)
    plot.has_data_labels = True
    dl = plot.data_labels
    dl.number_format, dl.number_format_is_linked = "#,##0.0##", False
    dl.position = XL_LABEL_POSITION.INSIDE_END
    dl.font.size, dl.font.bold = Pt(10), True
    dl.font.color.rgb = rgb(WHITE)
for i, (big, small, col) in enumerate([("1,871\u00d7", "faster: hash table vs linear, 100,000 accounts", TEAL),
                                       ("1,461\u00d7", "faster: trie vs linear, 50,000 blocked ranges", TEAL),
                                       ("flat", "our lookup time while N grows 100 times", BLUE)]):
    x = 0.6 + i * 4.11
    rbox(sl, x, 5.45, 3.91, 1.25, fill=LIGHT, radius=0.08)
    text(sl, x + 0.25, 5.5, 1.75, 1.15, big, size=32, color=col, bold=True, anchor=MID)
    text(sl, x + 1.95, 5.5, 1.85, 1.15, small, size=12, color=MUTED, anchor=MID)
text(sl, 0.6, 6.75, 12.1, 0.25, "Measured with the project's own code on Node.js 20 (the engine inside Chrome). "
     "Numbers vary by machine; the ratio is what matters.", size=10, color=MUTED, italic=True)

# 14. Demo
sl = new_slide("Live demo", "The web prototype",
               "Switch to the browser. Open web/index.html, no install needed. Follow the five steps on the right. "
               "If anything goes wrong, the backup link in the README jumps straight to the finished attack.")
picture(sl, IMG / "map.png", 0.6, 1.6, 7.5, border=LINE)
for i, (head, body) in enumerate([
    ("Normal day", "Process all: 6 requests pass, score under 40"),
    ("Attack wave", "Process next, one by one: scores climb 0, 40, 80, 100"),
    ("Undo last", "the stack reverses the flagged 9,500 TRY transfer"),
    ("Threat map", "click the attacker IP: BFS lights up 16 nodes"),
    ("Performance", "run the benchmark live"),
]):
    y = 1.65 + i * 0.95
    dot(sl, 8.65, y + 0.27, 0.5, NAVY, str(i + 1), 15, TEAL_D)
    text(sl, 9.1, y, 3.6, 0.3, head, size=16, bold=True)
    text(sl, 9.1, y + 0.33, 3.6, 0.55, body, size=12.5, color=MUTED)
text(sl, 0.6, 6.25, 7.5, 0.5, [[("Run it: ", {"bold": True}), ("open ", {}),
     ("securebank/web/index.html", {"font": MONO, "size": 12}), (" in any browser. Offline, no install.", {})]], size=13)

# 15. Conclusion
sl = new_slide("Conclusion", "What we built, learned, and would do next",
               "To close: the right structure turned linear searches into constant-time steps, one structure often "
               "solved several problems, and the graph showed us an attack that no single record could. Thank you, "
               "we are happy to take questions.", dark=True)
for i, (head, col, items) in enumerate([
    ("Built", TEAL_D, ["Working web prototype and a Java implementation", "5 structures written from scratch",
                       "Automatic checks for every verdict"]),
    ("Learned", AMBER_D, ["The right structure turns O(n) into O(1) or O(L)", "One queue class runs requests, time "
                          "windows and BFS", "Graphs show what single records hide"]),
    ("Next", "A78BFA", ["Aho-Corasick: scan memos in O(n)", "Save data; AVL or B-tree audit log by time",
                        "Learn thresholds from real traffic"]),
]):
    x = 0.6 + i * 4.11
    rbox(sl, x, 1.65, 3.91, 3.0, fill=PANEL, line="26324D", radius=0.05)
    text(sl, x + 0.3, 1.85, 3.3, 0.45, head, size=22, color=col, bold=True)
    text(sl, x + 0.3, 2.45, 3.35, 2.8, items, size=14.5, color="E2E8F0", after=10, bullets=col)
text(sl, 0.6, 5.2, 12.13, 0.8, "Thank you  \u00b7  Questions?", size=36, color=TEAL_D, bold=True, align=C)

prs.save(OUT)
print("saved", OUT, len(prs.slides._sldIdLst), "slides")
for w in warnings:
    print("WARNING", w)
