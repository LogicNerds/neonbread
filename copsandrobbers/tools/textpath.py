import sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
def text_path(font, text, size, track=0, skew=0):
    f = TTFont(font); gs = f.getGlyphSet(); cmap = f.getBestCmap(); upm = f['head'].unitsPerEm
    s = size / upm; x = 0; pen = SVGPathPen(gs)
    for ch in text:
        g = cmap.get(ord(ch));
        if g is None: x += size*0.3; continue
        tp = TransformPen(pen, (s, 0, -skew*s, -s, x, 0))
        gs[g].draw(tp); x += gs[g].width * s + track
    return pen.getCommands(), x - track
