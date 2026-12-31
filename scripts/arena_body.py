"""ARENA 경기 선수의 몸 — 공개 인체 모형(MakeHuman, CC0)에 유니폼을 입혀 web/public/arena/body.bin 으로 굽는다.

사용: python scripts/arena_body.py [받아 둔 폴더]   (폴더에 없으면 받는다. 결과 파일은 저장소에 있으므로 모양을 바꿀 때만 돌린다)
좌표: x = 선수의 오른쪽, y = 앞, z = 위(m). 팔다리를 곧게 내린 자세 하나 — 관절은 화면의 셰이더가 돌린다(web/lib/arena/pitch3d.ts).
출처: https://github.com/makehumancommunity/makehuman 의 base.obj · targets · default_weights — LICENSE.md C 항, CC0 1.0.
"""
import heapq, json, os, sys, urllib.request
import numpy as np
from scipy.spatial import cKDTree

SRC = "https://raw.githubusercontent.com/makehumancommunity/makehuman/master/makehuman/data/"
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, "..", "web", "public", "arena", "body.bin")
CACHE = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", ".cache", "arena_body")
# 젊은 남자 세 인종의 가운데 얼굴 + 군살 없는 근육형
SHAPE = {"caucasian-male-young": 1 / 3, "african-male-young": 1 / 3, "asian-male-young": 1 / 3, "universal-male-young-maxmuscle-averageweight": 0.30, "universal-male-young-maxmuscle-minweight": 0.35, "universal-male-young-averagemuscle-minweight": 0.20, "universal-male-young-averagemuscle-averageweight": 0.15}
PART = {n: i for i, n in enumerate(["body", "head", "thighL", "thighR", "shinL", "shinR", "armL", "armR", "foreL", "foreR", "footL", "footR"])}
INK = {n: i for i, n in enumerate(["skin", "shirt", "shorts", "sock", "boot", "hair", "eye", "flag", "card"])}
TALL = 1.83


def fetch(rel: str) -> str:
    p = os.path.join(CACHE, os.path.basename(rel)); q = os.path.join(CACHE, "t", os.path.basename(rel))
    if os.path.exists(q): return q
    if not os.path.exists(p):
        os.makedirs(CACHE, exist_ok=True); r = urllib.request.Request(SRC + rel, headers={"User-Agent": "asset-fetch"})
        with urllib.request.urlopen(r, timeout=60) as f, open(p, "wb") as o: o.write(f.read())
    return p


def load():
    V, F, g = [], {}, None
    for l in open(fetch("3dobjs/base.obj")):
        if l.startswith("v "): V.append([float(x) for x in l.split()[1:4]])
        elif l.startswith("g "): g = l.split()[1]; F.setdefault(g, [])
        elif l.startswith("f "): F[g].append([int(x.split("/")[0]) - 1 for x in l.split()[1:]])
    V = np.array(V)
    for n, k in SHAPE.items():
        for l in open(fetch(f"targets/macrodetails/{n}.target")):
            if l[0] in "#\n": continue
            i, *d = l.split(); V[int(i)] += k * np.array([float(x) for x in d])
    W = json.load(open(fetch("rigs/default_weights.mhw")))["weights"]
    V = np.stack([-V[:, 0], V[:, 2], V[:, 1]], 1) * 0.1                                        # 화면 좌표로
    return V, F, W


V, F, WJ = load(); N = len(V)
joint = lambda n: V[sorted({i for q in F["joint-" + n] for i in q})].mean(0)
body = np.array(F["body"]); lo = V[body.ravel(), 2].min(); hi = V[body.ravel(), 2].max(); K = TALL / (hi - lo); V = (V - [0, 0, lo]) * K
W = {n: np.zeros(N) for n in WJ}
for n, l in WJ.items():
    for i, w in l: W[n][i] = w
tot = sum(W.values())
# 도움 모형(타이즈·눈)에는 무게가 없다 — 가까운 몸의 무게를 옮긴다
bare = np.where(tot < 1e-6)[0]; has = np.where(tot >= 1e-6)[0]; near = cKDTree(V[has]).query(V[bare], k=4); d = 1 / (near[0] + 1e-4); d /= d.sum(1, keepdims=True)
for n in W: W[n][bare] = (W[n][has][near[1]] * d).sum(1)
tot = sum(W.values()); 
for n in W: W[n] /= np.maximum(tot, 1e-9)
grp = lambda *ps: sum((W[n] for n in W if any(n.startswith(p) for p in ps)), np.zeros(N))
FING = ("finger", "metacarpal", "wrist"); SEG = {}
for s in "LR":
    e = lambda *ps: sum((W[n] for n in W if n.endswith("." + s) and any(n.startswith(p) for p in ps)), np.zeros(N))
    SEG["arm" + s] = e("upperarm"); SEG["fore" + s] = e("lowerarm", *FING); SEG["thigh" + s] = e("upperleg"); SEG["shin" + s] = e("lowerleg"); SEG["foot" + s] = e("foot", "toe")
SEG["head"] = grp("neck", "head", "jaw", "eye", "levator", "oculi", "orbic", "oris", "risor", "special", "tongue")


def turn(a, b):
    """a 방향을 b 방향으로 돌리는 행렬."""
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b); v = np.cross(a, b); c = a @ b; k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + k + k @ k / (1 + c)


# 1) 팔다리를 곧게 — 무게만큼 섞어 돌린다(위 관절부터)
DOWN = np.array([0, 0, -1.0]); J = {}; X = V.copy(); JX = {}
for s, m in (("L", "l"), ("R", "r")):
    for n, o in (("shoulder", "shoulder"), ("elbow", "elbow"), ("wrist", "hand"), ("hip", "upper-leg"), ("knee", "knee"), ("ankle", "ankle")): J[n + s] = (joint(f"{m}-{o}"))
    JX.update({k: v.copy() for k, v in J.items() if k.endswith(s)})
    for chain, a, b in ((("arm", "fore"), "shoulder", "elbow"), (("fore",), "elbow", "wrist"), (("thigh", "shin", "foot"), "hip", "knee"), (("shin", "foot"), "knee", "ankle")):
        R = turn(JX[b + s] - JX[a + s], DOWN); o = JX[a + s]; w = np.clip(sum(SEG[c + s] for c in chain), 0, 1)[:, None]; X = X * (1 - w) + ((X - o) @ R.T + o) * w
        kids = {"shoulder": ("elbow", "wrist"), "elbow": ("wrist",), "hip": ("knee", "ankle"), "knee": ("ankle",)}[a]
        for k in kids: JX[k + s] = (JX[k + s] - o) @ R.T + o
    # 발은 평평하게 앞을 본다
    w = SEG["foot" + s][:, None]; o = JX["ankle" + s]; vs = np.where((SEG["foot" + s] > .9) & (np.arange(N) < 13380))[0]; toe = X[vs][np.argsort(-X[vs][:, 1])[:20]].mean(0); heel = X[vs][np.argsort(X[vs][:, 1])[:20]].mean(0); f = toe - heel; f[2] = 0
    R = turn(f, np.array([.12 * (1 if s == "R" else -1), 1.0, 0])); X = X * (1 - w) + ((X - o) @ R.T + o) * w
X[:, 2] -= X[body.ravel(), 2].min()
low = X[body.ravel(), 2].min(); neck = joint("neck"); waist = joint("spine-3")
print("관절", {k: np.round(v, 3).tolist() for k, v in JX.items()}, "neck", neck.round(3), "waist", waist.round(3), "키", X[body.ravel(), 2].max().round(3))


# 2) 조각마다 면을 고르고 옷은 바깥으로 띄운다
def sm(v, a, b): t = np.clip((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def tri(q): return np.array([t for f in q for t in ((f[0], f[1], f[2]), (f[0], f[2], f[3]))]) if len(q) else np.zeros((0, 3), int)
def normals(P, T):
    n = np.zeros_like(P); f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    for k in range(3): np.add.at(n, T[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
def pack(T): ids = np.unique(T); m = -np.ones(T.max() + 1, int); m[ids] = np.arange(len(ids)); return ids, m[T]
def edges(T):
    e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); u, inv, c = np.unique(np.sort(e, 1), axis=0, return_inverse=True, return_counts=True); inv = inv.ravel(); return u, e[c[inv] == 1]
def relax(P, T, n, keep=None, k=.5):
    u, b = edges(T); fix = np.zeros(len(P), bool); fix[b.ravel()] = True
    if keep is not None: fix |= keep
    deg = np.zeros(len(P)); np.add.at(deg, u.ravel(), 1); P = P.copy()
    for _ in range(n):
        s_ = np.zeros_like(P); np.add.at(s_, u[:, 0], P[u[:, 1]]); np.add.at(s_, u[:, 1], P[u[:, 0]]); q = s_ / np.maximum(deg, 1)[:, None]; P[~fix] += k * (q - P)[~fix]
    return P
def loops(T):
    _, b = edges(T); nx = {int(a): int(c) for a, c in b}; out = []
    while nx:
        a = next(iter(nx)); l = [a]; c = nx.pop(a)
        while c != a and c in nx: l.append(c); c = nx.pop(c)
        out.append(l)
    return out
def skirt(P, T, loop, rings):
    """가장자리에서 옷자락을 이어 내린다 — rings = [(높이, 바깥으로)]."""
    c = P[loop].mean(0); prev = list(loop); add = []; f = []; base = len(P); o = P[loop] - c; o[:, 2] = 0; r = np.linalg.norm(o, axis=1, keepdims=True); o = o / r
    for z, out in rings:
        q = P[loop] + o * out; q[:, 2] = z; ids = list(range(base, base + len(loop))); base += len(loop); add.append(q)
        for k in range(len(loop)): a, b = prev[k], prev[(k + 1) % len(loop)]; d, e = ids[k], ids[(k + 1) % len(loop)]; f += [(b, a, d), (b, d, e)]
        prev = ids
    return np.vstack([P] + add), np.vstack([T, np.array(f)])

def clip(P, T, f):
    """f > 0 인 쪽만 남긴다 — 경계를 지나는 면은 그 자리에서 자른다."""
    v = f(P) if f.__code__.co_argcount == 1 else f(P, normals(P, T)); P = list(P); mid = {}; o = []
    def cut(a, b):
        k = (min(a, b), max(a, b))
        if k not in mid: t = v[a] / (v[a] - v[b]); mid[k] = len(P); P.append(P[a] + (P[b] - P[a]) * t)
        return mid[k]
    for t in T:
        q = []
        for k in range(3):
            a, b = int(t[k]), int(t[(k + 1) % 3])
            if v[a] > 0: q.append(a)
            if (v[a] > 0) != (v[b] > 0): q.append(cut(a, b))
        for k in range(1, len(q) - 1): o.append((q[0], q[k], q[k + 1]))
    P = np.array(P); ids, t = pack(np.array(o)); return P[ids], t
def even(P, T, n=2):
    """가장자리 고리의 점 간격을 고른다."""
    P = P.copy()
    for l in loops(T):
        for _ in range(n): P[l] = .5 * P[l] + .25 * (P[np.roll(l, 1)] + P[np.roll(l, -1)])
    return P
def ring(P, t, l, q):
    ids = np.arange(len(P), len(P) + len(l)); f = []
    for k in range(len(l)): a, b, d, e = l[k], l[(k + 1) % len(l)], ids[k], ids[(k + 1) % len(l)]; f += [(b, a, d), (b, d, e)]
    return np.vstack([P, q]), np.vstack([t, f]), list(ids)

legs = {s: np.clip(SEG["thigh" + s] + SEG["shin" + s] + SEG["foot" + s], 0, 1) for s in "LR"}; arms = {s: np.clip(SEG["arm" + s] + SEG["fore" + s], 0, 1) for s in "LR"}; arm = arms["L"] + arms["R"]; leg = legs["L"] + legs["R"]
BT, TT = tri(F["body"]), tri(F["helper-tights"])
SLEEVE, WAIST, HEM, SHORTS, KNEE, BAND, CUFF, LOW = 1.235, 1.06, .838, .76, .612, .468, .108, .088
Z = X[:, 2]; allv = lambda T, m: T[m[T].all(1)]; anyv = lambda T, m: T[m[T].any(1)]; out = []; flesh = np.arange(N) < 13380

WAY = .045; XN = normals(X, np.vstack([BT, TT])); tree, tree6 = cKDTree(X), cKDTree(np.hstack([X, XN * WAY]))                                    # 면이 향하는 쪽도 거리로 센다 — 맞닿은 옆구리와 팔 안쪽을 가른다
def pull(P, Nn=None, k=6): d, i = tree.query(P, k=k) if Nn is None else tree6.query(np.hstack([P, Nn * WAY]), k=k); w = 1 / (d + 2e-3) ** 2; w /= w.sum(1, keepdims=True); return lambda a: (a[i] * w).sum(1)

def piece(name, ink, T, grow, smooth, n, cuts=(), done=None):
    ids, t = pack(T); P = X[ids]; nm = normals(relax(P, t, 2), t); P = P + nm * grow(P, ids)[:, None]; P = relax(P, t, smooth)
    for f in cuts: P, t = clip(P, t, f)
    if done: P, t = done(P, t)
    out.append((name, INK[ink], P, t, n))
def radial(Q, th, c, w=.32):
    """점들의 바깥 둘레 — 방향 th 마다 가장 먼 거리(이웃 방향까지 봐서 매끈하게)."""
    a = np.arctan2(Q[:, 1] - c[1], Q[:, 0] - c[0]); r_ = np.hypot(Q[:, 0] - c[0], Q[:, 1] - c[1]); g = np.linspace(-np.pi, np.pi, 73)[:-1]; gap = lambda t: np.abs((a - t + np.pi) % (2 * np.pi) - np.pi)
    m = np.array([np.max(np.where(gap(t) < w, r_ * np.cos(np.clip(gap(t), 0, 1.5)), 0)) for t in g]); m = (np.roll(m, 1) + 2 * m + np.roll(m, -1)) / 4
    return np.interp((th + np.pi) % (2 * np.pi) - np.pi, np.append(g, np.pi), np.append(m, m[0]))
NY = float(X[(SEG["head"] > .5) & (Z > 1.54) & (Z < 1.58) & flesh][:, 1].mean())                                       # 목의 가운데
def neckline(P): y = P[:, 1] - NY; return np.minimum(np.hypot(P[:, 0] / .076, y / np.where(y > 0, .064, .070)) - 1, (1.568 - .25 * np.maximum(y, 0) - P[:, 2]) / .07)                      # 0 = 목둘레선
hips = X[(Z > .78) & (Z < 1.12) & (arm < .3) & (np.arange(N) >= 15328) & (np.arange(N) < 18002)]

# 셔츠 — 몸통과 위팔. 허리 아래는 골반을 덮는 통으로 이어 내린다
def shirt(P, t):
    for l in loops(t):
        c = P[l].mean(0)
        if c[2] < 1.15:
            c0 = np.array([0, P[l][:, 1].mean()]); th = np.arctan2(P[l][:, 1] - c0[1], P[l][:, 0]); wide = np.hypot(P[l][:, 0], P[l][:, 1] - c0[1]); prev = l
            for z in (1.01, .955, .90, HEM + .012, HEM):
                q = hips[np.abs(hips[:, 2] - max(z, .87)) < .03]; wide = np.maximum(radial(q, th, c0) + .016 + .010 * sm(-z, -1.02, -.83), wide * .97); P, t, prev = ring(P, t, prev, np.stack([np.cos(th) * wide, c0[1] + np.sin(th) * wide, np.full(len(l), z)], 1))
        elif c[2] > 1.45:
            y = P[l] - [0, NY, 0]; prev = l
            for k, dz in ((.955, .006), (.90, .014)): P, t, prev = ring(P, t, prev, np.stack([y[:, 0] * k, y[:, 1] * k + NY, P[l][:, 2] + dz], 1))
        else: o = P[l] - c; prev = l; P, t, prev = ring(P, t, prev, P[l] + o * [.05, .05, 0] - [0, 0, .012])
    return P, t
near_arm = (arm > .5) & (Z < SLEEVE - .05)
piece("shirt", "shirt", allv(TT, (leg < .6) & (Z > WAIST - .06) & ~near_arm & ((SEG["foreL"] + SEG["foreR"]) < .75)), lambda P, i: .012 + .008 * sm(-P[:, 2], -1.3, -1.1) * (arm[i] < .5) + .006 * arm[i] * sm(-P[:, 2], -1.42, -1.25), 6, 640,
      [neckline, lambda P, n: np.where(pull(P, n)(arm) > .5, P[:, 2] - SLEEVE, 1), lambda P, n: np.where(pull(P, n)(arm) <= .5, P[:, 2] - WAIST, 1)], shirt)
# 반바지 — 허리부터 허벅지 가운데, 통은 넓게
def shorts(P, t):
    for l in loops(t):
        c = P[l].mean(0)
        if c[2] > .86: continue
        o = P[l] - c; o[:, 2] = 0; o /= np.linalg.norm(o, axis=1, keepdims=True); prev = l
        for z, k in ((.71, .007), (.66, .012), (KNEE + .012, .016), (KNEE, .0165)): q = P[l] + o * k; q[:, 2] = z; g = np.sign(c[0]); q[:, 0] = np.where(q[:, 0] * g < .004, .004 * g, q[:, 0]); P, t, prev = ring(P, t, prev, q)
    return P, t
piece("shorts", "shorts", allv(TT, (Z < 1.02) & (Z > SHORTS - .05) & (arm < .3)), lambda P, i: .003 + .014 * sm(-P[:, 2], -.95, -.80), 6, 380, [lambda P: .985 - P[:, 2], lambda P: P[:, 2] - SHORTS], shorts)
for s in "LR":
    g = 1 if s == "R" else -1; side = X[:, 0] * g > 0; zero = lambda P, i: np.zeros(len(P))
    piece("sock" + s, "sock", allv(TT, side & (Z < BAND + .06) & (Z > .02) & (leg > .5)), lambda P, i: .0055 + .004 * sm(P[:, 1], -.01, .05) * sm(P[:, 2], .15, .3), 2, 100, [lambda P: BAND - P[:, 2], lambda P: P[:, 2] - LOW])
    def sole(P, t): P = P.copy(); P[:, 2] = np.where(P[:, 2] < .03, .004 + (P[:, 2] - P[:, 2].min()) * .55, P[:, 2]); return P, t
    piece("boot" + s, "boot", allv(TT, side & (Z < CUFF + .05) & (leg > .5)), lambda P, i: np.full(len(P), .0125), 4, 160, [lambda P: CUFF + .012 * np.sin(np.clip((P[:, 1] + .03) * 18, -1.5, 1.5)) * -1 - P[:, 2]], sole)
    piece("knee" + s, "skin", allv(BT, side & (Z < .78) & (Z > BAND - .08) & (leg > .5)), zero, 0, 90, [lambda P: .72 - P[:, 2], lambda P: P[:, 2] - (BAND - .03)])
    piece("arm" + s, "skin", allv(BT, side & (arm > .5) & (Z < SLEEVE + .07)), zero, 0, 330, [lambda P: SLEEVE + .035 - P[:, 2]])
piece("head", "skin", allv(BT, (Z > 1.44) & ((np.hypot(X[:, 0], X[:, 1] - NY) < .115) | (Z > 1.60))), zero, 0, 1500, [lambda P: np.where(P[:, 2] < 1.60, .16 - np.hypot(P[:, 0] / .076, (P[:, 1] - NY) / .070) + 1, 1), lambda P: P[:, 2] - 1.46])
for e_ in ("l", "r"): piece("eye" + e_, "eye", tri(F[f"helper-{e_}-eye"]), zero, 0, 40)
# 머리카락 — 두피를 본떠 띄운 껍질. 길이는 화면에서 선수마다 다르게 부풀린다
hd = X[(SEG["head"] > .9) & flesh]; YC = float((hd[hd[:, 2] > 1.75][:, 1].max() + hd[hd[:, 2] > 1.75][:, 1].min()) / 2)
def hairline(P): a = np.arctan2(P[:, 1] - YC, np.abs(P[:, 0])); return P[:, 2] - np.interp(a, np.radians([-90, -45, -20, -4, 8, 20, 38, 58, 90]), [1.628, 1.634, 1.690, 1.742, 1.728, 1.722, 1.768, 1.786, 1.789])
ear = (np.abs(X[:, 0]) > .0795) & (Z < 1.745); near_hair = (hairline(X) > -.03) & (SEG["head"] > .9) & ~ear
piece("hair", "hair", allv(BT, near_hair), lambda P, i: .0035 + .004 * sm(hairline(P), 0, .05), 0, 420, [hairline], lambda P, t: (even(P, t), t))

# 3) 점을 줄인다 — 모양이 덜 바뀌는 모서리부터 접는다(가장자리는 무겁게)
def thin(P, T, n):
    P = P.copy(); m = len(P); T = [list(map(int, t)) for t in T]; live = [True] * len(T); at = [set() for _ in range(m)]; Q = np.zeros((m, 4, 4)); dead = np.zeros(m, bool); ver = np.zeros(m, int); arr = np.array(T)
    for k, t in enumerate(T):
        for a in t: at[a].add(k)
        c = np.cross(P[t[1]] - P[t[0]], P[t[2]] - P[t[0]]); l = np.linalg.norm(c)
        if l > 1e-14: c = c / l; q = np.append(c, -c @ P[t[0]]); q = np.outer(q, q) * l; [Q.__setitem__(a, Q[a] + q) for a in t]
    _, b = edges(arr); rim = set(b.ravel().tolist()); pair = {tuple(sorted(e)) for e in b.tolist()}
    for a, c in b:
        t = next(T[k] for k in at[a] if c in T[k]); fn = np.cross(P[t[1]] - P[t[0]], P[t[2]] - P[t[0]]); d = P[c] - P[a]; q = np.cross(d, fn); l = np.linalg.norm(q)
        if l > 1e-14: q = q / l; q = np.append(q, -q @ P[a]); q = np.outer(q, q) * (d @ d) * 60; Q[a] += q; Q[c] += q
    h = []
    def push(a, c):
        if (a in rim) != (c in rim): best = P[a] if a in rim else P[c]; o = [best]
        elif a in rim and c in rim and tuple(sorted((a, c))) not in pair: return
        else: o = [P[a], P[c], (P[a] + P[c]) / 2]
        q = Q[a] + Q[c]; cost = [np.append(x, 1) @ q @ np.append(x, 1) + 1e-7 * ((P[a] - P[c]) ** 2).sum() for x in o]; k = int(np.argmin(cost)); heapq.heappush(h, (cost[k], a, c, ver[a], ver[c], tuple(o[k])))
    for a, c in edges(arr)[0]: push(int(a), int(c))
    left = m
    while left > n and h:
        _, a, c, va, vc, x = heapq.heappop(h)
        if dead[a] or dead[c] or ver[a] != va or ver[c] != vc: continue
        x = np.array(x); na = {v for k in at[a] for v in T[k]}; nc = {v for k in at[c] for v in T[k]}; both = (na & nc) - {a, c}
        if len(both) > 2 or (len(both) > 1 and a in rim and c in rim): continue
        bad = False
        for w, o in ((a, c), (c, a)):
            for k in at[w]:
                t = T[k]
                if o in t: continue
                q0 = [P[v] for v in t]; q1 = [x if v == w else P[v] for v in t]; n0 = np.cross(q0[1] - q0[0], q0[2] - q0[0]); n1 = np.cross(q1[1] - q1[0], q1[2] - q1[0])
                if n0 @ n1 < .2 * np.linalg.norm(n0) * np.linalg.norm(n1): bad = True; break
            if bad: break
        if bad: continue
        P[a] = x; Q[a] += Q[c]; dead[c] = True; ver[a] += 1; left -= 1
        if c in rim: rim.add(a); pair |= {tuple(sorted((a, e if d == c else d))) for d, e in list(pair) if c in (d, e)}
        for k in list(at[c]):
            if a in T[k]:
                for v in T[k]: at[v].discard(k)
                live[k] = False
            else: T[k] = [a if v == c else v for v in T[k]]; at[a].add(k)
        at[c].clear()
        for v in {v for k in at[a] for v in T[k]} - {a}: ver[v] += 0; push(a, v) if a < v else push(v, a)
    t = np.array([T[k] for k in range(len(T)) if live[k]]); ids, t = pack(t); return P[ids], t


# 4) 점마다 — 어느 관절을 얼마나 따라가나 · 가려진 정도 · 가장자리까지
def follow(name, P, Nn):
    g = pull(P, Nn if name == "shirt" else None); part = np.zeros(len(P), int); w = np.zeros(len(P))
    if name == "shirt": w = sm(P[:, 2], .88, 1.24)
    if name == "hair" or name.startswith("eye"): return np.full(len(P), PART["head"]), np.ones(len(P))
    if name == "head": h = sm(P[:, 2], 1.49, 1.585); return np.full(len(P), PART["head"]), h
    if name in ("shirt",) or name.startswith("arm"):
        for s in "LR":
            x = P[:, 0] * (1 if s == "R" else -1); a = g(arms[s]); f = g(SEG["fore" + s]); a = np.where(P[:, 2] < WAIST + .03, 0, a) if name == "shirt" else a
            if name == "shirt": f = f * 0; u = sm(P[:, 2], 1.34, 1.43); a = a * u + sm(a, .35, .65) * (1 - u)                                 # 겨드랑이 아래에서는 몸통이거나 소매거나 — 사이가 없어야 팔을 들 때 천이 찢어지지 않는다
            else: f = np.where(x > .1, sm(-P[:, 2], -1.245, -1.14), 0)                                                                                # 팔꿈치 아래는 높이로 — 손가락까지 한 덩이로
            m = (a > .015) & (x > 0); part[m] = PART["arm" + s]; w[m] = np.clip(a[m], 0, 1); m = (f > .015) & (x > 0); part[m] = PART["fore" + s]; w[m] = np.clip(f[m], 0, 1)
        return part, w
    for s in "LR":
        x = P[:, 0] * (1 if s == "R" else -1); l = g(legs[s]); k = sm(-P[:, 2], -.60, -.46) if name != "shorts" else np.zeros(len(P)); f = sm(-P[:, 2], -.115, -.055)
        if name == "shorts": l = np.maximum(l, sm(-P[:, 2], -.93, -.80) * sm(x, -.004, .03))
        if name.startswith("boot"): f = np.maximum(f, sm(np.abs(P[:, 1] + .02), .03, .07))
        m = (x > 0) if name == "shorts" else (x > 0); part[m] = PART["thigh" + s]; w[m] = np.clip(l[m], 0, 1); m2 = m & (k > .01); part[m2] = PART["shin" + s]; w[m2] = k[m2]; m3 = m2 & (f > .01); part[m3] = PART["foot" + s]; w[m3] = f[m3]
    return part, w
def rays(P, Nn, A, B, C, n=40):
    """바깥 반구로 쏜 빛이 얼마나 막히나."""
    k = np.arange(n) + .5; ph = np.arccos(1 - 2 * k / n); th = np.pi * (1 + 5 ** .5) * k; D = np.stack([np.cos(th) * np.sin(ph), np.sin(th) * np.sin(ph), np.cos(ph)], 1).astype(np.float32); e1, e2 = B - A, C - A; o = np.zeros(len(P)); tot_ = np.zeros(len(P))
    for d in D:
        c = Nn @ d; on = c > .05; h_ = np.cross(d, e2); a = (e1 * h_).sum(1); a = np.where(np.abs(a) < 1e-12, 1e-12, a); idx = np.where(on)[0]
        for j in np.array_split(idx, max(1, len(idx) // 400)):
            s_ = P[j][:, None] - A[None]; u = (s_ * h_[None]).sum(2) / a; q = np.cross(s_, e1[None]); v = (q @ d) / a; t = (q * e2[None]).sum(2) / a; hit = ((u >= 0) & (v >= 0) & (u + v <= 1) & (t > .004) & (t < .35)).any(1); o[j] += c[j] * ~hit
        tot_[on] += c[on]
    return o / np.maximum(tot_, 1e-6)
def props():
    """손에 드는 것 — 부심의 깃발, 주심의 카드. 든 사람에게만 보인다."""
    x, y = JX["wristR"][0], JX["wristR"][1] + .012; o = []
    def quad(a, b, c, d, n, ink): o.append((np.array([a, b, c, d], float), np.tile(np.array(n, float), (4, 1)), ink))
    for k in range(4): a, b = k * np.pi / 2, (k + 1) * np.pi / 2; r_ = .006; quad((x + r_ * np.cos(a), y + r_ * np.sin(a), .88), (x + r_ * np.cos(b), y + r_ * np.sin(b), .88), (x + r_ * np.cos(b), y + r_ * np.sin(b), .37), (x + r_ * np.cos(a), y + r_ * np.sin(a), .37), (np.cos(a + .8), np.sin(a + .8), 0), "flag")
    for k in range(4): a, b = k / 4, (k + 1) / 4; f = lambda u: x + .02 * np.sin(u * 5); quad((f(a), y + .006 + .36 * a, .66), (f(b), y + .006 + .36 * b, .66), (f(b), y + .006 + .36 * b, .37), (f(a), y + .006 + .36 * a, .37), (1, -.1 * np.cos(a * 5), 0), "flag")
    quad((x - .035, y + .012, .835), (x + .035, y + .012, .835), (x + .035, y + .012, .735), (x - .035, y + .012, .735), (0, 1, 0), "card")
    return o
def bake(scale, skip=()):
    vs, ts, base = [], [], 0
    for q, n_, ink in props(): vs.append(dict(P=q, N=n_, part=np.full(4, PART["foreR"]), ink=np.full(4, INK[ink]), w=np.ones(4), edge=np.array([0, 1, 1, 0]) if ink == "card" else np.ones(4))); ts.append(np.array([(0, 1, 2), (0, 2, 3)]) + base); base += 4
    for name, ink, P, t, n in out:
        if name.startswith(tuple(skip)) and skip: continue
        hi = normals(P, t); q, f = (P, t) if n * scale >= len(P) else thin(P, t, max(14, int(n * scale))); d, i = cKDTree(P).query(q, k=3); w = 1 / (d + 1e-4); nn = (hi[i] * w[..., None]).sum(1); nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9); own = normals(q, f); flip = (nn * own).sum(1) < 0; nn[flip] = own[flip]; part, wt = follow(name, q, nn)
        _, b = edges(f); edge = np.ones(len(q)); rim = np.unique(b); 
        if len(rim): edge = np.clip(cKDTree(P[np.unique(edges(t)[1])]).query(q)[0] / .06, 0, 1)
        vs.append(dict(P=q, N=nn, part=part, ink=np.full(len(q), ink), w=wt, edge=edge)); ts.append(f + base); base += len(q); print(f"  {name:7s} {len(P)}→{len(q)}")
    v = {k: np.concatenate([x[k] for x in vs]) for k in vs[0]}; t = np.concatenate(ts); return v, t
near_v, near_t = bake(1.0); far_v, far_t = bake(.27); cast_v, cast_t = bake(.055, ("eye", "knee"))                                 # 그림자용 — 윤곽만. 조명마다 한 번씩 네 번 그려서 여기가 가장 비싸다
FT = far_t[far_v["ink"][far_t[:, 0]] < INK["flag"]]; A, B, C = (far_v["P"][FT[:, k]].astype(np.float32) for k in range(3))                                  # 가림은 몸만 센다
for v in (near_v, far_v): v["ao"] = np.clip(rays((v["P"] + v["N"] * .004).astype(np.float32), v["N"].astype(np.float32), A, B, C), 0, 1)
cast_v["ao"] = np.ones(len(cast_v["P"]))
for v in (near_v, far_v): v["ao"][v["ink"] >= INK["flag"]] = 1
ey = near_v["P"][near_v["ink"] == INK["eye"]]; ey = ey[ey[:, 0] > 0]; print("눈", ey.mean(0).round(4), "앞", ey[:, 1].max().round(4), "YC", round(YC, 4), "목", round(NY, 4))
print("가까이", len(near_v["P"]), "점", len(near_t), "면 · 멀리", len(far_v["P"]), "점", len(far_t), "면 · 그림자", len(cast_v["P"]), "점", len(cast_t), "면")
np.savez(os.path.join(CACHE, "parts.npz"), **{f"{n}_P": near_v["P"][np.unique(near_t[(near_v["ink"][near_t[:, 0]] == INK[n]) & True])] for n in ()}, NP=near_v["P"], NT=near_t, NI=near_v["ink"], NN=near_v["N"], NA=near_v["ao"], NW=near_v["w"], NQ=near_v["part"], FP=far_v["P"], FT=far_t, FI=far_v["ink"], FN=far_v["N"], FA=far_v["ao"])

# 5) 묶는다 — 점 하나 16바이트: 자리 int16×3(0.1mm) · 가장자리 u8 · 부위 u8 / 법선 i8×3 · 가림 u8 / 색 번호 u8 · 따라가는 정도 u8 · 빈칸 2
def blob(v):
    n = len(v["P"]); o = np.zeros(n, dtype=[("p", "<i2", 3), ("edge", "u1"), ("part", "u1"), ("n", "i1", 3), ("ao", "u1"), ("ink", "u1"), ("w", "u1"), ("_", "u1", 2)])
    o["p"] = np.round(v["P"] * 10000); o["edge"] = np.round(v["edge"] * 255); o["part"] = v["part"]; o["n"] = np.round(v["N"] * 127); o["ao"] = np.round(v["ao"] * 255); o["ink"] = v["ink"]; o["w"] = np.round(v["w"] * 255); return o.tobytes()
os.makedirs(os.path.dirname(OUT), exist_ok=True); lod = ((near_v, near_t), (far_v, far_t), (cast_v, cast_t)); b = np.array([0x59444F42] + [n for v, t in lod for n in (len(v["P"]), t.size)], "<u4").tobytes() + b"".join(blob(v) for v, _ in lod) + b"".join(t.astype("<u2").tobytes() for _, t in lod)
open(OUT, "wb").write(b); print(os.path.normpath(OUT), len(b) // 1024, "KB")
