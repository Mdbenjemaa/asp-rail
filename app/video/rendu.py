"""Rendu de la vidéo de démonstration d'ASP Rail à partir des captures du tournage (video/out)."""
import json, os, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ICI = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ICI, 'out')
IMG = os.path.join(OUT, 'images')
SC = os.path.join(OUT, 'scenes')
CL = os.path.join(OUT, 'clips')
os.makedirs(SC, exist_ok=True)
os.makedirs(CL, exist_ok=True)

W, H, FPS, FONDU = 1920, 1080, 30, 0.35
JAUNE = (255, 196, 0)
BLANC = (255, 255, 255)
GRIS = (200, 210, 227)
GRIS2 = (130, 145, 170)
VERT = (34, 197, 94)
F = '/usr/share/fonts/opentype/inter/'
def police(nom, t): return ImageFont.truetype(F + nom, t)
ICONE = Image.open(os.path.join(ICI, '..', 'public', 'apple-touch-icon.png')).convert('RGBA')

def fond():
    im = Image.new('RGB', (W, H))
    d = ImageDraw.Draw(im)
    for y in range(H):
        t = y / H
        d.line([(0, y), (W, y)], fill=(int(11 + 8 * t), int(18 + 11 * t), int(32 + 19 * t)))
    halo = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(halo).ellipse([1250, -420, 2350, 520], fill=JAUNE + (26,))
    halo = halo.filter(ImageFilter.GaussianBlur(120))
    im.paste(halo, (0, 0), halo)
    return im
FOND = fond()

def lignes(d, texte, fnt, largeur):
    out = []
    for para in texte.split('\n'):
        mots, cur = para.split(' '), ''
        for m in mots:
            essai = (cur + ' ' + m).strip()
            if d.textlength(essai, font=fnt) <= largeur: cur = essai
            else:
                if cur: out.append(cur)
                cur = m
        out.append(cur)
    return out

def insecable(t):
    t = re.sub(r'(\d) (?=(s|m|km|km/h|min|h|%)\b)', '\\1\u00a0', t)
    return re.sub(r'(\d) (?=\d{3}\b)', '\\1\u202f', t)

def ecrire(d, x, y, texte, fnt, couleur, largeur, interligne, centre=False):
    for l in lignes(d, insecable(texte), fnt, largeur):
        lx = x + (largeur - d.textlength(l, font=fnt)) / 2 if centre else x
        d.text((lx, y), l, font=fnt, fill=couleur)
        y += interligne
    return y

def mots(*t): return sum(len(re.findall(r"\w+", s or '')) for s in t)

def pied(im, chap, nb_chap):
    d = ImageDraw.Draw(im)
    # Avancement par chapitre : un trait par chapitre.
    x0, y0, l = 820, 1012, 1000
    pas = l / nb_chap
    for k in range(nb_chap):
        c = JAUNE if k + 1 <= chap else (45, 58, 85)
        d.rounded_rectangle([x0 + k * pas, y0, x0 + (k + 1) * pas - 8, y0 + 6], radius=3, fill=c)
    ic = ICONE.resize((40, 40))
    im.paste(ic, (x0, 948), ic)
    d.text((x0 + 54, 954), 'ASP Rail · démonstration', font=police('Inter-Medium.otf', 24), fill=GRIS2)

def telephone(im, fichier, tap):
    cap = Image.open(os.path.join(IMG, fichier)).convert('RGB')
    h = 920
    w = round(cap.width * h / cap.height)
    cap = cap.resize((w, h), Image.LANCZOS)
    x0, y0 = 300, 80
    ombre = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(ombre).rounded_rectangle([x0 - 10, y0 + 10, x0 + w + 30, y0 + h + 40], radius=64, fill=(0, 0, 0, 150))
    ombre = ombre.filter(ImageFilter.GaussianBlur(28))
    im.paste(ombre, (0, 0), ombre)
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([x0 - 16, y0 - 16, x0 + w + 16, y0 + h + 16], radius=62, fill=(6, 8, 14), outline=(52, 64, 92), width=3)
    masque = Image.new('L', (w, h), 0)
    ImageDraw.Draw(masque).rounded_rectangle([0, 0, w - 1, h - 1], radius=46, fill=255)
    if tap:
        k = w / 390
        bx, by, bw, bh = tap['x'] * k, tap['y'] * k, tap['width'] * k, tap['height'] * k
        cal = Image.new('RGBA', (w, h), (0, 0, 0, 0))
        c = ImageDraw.Draw(cal)
        p = 6
        r = min(22, (bh + 2 * p) / 2)
        c.rounded_rectangle([bx - p, by - p, bx + bw + p, by + bh + p], radius=r, fill=JAUNE + (46,), outline=JAUNE + (255,), width=6)
        halo = Image.new('RGBA', (w, h), (0, 0, 0, 0))
        ImageDraw.Draw(halo).rounded_rectangle([bx - p - 6, by - p - 6, bx + bw + p + 6, by + bh + p + 6], radius=r + 6, outline=JAUNE + (200,), width=10)
        halo = halo.filter(ImageFilter.GaussianBlur(8))
        cap = Image.alpha_composite(Image.alpha_composite(cap.convert('RGBA'), halo), cal).convert('RGB')
    im.paste(cap, (x0, y0), masque)

def scene_capture(e, chap_total):
    im = FOND.copy()
    telephone(im, e['fichier'], e.get('tap'))
    d = ImageDraw.Draw(im)
    x, l = 820, 1000
    d.text((x, 168), f"{e['chap']} · {e['nomChap'].upper()}", font=police('Inter-SemiBold.otf', 30), fill=JAUNE)
    y = ecrire(d, x, 222, e['titre'], police('Inter-Bold.otf', 68), BLANC, l, 82)
    ecrire(d, x, y + 30, e['texte'], police('Inter-Medium.otf', 42), GRIS, l, 60)
    pied(im, e['chap'], chap_total)
    return im

def scene_chapitre(num, nom):
    im = FOND.copy()
    d = ImageDraw.Draw(im)
    d.text((W / 2, 400), 'CHAPITRE ' + str(num), font=police('Inter-SemiBold.otf', 36), fill=JAUNE, anchor='mm')
    ecrire(d, 260, 460, nom, police('Inter-Bold.otf', 92), BLANC, 1400, 110, centre=True)
    return im

def scene_titre(e):
    im = FOND.copy()
    d = ImageDraw.Draw(im)
    ic = ICONE.resize((220, 220))
    im.paste(ic, ((W - 220) // 2, 210), ic)
    d.text((W / 2, 520), e['titre'], font=police('Inter-ExtraBold.otf', 128), fill=BLANC, anchor='mm')
    y = ecrire(d, 310, 620, e['texte'], police('Inter-Medium.otf', 46), GRIS, 1300, 64, centre=True)
    if e.get('reponse'):
        d.text((W / 2, y + 50), e['reponse'], font=police('Inter-SemiBold.otf', 46), fill=JAUNE, anchor='mm')
    return im

def scene_question(e):
    im = FOND.copy()
    d = ImageDraw.Draw(im)
    x, l = 260, 1400
    d.text((x, 250), 'QUESTION', font=police('Inter-SemiBold.otf', 34), fill=JAUNE)
    y = ecrire(d, x, 310, e['titre'], police('Inter-Bold.otf', 84), BLANC, l, 100)
    d.rounded_rectangle([x, y + 36, x + 90, y + 42], radius=3, fill=JAUNE)
    ecrire(d, x, y + 70, e['texte'], police('Inter-Medium.otf', 48), GRIS, l, 68)
    return im

def coche(d, cx, cy, s, c):
    d.line([(cx - s, cy), (cx - s / 3, cy + s * 0.7), (cx + s, cy - s * 0.7)], fill=c, width=7, joint='curve')

def scene_quiz(e):
    im = FOND.copy()
    d = ImageDraw.Draw(im)
    q = json.loads(e['texte'])
    revele = 'bonne' in q
    x, l = 260, 1400
    d.text((x, 120), 'RÉPONSE' if revele else 'QUIZ · À VOUS DE JOUER', font=police('Inter-SemiBold.otf', 34), fill=JAUNE)
    y = ecrire(d, x, 178, e['titre'], police('Inter-Bold.otf', 64), BLANC, l, 78) + 34
    fnt = police('Inter-SemiBold.otf', 42)
    for i, c in enumerate(q['choix']):
        bon = revele and i == q['bonne']
        terne = revele and not bon
        fill = (20, 83, 45) if bon else (27, 39, 66)
        out = VERT if bon else (52, 66, 98)
        d.rounded_rectangle([x, y, x + l, y + 96], radius=24, fill=fill, outline=out, width=4 if bon else 2)
        d.ellipse([x + 22, y + 20, x + 78, y + 76], fill=VERT if bon else (JAUNE if not terne else (70, 82, 110)))
        d.text((x + 50, y + 48), 'ABCD'[i], font=police('Inter-Bold.otf', 34), fill=(10, 16, 30), anchor='mm')
        d.text((x + 106, y + 48), c, font=fnt, fill=(120, 132, 158) if terne else BLANC, anchor='lm')
        if bon: coche(d, x + l - 56, y + 48, 20, VERT)
        y += 116
    if revele and e.get('reponse'):
        ecrire(d, x, y + 16, e['reponse'], police('Inter-Medium.otf', 40), GRIS, l, 56)
    return im

# ---------- Plan des scènes ----------
entrees = [json.loads(l) for l in open(os.path.join(OUT, 'manifeste.jsonl'), encoding='utf8')]
chap_total = max(e['chap'] for e in entrees if e.get('fichier'))
plan = []
vu = set()
for e in entrees:
    if e['chap'] not in vu:
        vu.add(e['chap'])
        if 1 < e['chap'] < 14:
            plan.append(('chapitre', e, 1.8))
    if e.get('fichier'):
        plan.append(('capture', e, max(3.5, min(6.0, 1.7 + 0.155 * mots(e['titre'], e['texte'])))))
    elif e.get('carte') == 'titre' or e.get('carte') == 'fin':
        plan.append((e['carte'], e, e.get('duree') or 6))
    elif e.get('carte') == 'question':
        plan.append(('question', e, max(6, min(9.5, 2.5 + 0.2 * mots(e['titre'], e['texte'])))))
    elif e.get('carte') == 'quiz':
        d = e.get('duree') or 6
        if e.get('reponse'): d = max(d, 3.5 + 0.22 * mots(e['reponse']))
        plan.append(('quiz', e, d))

def dessiner(i):
    genre, e, _ = plan[i]
    if genre == 'capture': im = scene_capture(e, chap_total)
    elif genre == 'chapitre': im = scene_chapitre(e['chap'], e['nomChap'])
    elif genre in ('titre', 'fin'): im = scene_titre(e)
    elif genre == 'question': im = scene_question(e)
    else: im = scene_quiz(e)
    im.save(os.path.join(SC, f'{i:03d}.png'))

if __name__ == '__main__':
    seules = [int(a) for a in sys.argv[1:] if a.isdigit()]
    with ThreadPoolExecutor(4) as ex: list(ex.map(dessiner, seules or range(len(plan))))
    total = sum(p[2] for p in plan)
    print(f'{len(plan)} scènes, {total / 60:.1f} min')
    if seules or 'apercu' in sys.argv: sys.exit()
    noir = os.path.join(SC, 'noir.png')
    Image.new('RGB', (W, H), (11, 18, 32)).save(noir)
    enc = ['-c:v', 'libx264', '-crf', '20', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-r', str(FPS)]
    def encoder(i):
        dur = plan[i][2]
        avant = os.path.join(SC, f'{i - 1:03d}.png') if i else noir
        cur = os.path.join(SC, f'{i:03d}.png')
        tmp = os.path.join(CL, f'{i:03d}.tmp.mp4')
        fc = (f'[0]format=yuv420p,loop=-1:1,trim=duration={FONDU},setpts=PTS-STARTPTS[a];'
              f'[1]format=yuv420p,loop=-1:1,trim=duration={dur:.2f},setpts=PTS-STARTPTS[b];'
              f'[a][b]xfade=transition=fade:duration={FONDU}:offset=0[v]')
        r = subprocess.run(['ffmpeg', '-y', '-v', 'error', '-framerate', str(FPS), '-i', avant, '-framerate', str(FPS), '-i', cur,
                            '-filter_complex', fc, '-map', '[v]', *enc, tmp])
        if r.returncode == 0: os.replace(tmp, os.path.join(CL, f'{i:03d}.mp4'))
        return r.returncode
    with ThreadPoolExecutor(4) as ex: codes = list(ex.map(encoder, range(len(plan))))
    assert not any(codes), codes
    with open(os.path.join(CL, 'liste.txt'), 'w') as f:
        for i in range(len(plan)): f.write(f"file '{i:03d}.mp4'\n")
    final = os.path.join(OUT, 'ASP-Rail-demo.mp4')
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', os.path.join(CL, 'liste.txt'), '-c', 'copy', '-movflags', '+faststart', final + '.tmp.mp4'], check=True)
    os.replace(final + '.tmp.mp4', final)
    print(final)
