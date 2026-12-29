"""ARENA 카드 프레임을 굽는다 — 높낮이(높이맵)를 만들고 스튜디오 조명을 반사시켜 금속·에나멜을 계산한다. 사용: python metal.py <출력 폴더> [이름…]"""
import sys, zlib, struct, json, numpy as np
from scipy.ndimage import gaussian_filter as gf, zoom
W, H = 1200, 1704; U = 100 / W; rs = np.random.RandomState(7); F = np.float32
yy, xx = np.mgrid[0:H, 0:W].astype(F); X, Y = xx * U, yy * U          # 카드 폭 = 100
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
mix = lambda a, b, t: a + (b - a) * t
def poly(P):
    P = np.array(P, F); d = np.full((H, W), 1e9, F); s = np.ones((H, W), F); n = len(P)
    for i in range(n):
        a, b = P[i], P[i - 1]; e, wx, wy = b - a, X - a[0], Y - a[1]; t = np.clip((wx * e[0] + wy * e[1]) / (e @ e), 0, 1); d = np.minimum(d, (wx - e[0] * t) ** 2 + (wy - e[1] * t) ** 2)
        c1, c2, c3 = Y >= a[1], Y < b[1], e[0] * wy > e[1] * wx; s = np.where((c1 & c2 & c3) | (~c1 & ~c2 & ~c3), -s, s)
    return s * np.sqrt(d)
def box(x0, y0, x1, y1, r=0):
    qx, qy = np.abs(X - (x0 + x1) / 2) - (x1 - x0) / 2 + r, np.abs(Y - (y0 + y1) / 2) - (y1 - y0) / 2 + r; return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r
circ = lambda x, y, r: np.hypot(X - x, Y - y) - r
smin = lambda a, b, k: (lambda h: np.minimum(a, b) - h * h * k / 4)(np.maximum(k - np.abs(a - b), 0) / k)
def star(cx, cy, r, inner=.45, n=5, rot=-np.pi / 2): return poly([(cx + (r if i % 2 == 0 else r * inner) * np.cos(rot + i * np.pi / n), cy + (r if i % 2 == 0 else r * inner) * np.sin(rot + i * np.pi / n)) for i in range(2 * n)])
def noise(sx, sy, seed=0): return gf(np.random.RandomState(seed).randn(H, W).astype(F), (sy, sx)) * np.sqrt(4 * np.pi * max(sx, .3) * max(sy, .3))
def low(n, seed):                                                     # 부드러운 큰 무늬
    g = np.random.RandomState(seed).randn(int(n * 1.42) + 3, n + 3).astype(F); return zoom(g, (H / (g.shape[0] - 2), W / (g.shape[1] - 2)), order=3)[:H, :W]
def lines(f, w):                                                      # f 의 정수마다 폭 w(카드 단위) 선
    gy, gx = np.gradient(f); g = np.hypot(gx, gy) / U + 1e-6; return 1 - sm(w * .5, w * .5 + U * 1.6, np.abs(f - np.round(f)) / g)
def guilloche(cx, cy, step, amp, n, tw=0.0, w=.13):                   # 지폐 문양 — 서로 반대로 물결치는 두 겹
    r, t = np.hypot(X - cx, Y - cy), np.arctan2(Y - cy, X - cx); a = amp * np.minimum(r / 10, 1); return np.maximum(lines((r + a * np.sin(n * t + tw * r)) / step, w), lines((r - a * np.sin(n * t + tw * r)) / step, w))
def env(rx, up, L):                                                   # 스튜디오 — 위는 밝고, 지평선은 어둡고, 조명 상자 셋
    sb = lambda cx, cy, w, h, s=.1: sm(w + s, w - s * .3, np.abs(rx - cx)) * sm(h + s, h - s * .3, np.abs(up - cy))
    e = mix(.12, .5, sm(-.3, 1, up)) * (1 - .72 * np.exp(-((up + .02) / .09) ** 2)); s = L["shift"]
    e = e + 2.7 * sb(-.42 + s, .5, .3, .2, .16) + 1.9 * sb(.6 + s, .15, .05, .9, .07) + .85 * sb(.05 + s, -.62, .5, .14, .16) + .55 * sb(-.86 + s, -.1, .05, .7, .08); return e
METAL = dict(bronze=(.86, .38, .16), silver=(.84, .89, .97), blue=(.07, .27, .98), gold=(1.0, .56, .115), pale=(1.0, .80, .44), black=(.004, .004, .005), obsid=(.003, .0035, .006), steel=(.16, .24, .46), gun=(.20, .21, .25), crim=(.80, .010, .035), porc=(.78, .75, .68))
def shade(h, alb, enamel, L, rough=.0, seed=1, brush=(90, .42)):
    """h 높이(카드 단위) · alb 색 · enamel 1 이면 유약(색은 어둡고 반사만) · L 조명"""
    gy, gx = np.gradient(h / U); st = noise(*brush, seed) * rough; gy = gy + st; vx, vy = (X - 50) / 150, (Y - 71) / 150
    inv = 1 / np.sqrt(gx * gx + gy * gy + 1); nx, ny, nz = -gx * inv, -gy * inv, inv; vn = 1 / np.sqrt(vx * vx + vy * vy + 1); wx, wy, wz = -vx * vn, -vy * vn, vn
    k = 2 * (nx * wx + ny * wy + nz * wz); rx, ry, rz = k * nx - wx, k * ny - wy, k * nz - wz; e = env(rx, -ry, L)[..., None]
    fres = (.05 + .95 * (1 - np.clip(nz, 0, 1)) ** 3)[..., None]; ao = np.clip(1 - .9 * np.maximum(gf(h, 9) - h, 0) / .55, .25, 1)[..., None]
    tint = np.ones(3, F)
    if L["kind"] == "phenom":
        p = .9 * rx + .8 * -ry + X / 85 + Y / 120; tint = .50 + 1.05 * (.5 + .5 * np.cos(2 * np.pi * (p[..., None] + np.array([.0, .36, .68], F)))); alb = np.where(enamel[..., None] > .5, alb, mix(alb, np.array([.95, .93, 1], F), .36)); tint = np.where(enamel[..., None] > .5, .5 * tint + .2, tint)
    if L["kind"] == "hot": f = sm(20, 135, Y)[..., None]; tint = mix(np.array([1, .92, .84], F), np.array([1.9, .62, .16], F), f); e = e + f * .28
    if L["kind"] == "sealed": tint = np.array([.62, .8, 1.25], F)
    dk = 1.6 - .6 * np.clip(e / 1.1, 0, 1); m = np.clip(alb, 1e-4, 1) ** dk * (e * 1.28) * tint; g = alb + (np.maximum(fres - .03, 0) * e) * mix(np.ones(3, F), tint, .7) * .8; return np.where(enamel[..., None] > .5, g, m) * ao
def tone(c): c = np.maximum(c, 0); c = c * (1 + c / 6) / (1 + c); return np.clip(c, 0, 1) ** (1 / 2.2)
def png(path, rgb, a, grain=.012):
    rgb = np.clip(rgb + rs.randn(H, W, 1).astype(F) * grain, 0, 1); im = np.dstack([rgb, np.clip(a, 0, 1)]); im[..., :3] *= im[..., 3:]; im = im.reshape(H // 2, 2, W // 2, 2, 4).mean((1, 3)); al = im[..., 3:]; im[..., :3] = np.where(al > 0, im[..., :3] / np.maximum(al, 1e-4), 0)
    b = (im * 255 + .5).astype(np.uint8); h, w = b.shape[:2]; raw = np.hstack([np.zeros((h, 1), np.uint8), b.reshape(h, -1)]).tobytes(); ck = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d)); open(path, "wb").write(b"\x89PNG\r\n\x1a\n" + ck(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)) + ck(b"IDAT", zlib.compress(raw, 4)) + ck(b"IEND", b""))
bev = lambda t, a, b, h, e=.55: h * np.minimum(sm(a, a + e, t), 1 - sm(b - e, b, t))                         # t 가 a~b 인 띠를 e 폭 경사로 세운다
edge = lambda d: 1 - sm(-U, U, d)                                                                           # 거리 → 매끈한 채움
def mark(cx, cy, s):                                                  # 'S.' 심볼 — 두 원호와 점
    r, w = .30 * s, .15 * s; a = np.abs(np.hypot(X - cx, (Y - (cy - r * .98)) * 1.0) - r) - w; b = np.abs(np.hypot(X - cx, Y - (cy + r * .98)) - r) - w
    top = np.maximum(a, -np.maximum(-(X - cx) + w * .2, -(Y - (cy - r * .75)) )); bot = np.maximum(b, -np.maximum((X - cx) + w * .2, (Y - (cy + r * .75)))); return np.minimum(np.minimum(top, bot), circ(cx + .74 * s, cy + r * 1.75, .17 * s))
crown = lambda: poly([(35, 19.5), (31.5, 5.5), (41, 9.8), (50, .9), (59, 9.8), (68.5, 5.5), (65, 19.5)])
SHAPE = {
 "squad": lambda: poly([(1.5, 1.5), (83, 1.5), (98.5, 15), (98.5, 140.5), (17, 140.5), (1.5, 127)]),
 "regular": lambda: poly([(5, 1.5), (83, 1.5), (98.5, 15), (98.5, 137), (95, 140.5), (17, 140.5), (1.5, 127), (1.5, 5)]),
 "star": lambda: poly([(7, 1.5), (80, 1.5), (98.5, 17), (98.5, 50), (95.2, 55), (95.2, 82), (98.5, 87), (98.5, 134), (92, 140.5), (20, 140.5), (1.5, 125), (1.5, 92), (4.8, 87), (4.8, 60), (1.5, 55), (1.5, 7)]),
 "elite": lambda: np.minimum(poly([(12, 2.5), (88, 2.5), (97.5, 12), (97.5, 130), (88, 139.5), (12, 139.5), (2.5, 130), (2.5, 12)]), np.minimum(np.minimum(poly([(34, 2.5), (37, .8), (63, .8), (66, 2.5), (66, 5), (34, 5)]), poly([(34, 139.5), (37, 141.2), (63, 141.2), (66, 139.5), (66, 137), (34, 137)])), np.minimum(poly([(2.5, 58), (.8, 61), (.8, 81), (2.5, 84), (5, 84), (5, 58)]), poly([(97.5, 58), (99.2, 61), (99.2, 81), (97.5, 84), (95, 84), (95, 58)])))),
 "world": lambda: poly([(10, 5), (34, 5), (39, .8), (61, .8), (66, 5), (90, 5), (90, 9), (94.5, 9), (94.5, 13.5), (98.7, 13.5), (98.7, 129.5), (94.8, 129.5), (94.8, 133.6), (90.6, 133.6), (90.6, 137.8), (62, 137.8), (59, 141.2), (41, 141.2), (38, 137.8), (9.4, 137.8), (9.4, 133.6), (5.2, 133.6), (5.2, 129.5), (1.3, 129.5), (1.3, 13.5), (5.5, 13.5), (5.5, 9), (10, 9)]),
 "historic": lambda: smin(np.maximum(box(1.5, 8, 98.5, 140.5), -np.minimum(np.minimum(circ(1.5, 8, 9), circ(98.5, 8, 9)), np.minimum(circ(1.5, 140.5, 9), circ(98.5, 140.5, 9)))), circ(50, 25.5, 24.8), 5),
 "form": lambda: poly([(1.5, 12), (12, 1.5), (66, 1.5), (71, 6), (90, 6), (98.5, 14.5), (98.5, 88), (95, 93), (95, 118), (98.5, 123), (98.5, 130), (88, 140.5), (31, 140.5), (28, 138.7), (11, 138.7), (1.5, 129.5), (1.5, 54), (5, 49), (5, 24), (1.5, 19)]),
 "month": lambda: np.minimum(np.where(Y < 60, box(1.5, 7, 98.5, 220, 29), np.maximum(box(1.5, -60, 98.5, 140.5, 0), (np.abs(X - 50) + (Y - 140.5) - 41.5) * .7071)), crown())}
FW = dict(squad=3.1, regular=3.9, star=4.0, elite=5.4, world=6.4, historic=5.6, form=5.2, month=6.6); MET = dict(squad="bronze", regular="silver", star="blue", elite="gold", world="gold", historic="gold", form="gun", month="gold")
PLATE = {"squad": lambda: poly([(0, 111.5), (100, 108.5), (100, 122.5), (0, 125.5)]), "regular": lambda: poly([(0, 110.5), (100, 108.6), (100, 122.8), (0, 124.7)]), "star": lambda: poly([(8, 117), (14, 109), (92, 109), (96, 117), (90, 125), (12, 125)]), "elite": lambda: poly([(9, 109), (91, 109), (94, 112), (94, 122), (91, 125), (9, 125), (6, 122), (6, 112)]), "world": lambda: poly([(10, 104.5), (90, 104.5), (90, 107.3), (93, 107.3), (93, 117.2), (90, 117.2), (90, 120), (10, 120), (10, 117.2), (7, 117.2), (7, 107.3), (10, 107.3)]), "historic": lambda: np.maximum(box(6, 107, 94, 123), -np.minimum(np.minimum(circ(6, 107, 3.4), circ(94, 107, 3.4)), np.minimum(circ(6, 123, 3.4), circ(94, 123, 3.4)))),
 "form": lambda: poly([(3, 112.5), (8, 108.5), (99, 106.5), (97, 120.5), (92, 124.5), (1, 126.5)]), "month": lambda: box(5.5, 107, 94.5, 123, 3.2)}
MINI = False; GOLDPLATE = False; SEED = 4
def plate(tier):
    global Y
    if not MINI: return PLATE[tier]()
    keep = Y; Y = (Y - 126.5) / 1.42 + (112.25 if tier == "world" else 117); d = PLATE[tier]() ; Y = keep; return d
def build(tier):
    """(프레임 높이·색·유약·알파), (바탕 높이·색·유약·알파)"""
    d = SHAPE[tier](); t = -d * (1 if not MINI else .72); fw = FW[tier]; col = lambda k: np.array(METAL[k], F); m = col(MET[tier]); alb = np.broadcast_to(m, (H, W, 3)).copy(); en = np.zeros((H, W), F); on = lambda mask, c, e=0: (alb.__setitem__(slice(None), mix(alb, col(c), mask[..., None])), en.__setitem__(slice(None), np.where(mask > .5, e, en)))
    if tier == "squad": h = bev(t, 0, fw, .8, .9)
    elif tier == "regular": h = bev(t, 0, 1.7, .9, .5) + bev(t, 2.5, fw, .8, .45)
    elif tier == "star": h = bev(t, 0, 2.9, 1.1, .95) + bev(t, 3.1, fw, .9, .3); on(edge(3.0 - t) * edge(t - fw), "silver"); on(np.maximum(edge(.55 - t) * edge(t - 1.0), 0) * .0, "silver")
    elif tier == "elite":
        h = bev(t, 0, 3.6, 1.5, 1.1) + bev(t, 4.0, fw, 1.0, .45); cor = np.minimum(np.minimum(np.hypot(X - 5, Y - 5), np.hypot(X - 95, Y - 5)), np.minimum(np.hypot(X - 5, Y - 137), np.hypot(X - 95, Y - 137))); h = h + .8 * sm(20.6, 20, cor) * bev(t, .7, 3.0, 1, .4); on(edge(3.6 - t) * edge(t - 4.0), "black", 1)
    elif tier == "world":
        h = bev(t, 0, 2.0, 1.5, .8) + bev(t, 5.0, fw, 1.2, .5); on(edge(2.0 - t) * edge(t - 5.0), "black", 1); ch = np.where((t > 2.4) & (t < 4.6), 1, 0); s = X + Y; bead = np.maximum(lines((X - Y) / 1.5, .34), lines((X + Y) / 1.5, .34)) * edge(2.5 - t) * edge(t - 4.5); on(bead, "gold"); h = h + bead * .35
    elif tier == "form":
        h = bev(t, 0, 1.9, 1.2, .7) + bev(t, 2.2, 3.5, .5, .35) + bev(t, 3.8, fw, 1.0, .5); on(edge(2.0 - t) * edge(t - 3.7), "crim")
    elif tier == "month":
        h = bev(t, 0, 1.8, 1.5, .75) + bev(t, 2.2, 3.0, .9, .3) + bev(t, 5.5, fw, 1.1, .45); on(edge(3.0 - t) * edge(t - 5.5), "porc", 1); on(edge(1.8 - t) * edge(t - 2.2), "black", 1); th = np.arctan2(Y - 71, (X - 50) * 1.42); bd = np.hypot((th / (2 * np.pi) * 96 - np.round(th / (2 * np.pi) * 96)) * 4.3, t - 4.25) - .62; g = edge(bd); on(g, "gold"); en[:] = np.where(g > .5, 0, en); h = h + .5 * sm(0, -.5, bd)
    else:
        h = bev(t, 0, 1.7, 1.5, .75) + bev(t, 4.5, fw, 1.1, .45); on(edge(1.7 - t) * edge(t - 4.5), "obsid", 1); th = np.arctan2(Y - 71, (X - 50) * 1.42); tick = lines(th / (2 * np.pi) * 180, .32) * edge(2.3 - t) * edge(t - 3.9); on(tick, "gold"); h = h + tick * .35
    a = edge(d) * edge(t - fw); p = plate(tier); ph = -p; pa = edge(p) * edge(d + .6)                                                    # 명판
    if tier in ("squad", "regular"): h = np.where(pa > .5, .7 + bev(ph, 0, 99, .55, .8), h)
    elif tier == "star": h = np.where(pa > .5, .8 + bev(ph, 0, 99, .9, .8) - .5 * sm(1.7, 2.1, ph), h); on(edge(p + 1.9), "steel", 0)
    elif tier == "elite": h = np.where(pa > .5, .9 + bev(ph, 0, 99, 1.1, .9) - .45 * bev(ph, 1.6, 2.2, 1, .2), h); sc = np.minimum(circ(9.6, 117, 1.25), circ(90.4, 117, 1.25)); h = np.where(sc < 0, h + .5 * sm(0, -.5, sc) - .7 * sm(.32, .2, np.abs(X - np.where(X < 50, 9.6, 90.4) + (Y - 117) * .6)), h)
    elif tier == "form": h = np.where(pa > .5, .9 + bev(ph, 0, 1.0, 1.1, .5) + .35 * sm(1.3, 1.9, ph), h); on(edge(p + 1.15), "crim")
    else: h = np.where(pa > .5, .9 + bev(ph, 0, 1.25, 1.2, .55), h); on(edge(p + 1.25), "black" if tier in ("world", "month") else "obsid", 1); hl = edge(p + 2.0) * edge(-p - 2.35); on(hl, "gold")
    if GOLDPLATE and tier == 'world': on(edge(p + 1.25), 'gold', 0); h = h - .25 * edge(p + 2.0) * edge(-p - 2.35)
    alb[:] = np.where((pa > .5)[..., None] & (ph < (1.0 if tier == "form" else 1.2))[..., None], m, alb); en[:] = np.where((pa > .5) & (ph < 1.2), 0, en); a = np.maximum(a, pa)
    if tier in ("world", "elite", "historic", "month"):                                                                                                 # 위쪽 명패에 심볼
        cy = dict(elite=6.2, world=7.2, historic=10.6, month=12)[tier]; k = dict(elite=5.2, world=6.4, historic=5.6, month=5)[tier]
        if tier != "elite": tb = poly([(38, 1.8), (62, 1.8), (66, 7), (60, 13.4), (40, 13.4), (34, 7)]) if tier == "world" else crown() if tier == "month" else box(37, 3.6, 63, 17.2, 6.4); ta = edge(tb); h = np.where(ta > .5, .9 + bev(-tb, 0, 1.0, 1.1, .5), h); on(edge(tb + 1.0), "black" if tier in ("world", "month") else "obsid", 1); alb[:] = np.where(((ta > .5) & (tb > -1.0))[..., None], m, alb); en[:] = np.where((ta > .5) & (tb > -1.0), 0, en); a = np.maximum(a, ta * edge(d))
        else: tb = poly([(38, 1.6), (62, 1.6), (59, 11), (41, 11)]); ta = edge(tb); h = np.where(ta > .5, 1.0 + bev(-tb, 0, 99, .9, .7), h); a = np.maximum(a, ta * edge(d)); en[:] = np.where(ta > .5, 0, en); alb[:] = np.where((ta > .5)[..., None], m, alb)
        if tier == "historic":
            st = np.minimum(np.minimum(star(43.2, 10.2, 2.7), star(50, 9.0, 3.3)), star(56.8, 10.2, 2.7)); g = edge(st); on(g, "pale"); en[:] = np.where(g > .5, 0, en); h = h + g * 1.0 * sm(0, -1.2, st)
        elif tier == "month":
            jw = np.minimum(np.minimum(circ(31.5, 5.2, 1.5), circ(68.5, 5.2, 1.5)), circ(50, 1.9, 1.7)); g = edge(jw); on(g, "pale"); en[:] = np.where(g > .5, 0, en); h = h + g * 1.2 * sm(0, -1.4, jw); a = np.maximum(a, g)
        else:
            s_ = mark(50 - k * .2, cy, k); g = edge(s_); (on(g, "gold"), en.__setitem__(slice(None), np.where(g > .5, 0, en))) if tier == "world" else None; h = h + (g * .8 * sm(0, -.5, s_) if tier == "world" else -.7 * g)
    if tier in ("squad", "regular", "star", "historic", "form") and not MINI:                                                                                       # 오른쪽 아래 작은 각인
        cx, cy = (50, 132.2) if tier == "historic" else (88, 131.2) if tier == "form" else (91.5, 131.8); stud = circ(cx, cy, 4.0); g0 = edge(stud); s_ = mark(cx - .8, cy, 3.6); h = np.where(g0 > .5, .3 + bev(-stud, 0, 99, .7, .7) - .5 * edge(s_), h); a = np.maximum(a, g0); alb[:] = np.where((g0 > .5)[..., None], m * mix(1, .3, edge(s_))[..., None], alb); en[:] = np.where(g0 > .5, 0, en)
    # 바탕
    b = np.zeros((H, W), F); be = np.ones((H, W), F); ba = np.broadcast_to(col("black"), (H, W, 3)).copy(); cx, cy = (50, 60.5) if tier == "historic" else (50, 62) if tier == "month" else (58, 58); r, th = np.hypot(X - cx, Y - cy), np.arctan2(Y - cy, X - cx) + (np.pi / 2 if tier == "historic" else 0); bo = lambda k, c: ba.__setitem__(slice(None), mix(ba, col(c), np.clip(k, 0, 1)[..., None])); inlay = np.zeros((H, W), F)
    if tier == "squad": ba[:] = col("bronze") * .17; be[:] = 0; b = .09 * lines((X * 1.2 - Y) / 9, .5)
    elif tier == "regular": ba[:] = col("silver") * .13; be[:] = 0; b = .10 * lines((X - Y) / 7, .22) + .10 * lines((X + Y) / 7, .22)
    elif tier == "star":
        ba[:] = col("blue") * .20; be[:] = 0; q = np.stack([np.round((X * np.cos(k) + Y * np.sin(k)) / 13 + .5 * i) for i, k in enumerate((0.0, 2.0944, 4.1888))]); hs = np.sin(q[0] * 12.9898 + q[1] * 78.233 + q[2] * 37.7) * 43758.5453; hs = hs - np.floor(hs); b = .16 * (np.cos(hs * 6.28) * X + np.sin(hs * 6.28) * Y) * .22; inlay = .5 * np.maximum(np.maximum(lines(X / 13 + .5, .14), lines((X * np.cos(2.0944) + Y * np.sin(2.0944)) / 13 + 1.0, .14)), lines((X * np.cos(4.1888) + Y * np.sin(4.1888)) / 13 + 1.5, .14)); ba[:] = mix(ba, col("silver") * .55, inlay[..., None])
    elif tier == "elite":
        ba[:] = col("gold") * .085; be[:] = 0; ray = lines(th / (2 * np.pi) * 144, .16) * sm(17, 30, r); ring = guilloche(cx, cy, 2.1, 1.5, 24, 0, .15) * sm(35, 33, r) * sm(12, 16, r); inlay = np.maximum(ray * .7, ring); b = -.22 * inlay; ba[:] = mix(ba, col("gold") * .8, inlay[..., None])
    elif tier == "world":
        g1 = guilloche(cx, cy, 2.4, 2.1, 18, .0, .14) * sm(47, 45, r) * mix(.25, .85, sm(8, 40, r)); g2 = guilloche(cx, cy, 1.7, .9, 48, .0, .11) * sm(60, 64, r); g3 = lines(r / 47, .5) * edge(np.abs(r - 47) - 1); g4 = np.maximum(lines((r - 50) / 9, .3), 0) * edge(np.abs(r - 53) - 5); fl = lines(th / (2 * np.pi) * 90, .35) * edge(np.abs(r - 53) - 2.6); inlay = np.maximum(np.maximum(g1, g2 * .75), np.maximum(np.maximum(g3, g4), fl)); b = .30 * inlay; ba[:] = mix(ba, col("gold"), inlay[..., None]); be = 1 - (inlay > .5)
    elif tier == "form":                                               # 탄소 섬유 + 한 점에서 터지는 붉은 파편
        ba[:] = col("gun") * .07; be[:] = 0; c1, c2 = np.floor((X + Y) / 1.3), np.floor((X - Y) / 1.3); wv = np.where((c1 + c2) % 2 == 0, np.sin((X + Y) / 1.3 * np.pi) ** 2, np.sin((X - Y) / 1.3 * np.pi) ** 2); b = .05 * wv
        a2 = np.arctan2(Y - 50, X - 62); R2 = np.hypot(X - 62, Y - 50); rn = np.random.RandomState(SEED); sh_ = np.zeros((H, W), F)
        for _ in range(46):
            q, wd, r0, r1, v = rn.uniform(-np.pi, np.pi), rn.uniform(.008, .05), rn.uniform(16, 36), rn.uniform(44, 100), rn.uniform(.25, 1); da = np.abs((a2 - q + np.pi) % (2 * np.pi) - np.pi); k_ = np.clip((R2 - r0) / (r1 - r0), 0, 1); sh_ = np.maximum(sh_, v * sm(U * 1.5, -U * 1.5, da * R2 - wd * R2 * .55 * np.maximum(np.sin(np.pi * k_), 0) ** .7) * (k_ > 0) * (k_ < 1))
        b = b + .5 * sh_; ba[:] = mix(ba, col("crim"), np.clip(sh_, 0, 1)[..., None]); inlay = sh_
    elif tier == "month":                                              # 흰 도자기에 금 상감 — 열두 달 문자판
        ba[:] = col("porc"); g1 = guilloche(cx, cy, 2.7, 2.3, 12, .0, .13) * sm(38, 37, r) * sm(6, 10, r); g3 = np.maximum(edge(np.abs(r - 39.5) - .32), edge(np.abs(r - 45.5) - .2)); th2 = th + np.pi / 2; bar = lines(th2 / (2 * np.pi) * 12 + .5, .5) * edge(np.abs(r - 42.5) - 2.8); dot = lines(th2 / (2 * np.pi) * 60, .22) * edge(np.abs(r - 44.4) - .8); ray = lines(th / (2 * np.pi) * 120, .13) * sm(47, 50, r)
        inlay = np.maximum(np.maximum(g1 * .75, g3), np.maximum(np.maximum(bar, dot), ray * .6)); b = .26 * inlay; ba[:] = mix(ba, col("gold") * .8, np.clip(inlay, 0, 1)[..., None]); be = 1 - (inlay > .5); pr = (X * .7 + Y * .5) / 30 + .55 * low(4, 71) + .16 * low(9, 72); ba[:] = ba * (1 + (be * (inlay < .3))[..., None] * .105 * np.cos(2 * np.pi * (pr[..., None] + np.array([0, .33, .62], F)))); b = b + .30 * low(5, 73) + .10 * low(12, 74)
    else:
        w1, w2 = low(5, 3) * 9, low(5, 4) * 9; v1 = np.abs(gf(low(4, 11), 3) + .35 * low(11, 12) + .12 * low(30, 13)); gy, gx = np.gradient(v1); vein = 1 - sm(.0, 1, v1 / (np.hypot(gy, gx) / U + .02) / (.42 + .8 * np.clip(low(8, 21), 0, 1.4))); flake = (noise(1.6, 1.6, 31) > 3.0) * sm(.9, .2, v1); con = low(6, 41) * .9 + low(14, 42) * .22; b = con * .8
        dial = np.maximum(lines(th / (2 * np.pi) * 90, .26) * edge(np.abs(r - 36.6) - 1.5), lines(th / (2 * np.pi) * 18, .6) * edge(np.abs(r - 35.8) - 2.4)); rim = np.maximum(np.maximum(edge(np.abs(r - 39.2) - .24), edge(np.abs(r - 32.6) - .12)), edge(np.abs(r - 40.3) - .09)); ros = guilloche(cx, cy, 1.9, 1.7, 30, 0, .11) * sm(32.0, 31.0, r) * mix(.12, .7, sm(8, 34, r))
        out = guilloche(cx, cy, 2.6, 1.2, 60, 0, .09) * sm(46, 47, r) * 0; vein = vein * sm(40.8, 41.4, r) * 1.0; inlay = np.maximum(np.maximum(vein, flake * sm(40.8, 41.4, r)), np.maximum(np.maximum(dial, rim), np.maximum(ros, out))); b = b * sm(41, 42, r) + .28 * inlay; ba[:] = mix(col("obsid"), col("gold"), inlay[..., None]); be = 1 - (inlay > .5)
    return (h, alb, en, a), (b, ba, be.astype(F), edge(d + fw * .6)), d
def shadow(d, fw, p): t = -d; return 1 - .78 * np.exp(-np.maximum(t - fw, 0) / 2.6) - .5 * np.exp(-np.maximum(p, 0) / 2.2) * (Y < 112)
def main(out, only):
    global MINI, GOLDPLATE
    GOLDPLATE = 'gold' in only; only = [x for x in only if x != 'gold']
    MINI = 'mini' in only; only = [x for x in only if x != 'mini']; sfx = '_m' if MINI else '_g' if GOLDPLATE else ''
    LS = dict(base=("base", 0), base2=("base", .5), hot=("hot", 0), phenom=("phenom", 0), phenom2=("phenom", .45), sealed=("sealed", 0))
    for tier in SHAPE:
        want = [k for k in LS if (tier not in ("historic", "form", "month") or k in ("base", "base2")) and (not only or f"{tier}_{k}" in only or tier in only)]
        if not want: continue
        (h, alb, en, a), (b, ba, be, bal), d = build(tier); p = plate(tier); sh = np.clip(shadow(d, FW[tier], p), .06, 1)[..., None]; sh = mix(sh, 1, .55) if tier == "month" else sh; big = ((np.hypot((X - 54) / 62, (Y - 55) / 74)) ** 2)[..., None]
        for k in want:
            kind, s = LS[k]; L = dict(kind=kind, shift=s); f = tone(shade(h, alb, en, L, rough=dict(squad=.030, regular=.026, star=.016, elite=.012, form=.014).get(tier, .006)) * dict(world=1.6, historic=1.6, month=1.6, form=1.7, elite=1.5, star=1.45).get(tier, 1.3)); png(f"{out}/{tier}_{k}{sfx}_f.png", f, a)
            if k.endswith("2"): continue
            B = shade(b, ba, be, L, rough=dict(squad=.045, regular=.04, star=.02, elite=.016).get(tier, .008), seed=5) * 1.15 * sh * (np.clip(1.1 - .16 * big, .8, 1.1) if tier == "month" else np.clip(1.25 - .75 * big, .22, 1.3)); B = B + (np.array([.34, .006, .016], F) * np.exp(-(np.hypot(X - 62, Y - 58) / 40) ** 2)[..., None] * .20 * sh if tier == "form" else 0)
            if kind == "hot": g = sm(30, 128, Y)[..., None] ** 2; em = ((noise(1.1, 1.1, 51) > 3.35) * sm(20, 120, Y))[..., None]; B = B * mix(1, .75, g) + g * np.array([.80, .105, .008], F) * np.clip(.75 + .22 * low(7, 52)[..., None], .4, 1.3) * sh + gf(em[..., 0].astype(F), 2.0)[..., None] * np.array([26, 9, 1.6], F)
            if kind == "phenom":
                q = (X * .8 + Y * .6) / 46 + .22 * low(4, 61); foil = .5 + .5 * np.cos(2 * np.pi * (q[..., None] + np.array([.62, .92, .22], F))); mic = .72 + .5 * lines((X * .5 - Y) / 1.5, .55)[..., None]; B = B * .5 + foil * np.array([.34, .12, .80], F) * mic * .30 * (.35 + 1.1 * sm(-.4, 1.2, low(5, 62)))[..., None] * sh + np.array([.030, .008, .085], F) * sh * np.clip(1.35 - .8 * big, .25, 1.3)
            if kind == "sealed": B = B * .5 + np.array([.006, .013, .040], F) * sh
            png(f"{out}/{tier}_{k}{sfx}_b.png", tone(B), bal, .016)
        print(tier, want, flush=True)
def seal(out):
    d = np.hypot(X - 50, Y - 71) - 44 - 1.6 * np.cos(np.arctan2(Y - 71, X - 50) * 24) * .8; t = -d; s_ = mark(46, 71, 34); g = edge(s_); th = np.arctan2(Y - 71, X - 50); r = np.hypot(X - 50, Y - 71); bead = edge((np.hypot((th / (2 * np.pi) * 60 - np.round(th / (2 * np.pi) * 60)) * 2 * np.pi * 34 / 60, r - 34)) - 1.15)
    h = bev(t, 0, 99, 3.2, 3.0) - 1.6 * sm(38.5, 37.5, r) + bead * 1.6 + 2.6 * g * sm(0, -2.2, s_); alb = np.broadcast_to(np.array((.30, .42, .80), F), (H, W, 3)); png(out + "/seal_f.png", tone(shade(h * .5, alb, np.zeros((H, W), F), dict(kind="base", shift=0), .02) * 1.35), edge(d))
if __name__ == "__main__" and sys.argv[2:] == ["seal"]: seal(sys.argv[1])
elif __name__ == "__main__": main(sys.argv[1], sys.argv[2:])
