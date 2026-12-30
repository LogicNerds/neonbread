import math, sys
sys.path.insert(0,'/tmp/logo')
from tp import text_path
BOO='/tmp/logo/fontsource-black-ops-one-6.0.2/files/black-ops-one-latin-400-normal.woff2'
DIRT='/tmp/logo/fontsource-rubik-dirt-6.0.1/files/rubik-dirt-latin-400-normal.woff2'
import glob
BAR=[f for f in glob.glob('/tmp/logo/fontsource-barlow-condensed-6.0.2/files/*latin-800-italic.woff2') if 'ext' not in f][0]
W,H=1600,820
def word(font, t, size, cx, y, track=0, skew=0):
    d,w=text_path(font,t,size,track,skew); x=cx-w/2
    return f'<path transform="translate({x:.1f},{y})" d="{d}"/>', w
def star(cx,cy,R,r,n=5):
    pts=[]
    for i in range(n*2):
        a=-math.pi/2+i*math.pi/n; rr=R if i%2==0 else r
        pts.append(f'{cx+rr*math.cos(a):.1f},{cy+rr*math.sin(a):.1f}')
    return 'M'+' L'.join(pts)+'Z'
SHIELD="M0,-120 C22,-100 50,-98 72,-108 C80,-84 96,-74 104,-56 C106,18 72,82 0,124 C-72,82 -106,18 -104,-56 C-96,-74 -80,-84 -72,-108 C-50,-98 -22,-100 0,-120Z"
def badge(cx,cy,s):
    pol,pw=text_path(BAR,'POLICE',34,3); dep,dw=text_path(BAR,'DEPT.',22,3)
    o=f'<g transform="translate({cx},{cy}) rotate(-10) scale({s})">'
    o+=f'<path d="{SHIELD}" fill="#000" opacity=".55" transform="translate(10,12)"/>'
    o+=f'<path d="{SHIELD}" fill="url(#gold)" stroke="#5a3c08" stroke-width="3"/>'
    o+=f'<path d="{SHIELD}" fill="none" stroke="url(#goldEdge)" stroke-width="7" transform="scale(.9)"/>'
    o+=f'<path d="{SHIELD}" fill="url(#goldIn)" transform="scale(.82)"/>'
    # ribbon with POLICE
    o+='<path d="M-82,-58 Q0,-78 82,-58 L78,-26 Q0,-46 -78,-26Z" fill="#14285a" stroke="#c9a03a" stroke-width="3"/>'
    o+=f'<path d="{pol}" fill="url(#gold)" transform="translate({-pw/2:.1f},-37)"/>'
    # seal
    o+='<circle cy="22" r="44" fill="url(#goldEdge)"/><circle cy="22" r="37" fill="#1b3778" stroke="#0c1a3c" stroke-width="2"/>'
    o+=f'<path d="{star(0,22,30,12)}" fill="url(#gold)" stroke="#5a3c08" stroke-width="1.5"/>'
    for i in range(24):
        a=i*math.pi/12; o+=f'<circle cx="{41*math.cos(a):.1f}" cy="{22+41*math.sin(a):.1f}" r="1.8" fill="#6b4a0e"/>'
    o+=f'<path d="{dep}" fill="#3a2706" transform="translate({-dw/2:.1f},96)"/>'
    o+=f'<path d="{SHIELD}" fill="url(#shine)" transform="scale(.97)"/>'
    return o+'</g>'
def mask(cx,cy,s):
    HEAD="M0,-128 C66,-128 100,-74 100,-6 C100,64 74,112 46,128 L-46,128 C-74,112 -100,64 -100,-6 C-100,-74 -66,-128 0,-128Z"
    o=f'<g transform="translate({cx},{cy}) rotate(8) scale({s})">'
    o+=f'<path d="{HEAD}" fill="#000" opacity=".55" transform="translate(10,12)"/>'
    o+=f'<clipPath id="headClip"><path d="{HEAD}"/></clipPath>'
    o+=f'<path d="{HEAD}" fill="url(#knit)"/>'
    o+='<g clip-path="url(#headClip)">'
    for i in range(-11,12):
        x=i*9; o+=f'<path d="M{x},-140 Q{x*1.18:.1f},0 {x*0.92:.1f},140" stroke="#000" stroke-opacity=".35" stroke-width="3.2" fill="none"/><path d="M{x+3},-140 Q{(x+3)*1.18:.1f},0 {(x+3)*0.92:.1f},140" stroke="#6a6a78" stroke-opacity=".16" stroke-width="2" fill="none"/>'
    o+='<rect x="-110" y="104" width="220" height="30" fill="#0c0c10"/>'
    for i in range(-12,13): o+=f'<path d="M{i*9},104 v30" stroke="#2a2a32" stroke-width="3"/>'
    o+='<ellipse cx="-30" cy="-46" rx="70" ry="60" fill="url(#maskHi)"/>'
    o+=f'<path d="{HEAD}" fill="none" stroke="url(#rim)" stroke-width="9"/>'
    o+='</g>'
    # eye opening and mouth hole: empty, dark, with a rolled knit edge
    EYE="M-74,-30 C-52,-44 52,-44 74,-30 C78,-8 70,6 52,10 C30,2 -30,2 -52,10 C-70,6 -78,-8 -74,-30Z"
    o+=f'<path d="{EYE}" fill="#020203" stroke="#24242c" stroke-width="7"/><path d="{EYE}" fill="none" stroke="#000" stroke-width="2"/>'
    o+='<path d="M-74,-30 C-52,-44 52,-44 74,-30" stroke="#4a4a56" stroke-opacity=".5" stroke-width="3" fill="none" transform="translate(0,-4)"/>'
    o+='<ellipse cy="60" rx="26" ry="16" fill="#020203" stroke="#24242c" stroke-width="6"/>'
    return o+'</g>'
def amp(cx, y, size):
    d,w=text_path(BOO,'&',size); x=cx-w/2
    top=y-size*0.78; bot=y+size*0.08; mx=x+w*0.5
    # a jagged crack top to bottom; the right half has shifted a little
    zz=[(mx-4,top),(mx+10,top+size*.14),(mx-6,top+size*.27),(mx+12,top+size*.42),(mx-2,top+size*.55),(mx+14,top+size*.7),(mx+2,bot)]
    cr=' '.join(f'{a:.1f},{b:.1f}' for a,b in zz)
    L=f'{x-40:.1f},{top-20:.1f} '+cr+f' {x-40:.1f},{bot+20:.1f}'
    R=f'{x+w+40:.1f},{top-20:.1f} '+cr+f' {x+w+40:.1f},{bot+20:.1f}'
    o=f'<defs><g id="wa"><path transform="translate({x:.1f},{y})" d="{d}"/></g><clipPath id="ampL"><polygon points="{L}"/></clipPath><clipPath id="ampR"><polygon points="{R}"/></clipPath></defs>'
    half=lambda clip,tr: f'<g clip-path="url(#{clip})"><g transform="{tr}">'+ext('wa','#0b0d1a')+'<g filter="url(#rough)"><use href="#wa" fill="#f4f4f6"/></g></g></g>'
    o+=half('ampL','translate(0,0)')
    o+=f'<g transform="translate(7,5) rotate(2 {mx:.0f} {y})">'+half('ampR','translate(0,0)')+'</g>'
    return o
def tape(y, ang, txt='POLICE LINE  DO NOT CROSS  '):
    d,w=text_path(BAR, txt, 44, 3)
    reps=''.join(f'<path transform="translate({-300+i*w:.0f},{y+16})" d="{d}"/>' for i in range(5))
    return f'''<g transform="rotate({ang} {W/2} {y})" filter="url(#tapeGrit)">
<rect x="-300" y="{y-30}" width="{W+600}" height="64" fill="#f2c200"/>
<rect x="-300" y="{y-30}" width="{W+600}" height="5" fill="#b38f00"/><rect x="-300" y="{y+29}" width="{W+600}" height="5" fill="#b38f00"/>
<g fill="#111">{reps}</g></g>'''
def ext(i,col):
    return ''.join(f'<use href="#{i}" fill="{col}" stroke="{col}" stroke-width="12" stroke-linejoin="round" transform="translate({k*2},{k*2.4})"/>' for k in range(1,8))
def build(font, name, size_top, size_bot, track):
    cops,cw=word(font,'COPS',size_top,W/2-40,325,track)
    rob,rw=word(font,'ROBBERS',size_bot,W/2-60,668,track)
    andp,aw=word(BAR,'AND',58,W/2,442,16)
    svg=f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">
<defs>
 <radialGradient id="gBlue" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#2f6bff" stop-opacity=".75"/><stop offset="1" stop-color="#2f6bff" stop-opacity="0"/></radialGradient>
 <radialGradient id="gRed" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ff2a3a" stop-opacity=".75"/><stop offset="1" stop-color="#ff2a3a" stop-opacity="0"/></radialGradient>
 <filter id="grit" x="-5%" y="-5%" width="110%" height="110%">
  <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7" result="n1"/>
  <feDisplacementMap in="SourceGraphic" in2="n1" scale="5" result="rough"/>
  <feTurbulence type="fractalNoise" baseFrequency="0.1" numOctaves="2" seed="3" result="n2"/>
  <feColorMatrix in="n2" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -22 15.6" result="blot"/>
  <feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves="1" seed="9" result="n3"/>
  <feColorMatrix in="n3" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -20 14.6" result="dust"/>
  <feComposite in="blot" in2="dust" operator="in" result="holes"/>
  <feComposite in="rough" in2="holes" operator="in"/>
 </filter>
 <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3b8"/><stop offset=".35" stop-color="#e2b440"/><stop offset=".6" stop-color="#9a6a14"/><stop offset=".8" stop-color="#e8c05a"/><stop offset="1" stop-color="#7a520c"/></linearGradient>
 <linearGradient id="goldEdge" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0a8"/><stop offset=".5" stop-color="#b8861e"/><stop offset="1" stop-color="#5e3e08"/></linearGradient>
 <linearGradient id="goldIn" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f0cd62"/><stop offset=".5" stop-color="#c8951e"/><stop offset="1" stop-color="#8e6312"/></linearGradient>
 <linearGradient id="shine" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".3" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
 <linearGradient id="knit" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4a4a56"/><stop offset=".55" stop-color="#22222a"/><stop offset="1" stop-color="#0e0e12"/></linearGradient>
 <radialGradient id="maskHi"><stop offset="0" stop-color="#8a8aa0" stop-opacity=".22"/><stop offset="1" stop-color="#8a8aa0" stop-opacity="0"/></radialGradient>
 <linearGradient id="rim" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff2a3a" stop-opacity="0"/><stop offset=".6" stop-color="#ff2a3a" stop-opacity=".15"/><stop offset="1" stop-color="#ff4a5a" stop-opacity=".9"/></linearGradient>
 <linearGradient id="tf" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".12" stop-color="#fff" stop-opacity="1"/><stop offset=".88" stop-color="#fff" stop-opacity="1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
 <mask id="tapeFade" maskUnits="userSpaceOnUse" x="0" y="0" width="{W}" height="{H}"><rect width="{W}" height="{H}" fill="url(#tf)"/></mask>
 <filter id="rough"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7" result="n1"/><feDisplacementMap in="SourceGraphic" in2="n1" scale="5"/></filter>
 <filter id="tapeGrit"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="11" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.6 2.0" result="s"/><feComposite in="SourceGraphic" in2="s" operator="in"/></filter>
</defs>
<style>.lb{{animation:lbB 1.8s ease-in-out infinite alternate}}.lr{{animation:lbB 1.8s ease-in-out infinite alternate-reverse}}@keyframes lbB{{from{{opacity:1}}to{{opacity:.45}}}}@media (prefers-reduced-motion:reduce){{.lb,.lr{{animation:none}}}}</style>
<ellipse class="lb" cx="450" cy="250" rx="420" ry="240" fill="url(#gBlue)"/>
<ellipse class="lr" cx="1120" cy="590" rx="460" ry="225" fill="url(#gRed)"/>
<g mask="url(#tapeFade)">{tape(420,-2.5)}</g>
<defs><g id="wc">{cops}</g><g id="wr">{rob}</g></defs>
{ext('wc','#0b0d1a')}{ext('wr','#0b0d1a')}
<g filter="url(#rough)">
 <use href="#wc" fill="#2f6bff" stroke="#2f6bff" stroke-width="12" stroke-linejoin="round"/>
 <use href="#wr" fill="#ff2a3a" stroke="#ff2a3a" stroke-width="12" stroke-linejoin="round"/>
</g>
<g filter="url(#grit)">
 <use href="#wc" fill="#eef3ff"/>
 <use href="#wr" fill="#fff3f3"/>
</g>
{amp(W/2-50, 492, 200)}
{badge(W/2-40-cw/2-110, 238, 0.92)}
{mask(W/2-60+rw/2+100, 585, 0.8)}
</svg>'''
    open(f'/tmp/logo/{name}.svg','w').write(svg); print(name, len(svg)//1024,'KB', cw, rw)
    return svg
svg=build(BOO,'logo',230,235,6)
# tab icon: the badge with the mask tucked behind it
DEFS=svg[svg.index('<defs>'):svg.index('</defs>')+7]
icon=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">{DEFS}{mask(176,152,0.6)}{badge(108,126,0.8)}</svg>'
open('/tmp/logo/icon.svg','w').write(icon)
# arcade marquee (for later): the logo on a dark backdrop, wide
inner=svg[svg.index('>')+1:svg.rindex('</svg>')]
mq=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-200 0 2000 820" width="2000" height="820"><rect x="-200" width="2000" height="820" fill="#0d0f1c"/>{inner}</svg>'
open('/tmp/logo/marquee.svg','w').write(mq)
