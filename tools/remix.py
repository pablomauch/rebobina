"""Remix original de 9 s para la intro de Rebobina.
El mismo gancho (La-Do-Mi-Re) pasa por tres épocas: soul/funk -> synthpop 80s -> reggaetón,
unidas por un scratch, un rebobinado y un frenazo de cinta; golpe final a los 6,45 s (aparece el logo)."""
import numpy as np, sys
from scipy.signal import butter, sosfilt, fftconvolve

SR = 44100
DUR = 9.0
N = int(SR * DUR)
rng = np.random.default_rng(7)
BPM = 110; B = 60 / BPM  # 0,545 s

def t_(sec): return np.arange(int(sec * SR)) / SR
def hz(n): return 440 * 2 ** ((n - 69) / 12)  # nota MIDI
def lp(x, f, o=2): return sosfilt(butter(o, f, 'low', fs=SR, output='sos'), x)
def hp(x, f, o=2): return sosfilt(butter(o, f, 'high', fs=SR, output='sos'), x)
def bp(x, a, b, o=2): return sosfilt(butter(o, [a, b], 'band', fs=SR, output='sos'), x)
def env(n, a, d):  # ataque lineal, caída exponencial
    t = np.arange(n) / SR
    e = np.exp(-t / d)
    na = max(1, int(a * SR)); e[:na] *= np.linspace(0, 1, na)
    return e

L = np.zeros(N); R = np.zeros(N)
def add(sig, at, g=1.0, pan=0.0):
    i = int(at * SR)
    if i >= N or i + len(sig) <= 0: return
    s = sig[: N - i] * g
    L[i:i + len(s)] += s * np.sqrt((1 - pan) / 2) * 1.414
    R[i:i + len(s)] += s * np.sqrt((1 + pan) / 2) * 1.414

# ---------- instrumentos ----------
def kick(punch=1.0, dec=.32):
    t = t_(.45); f = 45 + 110 * np.exp(-t / .045) * punch
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) * env(len(t), .001, dec) + .3 * lp(rng.standard_normal(len(t)), 3000) * env(len(t), 0, .006)
def snare(gated=False):
    n = int(.35 * SR); t = np.arange(n) / SR
    s = bp(rng.standard_normal(n), 1200, 7000) * env(n, .001, .09) * .8 + np.sin(2 * np.pi * 190 * t) * env(n, .001, .05) * .6
    if gated:  # reverb de los 80 cortada
        ir = rng.standard_normal(int(.5 * SR)) * np.exp(-np.arange(int(.5 * SR)) / SR / .25)
        w = fftconvolve(s, ir)[:n] * .05
        g = np.ones(n); g[int(.22 * SR):] = np.linspace(1, 0, n - int(.22 * SR)) ** 3
        s = (s + w) * g
    return s
def clap():
    n = int(.25 * SR); s = np.zeros(n)
    for k, d in enumerate((0, .01, .02, .032)):
        i = int(d * SR); m = n - i
        s[i:] += bp(rng.standard_normal(m), 900, 5000) * env(m, .0005, .012 if k < 3 else .09)
    return s
def hat(open_=False):
    n = int((.25 if open_ else .06) * SR)
    return hp(rng.standard_normal(n), 7500, 4) * env(n, .0005, .08 if open_ else .018)
def tone(freq, dur, kind='saw', det=0.0):
    t = t_(dur)
    def one(f):
        ph = (f * t) % 1
        if kind == 'saw': return 2 * ph - 1
        if kind == 'sq': return np.where(ph < .5, 1., -1.)
        if kind == 'tri': return 4 * np.abs(ph - .5) - 1
        return np.sin(2 * np.pi * ph)
    s = one(freq)
    if det: s = (s + one(freq * 2 ** (det / 1200)) + one(freq * 2 ** (-det / 1200))) / 3
    return s
def epiano(n, dur):  # piano eléctrico sencillo (FM)
    t = t_(dur); f = hz(n)
    mod = np.sin(2 * np.pi * f * 2 * t) * 1.6 * np.exp(-t / .25)
    return np.sin(2 * np.pi * f * t + mod) * env(len(t), .003, .6)
def bass_note(n, dur, kind='saw', cut=700, d=.25):
    s = tone(hz(n), dur, kind)
    return lp(s, cut, 2) * env(len(s), .003, d)
def chord(notes, dur, kind='saw', cut=1800, a=.01, d=.5, det=12):
    s = sum(tone(hz(n), dur, kind, det) for n in notes) / len(notes)
    return lp(s, cut) * env(len(s), a, d)

HOOK = [69, 72, 76, 74]  # La Do Mi Re: "re-bo-bi-na"

# ---------- 0: aguja que cae + crujido ----------
add(lp(rng.standard_normal(int(.15 * SR)), 300) * env(int(.15 * SR), .001, .03), .02, .9)
crackle = (rng.standard_normal(N) * .006 + (rng.random(N) < .0012) * rng.standard_normal(N) * .5)
crackle = hp(crackle, 1500)
add(crackle, 0, .5)

# ---------- A: soul/funk (0,30 -> 1,94 s, 3 tiempos) ----------
A0 = .30
for b in range(3):
    t0 = A0 + b * B
    add(kick(.8, .25), t0, .8)
    if b == 1: add(snare(), t0, .6)
    for h in range(4): add(hat(), t0 + h * B / 4, .25 if h % 2 else .4, .3)
    add(epiano(57, B * .9) + epiano(60, B * .9) + epiano(64, B * .9) + epiano(67, B * .9), t0, .18, -.2)  # Am7
    add(bass_note(45 if b != 2 else 43, B * .45, 'tri', 500, .2), t0, .55)
    add(bass_note(57, B * .25, 'tri', 500, .1), t0 + B * .5, .35)
for k, n in enumerate(HOOK[:3]):  # gancho en guitarra/órgano limpio
    s = tone(hz(n), B * .5, 'tri') * env(int(B * .5 * SR), .005, .18)
    add(lp(s, 2500), A0 + k * B + B * .5, .22, .25)
A_END = A0 + 3 * B

# ---------- scratch (sobre lo que acaba de sonar) ----------
def scratch(at, dur, src_at, moves=4):
    seg = (L + R)[int(src_at * SR):int((src_at + .5) * SR)].copy()
    n = int(dur * SR); t = np.arange(n) / SR
    pos = .18 * (1 - np.cos(2 * np.pi * moves * t / dur)) / 2 * SR  # adelante y atrás
    pos += .05 * SR
    out = np.interp(pos, np.arange(len(seg)), seg)
    out = bp(out, 300, 6000) * np.minimum(1, 3 * np.abs(np.sin(np.pi * moves * t / dur)) + .05)
    return out
sc = scratch(A_END, .26, A0 + B, 3)
add(np.zeros(1), 0)
L[int(A_END * SR):int((A_END + .26) * SR)] *= .15; R[int(A_END * SR):int((A_END + .26) * SR)] *= .15
add(sc, A_END, .9)

# ---------- B: synthpop 80 (2,20 -> 4,38 s, 4 tiempos) ----------
B0 = A_END + .26
chords80 = [[57, 60, 64], [53, 57, 60], [55, 59, 62], [57, 60, 64]]  # Am F G Am
for b in range(4):
    t0 = B0 + b * B
    add(kick(1.0, .3), t0, .9)
    if b % 2 == 1: add(snare(True), t0, .7)
    for h in range(2): add(hat(), t0 + h * B / 2 + B / 4, .3, -.3)
    add(chord(chords80[b], B, 'saw', 2200, .02, .7, 14), t0, .2, .15)
    for e in range(4):  # bajo en corcheas
        n = chords80[b][0] - 12
        add(bass_note(n if e % 2 == 0 else n + 12, B / 4 * .9, 'saw', 900, .1), t0 + e * B / 4, .4)
for k, n in enumerate(HOOK):  # gancho en sintetizador con eco
    s = lp(tone(hz(n + 12), B * .45, 'sq', 8) * env(int(B * .45 * SR), .005, .2), 3000)
    for e in range(3): add(s, B0 + k * B + e * B * .75, .14 * .45 ** e, (-.4, .4, 0)[e])
B_END = B0 + 4 * B

# ---------- rebobinado: lo último sonando al revés y acelerando ----------
def rewind(at, dur, src_from, src_len):
    seg = (L + R)[int(src_from * SR):int((src_from + src_len) * SR)][::-1].copy()
    n = int(dur * SR); t = np.arange(n) / n
    pos = (t ** 1.6) * (len(seg) - 1)
    out = np.interp(pos, np.arange(len(seg)), seg)
    return hp(out, 200) * np.linspace(.6, 1, n)
rw = rewind(B_END, .27, B_END - 1.2, 1.2)
add(rw, B_END, .55)

# ---------- C: reggaetón / dembow (4,65 -> 6,29 s, 3 tiempos) ----------
C0 = B_END + .27
for b in range(3):
    t0 = C0 + b * B
    add(kick(1.1, .28), t0, .95); add(kick(1.1, .2), t0 + B / 2, .7)
    add(clap(), t0 + B * .375, .5, .1); add(clap(), t0 + B * .75, .5, -.1)  # tresillo dembow
    for h in range(4): add(hat(), t0 + h * B / 4, .2, .35)
    add(chord([57, 60, 64, 67], B * .2, 'saw', 3000, .003, .08, 10), t0 + B * .75, .22, 0)  # stab
    sub = tone(hz(33), B * .9, 'sine') * env(int(B * .9 * SR), .005, .35)
    add(sub, t0, .6)
for k, n in enumerate(HOOK[:3]):  # gancho en pluck
    s = lp(tone(hz(n + 12), B * .3, 'saw', 6), 4000) * env(int(B * .3 * SR), .002, .08)
    add(s, C0 + k * B + B * .25, .2, .2)
C_END = C0 + 3 * B

# ---------- frenazo de cinta + golpe final con el logo ----------
HIT = 6.45
seg = (L + R)[int((C_END - .5) * SR):int(C_END * SR)].copy()
n = int((HIT - C_END) * SR) if HIT > C_END else int(.16 * SR)
rate = np.linspace(1, .05, n)
pos = np.cumsum(rate); pos = pos / pos[-1] * (len(seg) * .55)
stop = np.interp(pos, np.arange(len(seg)), seg) * np.linspace(1, .3, n)
i0 = int(C_END * SR); L[i0:] *= 0; R[i0:] *= 0
add(lp(stop, 3000), C_END, .5)
add(crackle[: int(2.6 * SR)], HIT, .12)

big = kick(1.2, .5) * 1.0
crash = hp(rng.standard_normal(int(2.4 * SR)), 4000) * env(int(2.4 * SR), .002, .7)
add(big, HIT, 1.0); add(crash, HIT, .07, -.3); add(crash, HIT + .012, .07, .3)
pad_notes = [45, 57, 60, 64, 67, 71]  # Am9
pad = sum(tone(hz(n), 2.55, 'saw', 18) for n in pad_notes) / len(pad_notes)
pe = np.minimum(1, np.arange(len(pad)) / SR / .06) * np.exp(-np.arange(len(pad)) / SR / 1.9)
pad = lp(pad, 2400) * pe
ir = rng.standard_normal(int(1.6 * SR)) * np.exp(-np.arange(int(1.6 * SR)) / SR / .5)
padv = fftconvolve(pad, ir)[: len(pad)] * .012
add(pad, HIT, .32, -.15); add(padv, HIT, .3, .15)
for k, n in enumerate(HOOK):  # el gancho final, lento, en piano eléctrico
    add(epiano(n, 1.2), HIT + .12 + k * .28, .22, (-.3, -.1, .1, .3)[k])

# ---------- master ----------
mix = np.stack([L, R], 1)
fade = np.ones(N); fl = int(.6 * SR); fade[-fl:] = np.linspace(1, 0, fl) ** 2
mix *= fade[:, None]
mix = mix / np.max(np.abs(mix)) * 1.4
mix = np.tanh(mix) * .9
out = (mix * 32767).astype(np.int16)
import wave
with wave.open(sys.argv[1], 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(out.tobytes())
print('secciones', round(A_END, 2), round(B0, 2), round(B_END, 2), round(C0, 2), round(C_END, 2), 'golpe', HIT)
