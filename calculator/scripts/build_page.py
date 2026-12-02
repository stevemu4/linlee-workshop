"""把 data/data.json 和 src 下的 JS 模块注入 src/template.html，输出 dist/index.html（单文件，可直接打开或发布）。
用法: python3 scripts/build_page.py
"""
import os, shutil
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# 加载顺序有依赖：core → materials-core（纯计算）→ 日期控件 → 页面模块 → 启动
MODULES = ['core.js', 'materials-core.js', 'calendar.js', 'app.js', 'story.js', 'records.js', 'projects.js', 'materials-ui.js', 'report.js', 'company-ai.js', 'docagent.js', 'ocr.js', 'feishu-core.js', 'feishu.js', 'library.js', 'boot.js']
read = lambda *p: open(os.path.join(ROOT, *p), encoding='utf-8').read()
t = read('src', 'template.html')
for marker in ['/*DATA*/null', '/*MODULES*/']:
    assert t.count(marker) == 1, 'template 里的占位 %s 应恰好出现一次' % marker
js = '\n'.join('/* ---- %s ---- */\n%s' % (m, read('src', m)) for m in MODULES)
out = t.replace('/*DATA*/null', read('data', 'data.json').strip()).replace('/*MODULES*/', js)
os.makedirs(os.path.join(ROOT, 'dist'), exist_ok=True)
open(os.path.join(ROOT, 'dist', 'index.html'), 'w', encoding='utf-8').write(out)
# 演示版：打开就是魔兽抹茶验算（只给人看，不发布）
open(os.path.join(ROOT, 'dist', '演示-魔兽抹茶验算.html'), 'w', encoding='utf-8').write(out.replace('/* ---- core.js ---- */', "const DEMO='matcha';\n/* ---- core.js ---- */", 1))
# 发布目录：主页 + 旧草莓看板地址的跳转页
pub = os.path.join(ROOT, 'publish')
os.makedirs(os.path.join(pub, 'strawberry'), exist_ok=True)
shutil.copy(os.path.join(ROOT, 'dist', 'index.html'), os.path.join(pub, 'index.html'))
print('dist/index.html written (%d KB)' % (len(out.encode('utf-8')) // 1024))
