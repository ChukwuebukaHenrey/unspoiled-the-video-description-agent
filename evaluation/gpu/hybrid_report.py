"""Render a verified comparison as a phone-friendly report, also usable offline."""
from html import escape
from pathlib import Path
import base64
from compare_gpu import ROOT

TOOLS={'wide':'4B · Whole shot','motion':'4B · Motion','detail':'4B · Visual detail','second_opinion':'9B · Independent reading'}
CHECKS={'screen':'Focused check','sequence':'Motion reading','event':'Action','qualifiers':'Details'}
LABELS={'YES':'supported','NO':'conflict','UNKNOWN':'unclear'}


def review(o):
    notes=''.join(f'<dt>{label}</dt><dd>{escape(o[k])}</dd>' for k,label in
                  [('first','Start'),('last','End'),('action','Change')])
    checks=' · '.join(label+' '+LABELS[o[k]] for k,label in CHECKS.items() if k in o)
    checks=checks or 'Draft '+LABELS[o['verdict']]
    if 'scope' in o:
        checks+=' · '+('Still detail needed' if o['scope']=='STILL' else 'Sequence needed')
    return f'<div class="review"><h4>{TOOLS[o["tool"]]}</h4><dl>{notes}</dl><p>{checks}</p></div>'


def frames(row,offline):
    scene=row['scene']
    if row['film']!='Tears of Steel':
        raise ValueError('This film has no approved stills.')
    parts=[]
    for i,label in enumerate(['Start','Middle','End']):
        filename=f'{scene}-{i}.jpg'
        if offline:
            folder=ROOT/'evaluation/evidence/holdout'
            src='data:image/jpeg;base64,'+base64.b64encode((folder/filename).read_bytes()).decode()
        else:
            src='/stills/'+filename
        parts.append(f'<figure><img src="{src}" alt="{label} frame of {row["film"]} scene {scene}"><figcaption>{label}</figcaption></figure>')
    return '<div class="strip">'+''.join(parts)+'</div>'


def render(summary,table,raw,offline=True):
    app=ROOT/'public'
    styles=''.join(('<style>'+(app/name).read_text()+'</style>') if offline else
                   f'<link rel="stylesheet" href="/{name}">' for name in ['comparison.css','hybrid.css'])
    if offline:
        styles=styles.replace('/home/dm-sans.woff2','data:font/woff2;base64,'+base64.b64encode((app/'home/dm-sans.woff2').read_bytes()).decode())
    brand='<span class="brand">Unspoiled</span>' if offline else '<a class="brand" href="/"><img src="/skydive.svg" alt="" width="36" height="36">Unspoiled</a>'
    link='' if offline else '<a href="/comparison">Earlier CPU comparison</a>'
    groups=[summary['previous'][k] for k in ['4B','9B']]+[summary['hybrid']]
    n=len(summary['referrals'])
    w=len(summary['wide'])
    stats=summary['hybrid']['all']
    initial=summary['first_combined']
    changed=', '.join(summary['scope_changes'])
    change_note=f'The only changed decision was {changed}.' if len(summary['scope_changes'])==1 else (
        f'The changed decisions were {changed}.' if changed else 'No decisions changed.')
    bad=sum(r['expected']=='REWRITE' and r['correct'] for r in table)
    lines=[f'''<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Unspoiled · Two-stage GPU review</title>{styles}</head><body>
<header><div class="wrap bar">{brand}{link}</div></header>
<main class="wrap"><p class="label">KAGGLE &nbsp; / &nbsp; RECORDED REVIEW</p>
<h1>When does a second look help?</h1>
<p class="lead">4B checked the whole shot again on {w} of 14 visual reviews and referred {n} to 9B. The combined reviewer flagged {stats["false_alarms"]} of 8 accurate lines and requested a rewrite for {bad} of 6 visual mistakes.</p>
<a href="#cases">Inspect the 16 decisions ↓</a>
<div class="scroller"><table aria-label="Previous single-model results and new combined results"><thead>
<tr><th scope="col">Measure</th><th scope="col">4B</th><th scope="col">9B</th><th scope="col">Combined</th></tr></thead><tbody>''']
    for label,key,unit in [('Correct','correct','/16'),('False alarms','false_alarms','/8'),('Flawed lines kept','unsafe_keeps','/8'),
                           ('Correct pairs','pairs_correct','/6'),('Holds','holds',''),('Median time','median_visual_seconds',' s')]:
        cells=''.join(f'<td>{group["all"][key]}{unit}</td>' for group in groups)
        lines.append(f'<tr><th scope="row">{label}</th>{cells}</tr>')
    for film in ['Charade','Tears of Steel']:
        cells=''.join(f'<td>{group[film]["correct"]}/8</td>' for group in groups)
        lines.append(f'<tr><th scope="row">{film}</th>{cells}</tr>')
    lines.append(f'''</tbody></table></div>
<p class="hint">4B and 9B are the earlier solo runs. A pair earns credit only when the agent keeps the accurate line and rejects the inaccurate one for the same shot. Every hold counts as a miss. Median time covers the 14 visual decisions after warm-up.</p>
<h2>What changed</h2>
<p>On the first combined pass, 4B and 9B got {initial["correct"]}/16 right and flagged one accurate line about a man looking down. We added a check for situations where motion readings miss a static detail and reran the same cases. {escape(change_note)}</p>
<p>4B chooses what to inspect. If the first view leaves a gap or suggests a mismatch, 4B checks the whole shot. Two negative movement readings prompt a check of whether the claim needs motion evidence. If a still image would suffice, both models must confirm the visual detail. Unresolved cases go to 9B for an independent reading of the frames. Every line still needs human approval.</p>
<p class="hint">Both models ran on {escape(summary["gpu"].split(",")[0])} with a sampled peak of {summary["combined_peak_MiB"]/1024:.2f} GiB together. The run used {summary["4B_calls"]} primary calls and {summary["9B_calls"]} secondary calls. Two policy checks required no model calls.</p>
<h2>Why an editor still matters</h2>
<p>These eight scenes informed the design. Even a correct decision can hide weak evidence. In H1, 4B saw the carton rise in the wider view. The 9B notes reported little vertical motion, yet its verdict supported the draft. Check the footage before approving a line.</p>
<h2 id="cases">Review each line</h2><p class="hint">Contains spoilers. Open a line to compare the draft, frames and model notes. Model observations can be wrong.</p>''')
    for index,(row,record) in enumerate(zip(table,raw['results']['4B']['trials'],strict=True)):
        if index in [0,8]:
            note='<p>Only historical results are available. The footage and stills are no longer hosted.</p>'
            lines.append('<h3>'+row['film']+'</h3>'+(note if index==0 else ''))
        key=row['id']
        verdict='Correct' if row['correct'] else 'Miss'
        css='good' if row['correct'] else 'bad'
        route='4B and 9B' if row['referred'] else '4B' if record['calls'] else 'Policy'
        lines.append(f'''<details id="{key}"><summary>{key} · {route} · <span class="{css}">{verdict}</span>
<strong>{escape(row["draft"])}</strong></summary>
<p>Expected <b>{row["expected"].lower()}</b> · Combined <b>{row["hybrid"].lower()}</b><br>
Previous 4B {row["previous_4B"].lower()} · Previous 9B {row["previous_9B"].lower()}<br>
First combined pass {row["first_combined"].lower()} · {row["first_combined_seconds"]:.3f} s<br>
{row["seconds"]:.3f} s · {row["calls_4B"]+row["calls_9B"]} calls · {row["tokens"]} tokens</p>''')
        if row['film']=='Tears of Steel':
            lines.append(frames(row,offline))
        lines.extend(review(obs) for obs in record['inspections'])
        if not record['calls']:
            reason='A name appeared before its permitted reveal.' if row['reason']=='identity' else 'The supplied voice duration exceeded the available pause.'
            lines.append('<p>'+reason+'</p>')
        lines.append('</details>')
    lines.append('''</main><footer class="wrap">This is a regression test on eight known scenes, with three ordered frames per scene and fixed speech durations. It excludes model loading, voice generation, playback and hosted Sentry tracing. It does not measure full-film performance or listener experience.<br><br>
<a href="https://www.tearsofsteel.org/">Tears of Steel (2012)</a>, © Blender Foundation, produced by Blender Institute, <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>. Stills were resized and encoded as JPEGs.</footer></body></html>''')
    return '\n'.join(lines)
