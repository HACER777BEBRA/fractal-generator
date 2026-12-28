"""Страница с выбором учителя: python show_marks.py -> work/reader/qwen.html. Можно запускать и во время разметки."""
import json

import numpy as np

from teacher import HERE, NAMES

OUT, rows, count = HERE / 'work' / 'reader', [], np.zeros(40)
wrote = {json.loads(v)['text'] for v in open(OUT / 'messages.jsonl', encoding='utf8')}
for path in sorted(OUT.glob('marks*.npz')):
    z = np.load(path)
    for at, (text, d, m) in enumerate(zip(z['texts'], z['dreams'], z['move'])):
        if np.isfinite(d).all():
            p = np.exp(d)
            top = p.argsort()[::-1][:3]
            count[top[0]] += 1
            kind = 'Бесы' if 'book' in path.name else 'Qwen4' if str(text) in wrote else 'готовые'
            rows.append([str(text), kind, [[int(i), round(float(p[i]) * 100)] for i in top if p[i] >= .03], round(float((np.exp(m) * np.arange(10)).sum()), 1) if np.isfinite(m).all() else None, at % 2 + 1])
page = '''<!DOCTYPE html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Что выбрала Qwen4</title>
<style>body{font:15px/1.45 system-ui;margin:0 auto;padding:20px;max-width:1000px;background:#15161a;color:#e8e8ea}h1{font-size:22px;margin:0 0 4px}p{color:#a5a7ae;margin:0 0 14px}
.top{position:sticky;top:0;background:#15161a;padding:8px 0;display:flex;gap:8px;flex-wrap:wrap}input,select,button{font:inherit;color:inherit;background:#24262d;border:1px solid #3a3d46;border-radius:7px;padding:6px 10px}input{flex:1;min-width:180px}
table{width:100%;border-collapse:collapse}td{padding:7px 8px;border-top:1px solid #2a2c33;vertical-align:top}td:nth-child(2),td:nth-child(4){color:#a5a7ae;white-space:nowrap}b{font-weight:600}</style>
<h1>Что выбрала Qwen4</h1><p id="n"></p><div class="top"><input id="q" placeholder="Найти слово" aria-label="Найти слово"><select id="d" aria-label="Картина"></select><select id="k" aria-label="Откуда"><option value="">Все источники<option>готовые<option>Qwen4<option>Бесы</select><select id="s" aria-label="Проход"><option value="">Оба прохода<option value="1">Первый проход<option value="2">Второй проход</select><button id="r">Перемешать</button></div>
<table><tbody id="t"></tbody></table><script>const R=__R__,N=__N__,C=__C__,$=i=>document.getElementById(i);
$('d').append(new Option('Все картины',''),...N.map((n,i)=>[n,i]).sort((a,b)=>C[b[1]]-C[a[1]]).map(([n,i])=>new Option(n+' — '+C[i],i)));
function draw(){const q=$('q').value.toLowerCase(),d=$('d').value,k=$('k').value,f=R.filter(r=>r[0].toLowerCase().includes(q)&&(!k||r[1]===k)&&(!$('s').value||r[4]==$('s').value)&&(d===''||r[2][0]&&r[2][0][0]==d));
$('n').textContent='Размечено: '+R.length.toLocaleString('ru')+'. Подходит: '+f.length.toLocaleString('ru')+(f.length>300?', показаны 300':'')+'. Проценты — уверенность модели, движение — от 0 до 9.';
$('t').replaceChildren(...f.slice(0,300).map(r=>{const tr=document.createElement('tr');[r[0],r[1],r[2].map(([i,p])=>N[i]+' '+p+' %').join(', '),r[3]===null?'':'движение '+String(r[3]).replace('.',',')].forEach(v=>{const td=document.createElement('td');td.textContent=v;tr.append(td)});return tr}))}
const mix=()=>{for(let i=R.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[R[i],R[j]]=[R[j],R[i]]}draw()};
$('q').oninput=$('d').onchange=$('k').onchange=$('s').onchange=draw;$('r').onclick=mix;if(/^#[12]$/.test(location.hash))$('s').value=location.hash[1];mix()</script></html>'''
js = lambda v: json.dumps(v, ensure_ascii=False).replace('<', '\\u003c')
(OUT / 'qwen.html').write_text(page.replace('__R__', js(rows)).replace('__N__', js(NAMES)).replace('__C__', js(count.astype(int).tolist())), encoding='utf8')
print(len(rows), [(NAMES[i], int(count[i])) for i in count.argsort()[::-1]])
