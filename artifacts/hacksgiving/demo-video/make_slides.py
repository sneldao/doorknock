from pathlib import Path
from html import escape

root = Path('artifacts/hacksgiving/demo-video')
slides = root/'slides'
slides.mkdir(parents=True, exist_ok=True)

css = '''
@font-face { font-family: Shrikhand; src: url("../assets/fonts/Shrikhand-400.ttf"); }
@font-face { font-family: SpaceGrotesk; src: url("../assets/fonts/SpaceGrotesk-400.ttf"); font-weight: 400; }
@font-face { font-family: SpaceGrotesk; src: url("../assets/fonts/SpaceGrotesk-600.ttf"); font-weight: 600; }
@font-face { font-family: GeistMono; src: url("../assets/fonts/GeistMono.woff2"); }
* { box-sizing: border-box; }
html, body { margin:0; width:1920px; height:1080px; overflow:hidden; background:#f7f0e4; }
body { font-family: SpaceGrotesk, system-ui, sans-serif; color:#211711; position:relative; }
body::before { content:""; position:absolute; inset:0; background:
 repeating-linear-gradient(97deg, rgba(34,24,18,.035) 0 1px, transparent 1px 17px),
 repeating-linear-gradient(7deg, rgba(34,24,18,.022) 0 1px, transparent 1px 29px); }
.slide { position:absolute; inset:0; padding:62px 78px; }
.kicker { font-family:GeistMono,monospace; font-size:22px; letter-spacing:.15em; text-transform:uppercase; color:#211711; }
.kicker::before { content:"✱"; color:#c5521c; font-size:30px; margin-right:14px; }
.hero { font-family:Shrikhand,serif; font-size:116px; line-height:.9; letter-spacing:-.02em; margin-top:86px; }
.hero .red { color:#d8000f; transform:rotate(-2deg); display:inline-block; text-shadow:5px 5px 0 rgba(33,23,17,.12); }
.sub { font-size:34px; line-height:1.2; max-width:920px; margin-top:34px; font-weight:600; }
.card { background:#fffaf0; border:2px solid rgba(33,23,17,.16); border-radius:18px; box-shadow:10px 12px 0 rgba(33,23,17,.12); padding:28px 32px; }
.terminal { background:#171514; color:#f7f0e4; border-radius:16px; padding:26px 30px; font-family:GeistMono,monospace; font-size:27px; line-height:1.48; box-shadow:10px 12px 0 rgba(33,23,17,.18); }
.terminal .dim { color:#8f867c; } .terminal .green { color:#5ee2a0; } .terminal .amber { color:#ffc86b; }
.stamp { display:inline-block; border:5px solid #059669; color:#059669; border-radius:4px; padding:10px 24px; font-weight:600; font-size:30px; letter-spacing:.12em; text-transform:uppercase; transform:rotate(-4deg); }
.stamp.red { border-color:#d8000f; color:#d8000f; transform:rotate(4deg); }
.pill { display:inline-block; padding:9px 16px; border:2px solid rgba(33,23,17,.18); border-radius:999px; font-family:GeistMono,monospace; font-size:20px; background:#f7f0e4; margin:6px 8px 0 0; }
.grid2 { display:grid; grid-template-columns: 1.08fr .92fr; gap:44px; margin-top:64px; align-items:start; }
.smallhead { font-size:28px; font-weight:600; margin-bottom:16px; }
.mono { font-family:GeistMono,monospace; }
.caption { position:absolute; left:190px; right:190px; bottom:34px; padding:16px 28px; background:rgba(255,250,240,.95); border:2px solid rgba(33,23,17,.15); border-radius:16px; box-shadow:0 5px 18px rgba(33,23,17,.12); font-size:29px; line-height:1.24; text-align:center; font-weight:600; }
.footer { position:absolute; top:62px; right:78px; font-family:GeistMono,monospace; font-size:18px; letter-spacing:.12em; color:rgba(33,23,17,.56); }
.flow { display:flex; align-items:center; gap:18px; margin-top:38px; }
.node { flex:1; text-align:center; padding:24px 14px; border-radius:16px; background:#fffaf0; border:2px solid rgba(33,23,17,.16); font-size:26px; font-weight:600; min-height:112px; display:flex; align-items:center; justify-content:center; }
.arrow { font-size:42px; color:#c5521c; font-weight:600; }
li { margin: 12px 0; }
.hash { font-family:GeistMono,monospace; font-size:19px; color:rgba(33,23,17,.74); }
'''

voice = {}
for line in (root/'voice-lines.txt').read_text().splitlines():
    n, text = line.split('|',1)
    voice[n] = text

def page(n, body):
    html = f'''<!doctype html><html><head><meta charset="utf-8"><style>{css}</style></head><body><div class="slide"><div class="footer">DOORKNOCK × SPRITES / HACKSGIVING</div>{body}<div class="caption">{escape(voice[n])}</div></div></body></html>'''
    (slides/f'slide{n}.html').write_text(html)

page('1', '''
<div class="kicker">HACKSGIVING / PERSONAL AGENT</div>
<div class="hero">UNPREPARED IS<br><span class="red">OPTIONAL.</span><br>UNVERIFIED ISN'T.</div>
<div style="position:absolute;right:130px;top:235px;width:520px;transform:rotate(2deg)" class="card">
  <div class="smallhead mono">agenda.json</div>
  <div class="mono" style="font-size:23px;line-height:1.5">[{<br>&nbsp;&nbsp;"subject": "Anthropic",<br>&nbsp;&nbsp;"meeting": "2026-11-30T15:00"<br>}]</div>
</div>
<div style="position:absolute;right:190px;top:585px;width:440px;transform:rotate(-3deg)" class="card">
  <div class="smallhead">source-traced brief</div>
  <div style="font-size:25px;line-height:1.35">Persistent. Auditable.<br>Written to Sprite disk.</div>
</div>
<div class="sub">Doorknock on a Sprite prepares you for consequential conversations — without asking you to trust a black-box summary.</div>
''')

page('2', '''
<div class="kicker">ZERO PROVIDER KEYS ON THE BOX</div>
<div class="grid2">
  <div>
    <div class="terminal"><span class="dim">$ curl /api/connectors</span><br><br>{<br>&nbsp;&nbsp;"ok": <span class="green">true</span>,<br>&nbsp;&nbsp;"tavily": {<br>&nbsp;&nbsp;&nbsp;&nbsp;"probe": { "status": <span class="green">200</span> },<br>&nbsp;&nbsp;&nbsp;&nbsp;"credentialOnSprite": <span class="amber">false</span><br>&nbsp;&nbsp;},<br>&nbsp;&nbsp;"model": {<br>&nbsp;&nbsp;&nbsp;&nbsp;"probe": { "status": <span class="green">200</span> },<br>&nbsp;&nbsp;&nbsp;&nbsp;"credentialOnSprite": <span class="amber">false</span><br>&nbsp;&nbsp;}<br>}</div>
  </div>
  <div>
    <div class="card"><div class="smallhead">Live connector proof</div>
      <div style="font-size:29px;line-height:1.4">Tavily search and Nebius Token Factory are both reached through Sprites connector gateways.</div>
      <div style="margin-top:24px"><span class="pill">Tavily · 200 · 613ms</span><span class="pill">Model · 200 · 818ms</span><span class="pill">no provider keys in service env</span></div>
    </div>
    <div style="margin-top:58px;text-align:center"><span class="stamp">LIVE PROBE · 200 OK</span></div>
  </div>
</div>
''')

page('3', '''
<div class="kicker">OPERATOR-TRIGGERED / REAL RUN</div>
<div class="terminal" style="margin-top:68px"><span class="dim">sprite exec -s doorknock --</span><br>node scripts/morning-brief.mjs agenda.json<br><br><span class="green">✓ run-mx2ljncb-fxksc3</span><br><span class="dim">writing digest.md · result.json · run.sse</span></div>
<div class="flow">
  <div class="node">operator-approved<br>agenda</div><div class="arrow">→</div>
  <div class="node">Tavily connector<br>research</div><div class="arrow">→</div>
  <div class="node">model connector<br>drafting</div><div class="arrow">→</div>
  <div class="node">deterministic<br>audit</div>
</div>
<div style="margin-top:44px"><span class="pill">Sprite: doorknock</span><span class="pill">service: web :3000</span><span class="pill">checkpoint: v3</span></div>
''')

page('4', '''
<div class="kicker">MODEL DRAFTS / CODE DECIDES</div>
<div class="grid2">
  <div class="card" style="transform:rotate(-1deg)">
    <div class="smallhead">The failure mode</div>
    <div class="terminal" style="box-shadow:none;font-size:24px;padding:20px">“Anthropic raised <span class="amber">$13B</span> and hired <span class="amber">Dr. Mira Chen</span>.”</div>
    <div style="font-size:27px;line-height:1.35;margin-top:20px">Convincing prose is not evidence.</div>
    <div style="margin-top:28px"><span class="stamp red">REJECTED</span></div>
  </div>
  <div class="card" style="transform:rotate(1deg)">
    <div class="smallhead">The gate</div>
    <ul style="font-size:29px;line-height:1.35;padding-left:34px">
      <li>key developments must cite fetched sources</li>
      <li>unsupported figures are rejected</li>
      <li>unsupported names are rejected</li>
      <li>weak grounding is moved to uncertain</li>
    </ul>
    <div style="margin-top:30px"><span class="stamp">PASS · 6/6 SOURCE-TRACED</span></div>
  </div>
</div>
''')

page('5', '''
<div class="kicker">PERSISTENT / REPRODUCIBLE</div>
<div class="grid2">
  <div class="card" style="height:610px;overflow:hidden">
    <div class="smallhead mono">briefs/2026-11-30/01-anthropic/digest.md</div>
    <div style="font-size:25px;line-height:1.42"><b>Partnership briefing — Anthropic</b><br><br>Anthropic’s recent IPO and leadership upgrades have strengthened its position as a safety-focused AI provider. New AWS collaborations deliver governed access to powerful models…<br><br><span class="mono" style="font-size:22px">Key developments<br>1. IPO priced and Nasdaq trading began<br>2. senior leaders joined from Disney, Goldman, Microsoft<br>3. AWS launched enterprise safeguards…</span></div>
  </div>
  <div>
    <div class="card"><div class="smallhead">Artifacts on Sprite disk</div>
      <div class="mono" style="font-size:23px;line-height:1.7">digest.md<br>result.json<br>run.sse<br>metadata.json</div>
      <div style="margin-top:20px" class="hash">sha256 digest · b3b14b6fc76a…<br>sha256 result · 98f3633726c3…<br>sha256 sse&nbsp;&nbsp;&nbsp;&nbsp;· dc017586915a…</div>
    </div>
    <div style="margin-top:34px"><span class="pill">persistent filesystem</span><span class="pill">run-mx2ljncb-fxksc3</span><span class="pill">grounding 100%</span></div>
    <div style="margin-top:36px"><span class="stamp">SPRITE DISK</span></div>
  </div>
</div>
''')

page('6', '''
<div class="kicker">CLOSE / THE CATEGORY</div>
<div class="hero" style="font-size:102px;margin-top:92px">THE MOST AUDITABLE<br><span class="red">PERSONAL AGENT</span><br>IN THE FIELD.</div>
<div class="sub">Not a black-box summary. A morning briefing agent that researches, rejects unsupported claims, and leaves evidence on its own machine.</div>
<div style="position:absolute;left:78px;bottom:156px"><span class="pill">github.com/sneldao/doorknock</span><span class="pill">Sprite: doorknock</span><span class="pill">@flydotio</span></div>
<div style="position:absolute;right:120px;bottom:160px;width:520px" class="card">
  <div class="smallhead">Honest scope</div>
  <div style="font-size:25px;line-height:1.38">Core Doorknock engine predates Hacksgiving. The Sprite deployment, connector integration, keyless model path, morning loop, and persistent artifact proof were built during the hackathon window.</div>
</div>
''')

print('wrote slides')
