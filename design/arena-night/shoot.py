"""stadium.html 을 찍어 두 장(상·하위 바이트) PNG 로 저장 — shoot.py <포트> <이름> <쿼리>"""
import sys,time,base64
from selenium import webdriver
o=webdriver.ChromeOptions(); [o.add_argument(x) for x in ("--headless=new","--use-angle=d3d11","--enable-gpu","--ignore-gpu-blocklist","--force-color-profile=srgb","--window-size=800,600")]; o.set_capability('goog:loggingPrefs',{'browser':'ALL'})
d=webdriver.Chrome(options=o); d.set_script_timeout(100); t=time.time(); d.get(f"http://127.0.0.1:{sys.argv[1]}/stadium.html?{sys.argv[3]}")
while time.time()-t<100:
    time.sleep(.4)
    if d.execute_script("return window.done||0"): break
print(d.execute_script("return [window.gpu,window.people,window.nk,window.nl,window.at].join(' | ')"),f"{time.time()-t:.1f}s")
for l in d.get_log("browser")[:6]: print(l["message"][:700])
if d.execute_script("return window.done||0"):
    for b,n in ((1,"hi"),(0,"lo")): open(f"out_{sys.argv[2]}_{n}.png","wb").write(base64.b64decode(d.execute_script("return grab(arguments[0])",b)))
d.quit()
