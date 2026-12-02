"""从 data/raw 生成 data/data.json（测算台的内置对标库）。

数据源
1. BI 新品日明细（主数据）：data/raw 里文件名形如「BI新品日明细_YYYY-MM-DD至YYYY-MM-DD.xlsx」的最新一份。
   三张表：表1-新品日明细（每个 SKU 每天一行，上新起 60 天）、表2-全国大盘日、表3-单品信息。
2. 历史单品日明细（可选）：「历史单品日明细_*.xlsx」，BI 单独导出的单品逐日表（工作表「3-逐日明细」）。
   上新早于主数据起点的（如 2024、2025 季春见柑）作为历史季加进对标库；主数据已经有的只做核对。
3. 产品营销数据（项目表）：「产品营销数据_YYYY-MM-DD.xlsx」的最新一份。只用来取项目名称、级别、7/30/60 日目标，
   以及 2025-09 之前、BI 明细没有覆盖的老项目。

用法: python3 scripts/build_data.py
"""
import datetime as dt, glob, json, os, re
import openpyxl

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'data', 'raw')
D = lambda s: datetime_date(s)


def datetime_date(x):
    if isinstance(x, dt.datetime): return x.date()
    if isinstance(x, dt.date): return x
    return dt.date.fromisoformat(str(x)[:10])


def latest(pattern, date_re):
    files = []
    for f in glob.glob(os.path.join(RAW, pattern)):
        m = re.findall(date_re, os.path.basename(f))
        if m: files.append((m[-1], f))
    if not files: raise SystemExit(f'data/raw 里找不到 {pattern}')
    return sorted(files)[-1][1]


# ---------------- 读 BI 新品日明细 ----------------
BI_FILE = latest('BI新品日明细_*.xlsx', r'20\d\d-\d\d-\d\d')
wb = openpyxl.load_workbook(BI_FILE, data_only=True, read_only=True)


def rows(sheet):
    it = wb[sheet].iter_rows(values_only=True)
    head = [str(h).strip() if h is not None else '' for h in next(it)]
    for r in it:
        if any(v is not None for v in r): yield dict(zip(head, r))


need = {'表1-新品日明细': ['上新日', 'SKU名称', '冷热', '日期', '第几天', '杯量', 'GMV', '当日动销门店数'],
        '表2-全国大盘日': ['日期', '全国杯量', '全国GMV', '全国营业门店数'],
        '表3-单品信息': ['SKU名称', '上新日', '冷热', '铺货范围']}
for sh, cols in need.items():
    if sh not in wb.sheetnames: raise SystemExit(f'BI 文件缺少工作表「{sh}」')
    head = [str(h).strip() for h in next(wb[sh].iter_rows(values_only=True)) if h is not None]
    miss = [c for c in cols if c not in head]
    if miss: raise SystemExit(f'「{sh}」缺少列：{"、".join(miss)}')

# 没有稳定的 SKU 编码，统一用 SKU 名称做主键（BI 表里名称不重复，下面会校验）。
INFO = {}
for r in rows('表3-单品信息'):
    name = str(r['SKU名称']).strip()
    if name in INFO: raise SystemExit(f'表3 里 SKU 名称重复：{name}')
    INFO[name] = {'name': name, 'launch': D(r['上新日']), 'temp': r['冷热'], 'scope': r['铺货范围'], 'cup': (r.get('杯型') or '常规'),
                  'scopeNote': r.get('铺货说明') or '', 'project': (r.get('所属项目') or '').strip() if isinstance(r.get('所属项目'), str) else '',
                  'level': r.get('项目等级') or '', 'partner': r.get('联名方') or ''}

NET = {}
for r in rows('表2-全国大盘日'):
    NET[D(r['日期'])] = {'cups': r['全国杯量'], 'gmv': r['全国GMV'], 'stores': r['全国营业门店数']}
BI_END = max(NET)

SKU = {n: {'cups': [], 'gmv': [], 'stores': [], 'negative': []} for n in INFO}
for r in rows('表1-新品日明细'):
    name = str(r['SKU名称']).strip()
    if name not in INFO: raise SystemExit(f'表1 的 {name} 不在表3 里')
    s = SKU[name]; day = int(r['第几天'])
    if D(r['日期']) != INFO[name]['launch'] + dt.timedelta(days=day - 1):
        raise SystemExit(f'{name} 第 {day} 天的日期和上新日对不上')
    if day != len(s['cups']) + 1: raise SystemExit(f'{name} 的天数不连续（第 {day} 天）')
    cups, gmv = r['杯量'] or 0, r['GMV'] or 0
    # 退款冲销会出现负数，按 0 计并记下来
    if cups < 0 or gmv < 0: s['negative'].append(day); cups, gmv = max(cups, 0), max(gmv, 0)
    s['cups'].append(cups); s['gmv'].append(gmv); s['stores'].append(r['当日动销门店数'] or 0)

for name, s in SKU.items():
    # 下架：末尾连续 ≥3 天销量为 0（之前有销量），记第一天为下架日。窗口还没走完的，以数据截止日为准。
    c = s['cups']; k = len(c)
    while k > 0 and c[k - 1] == 0: k -= 1
    s['delistDay'] = k + 1 if 0 < k <= len(c) - 3 and INFO[name]['scope'] != '试点' else None

# 星期系数：全国每天杯量 ÷ 前后 3 天的 7 日均值，按星期几取中位数（周一=0）。首发星期几的调整用它。
_days = sorted(NET)
_ratio = {k: [] for k in range(7)}
for i in range(3, len(_days) - 3):
    win = [NET[_days[j]]['cups'] for j in range(i - 3, i + 4)]
    if len(win) == 7 and all(win): _ratio[_days[i].weekday()].append(NET[_days[i]]['cups'] / (sum(win) / 7))
import statistics
WEEKDAY = [round(statistics.median(_ratio[k]), 4) for k in range(7)]

# 已确认的异常日（第几天按单品自己的上新日算）。stockout = 断货，clearance = 清货；测算「满可售」口径时会补平。
KNOWN_MARKS = {
    '泰橘龙井冰柠茶': [{'from': 14, 'to': 25, 'type': 'stockout', 'note': '断货，很多门店不再卖果味（运营确认）'},
                    {'from': 26, 'to': 28, 'type': 'clearance', 'note': '下架前清库存活动（运营确认）'},
                    {'from': 29, 'to': 29, 'type': 'stockout', 'note': '下架前最后一天，门店仍少'}],
}


def suspects(name, siblings=()):
    """疑似异常日：门店突然少了（疑似断货），或扣掉全国大盘后销量突然高（疑似活动/清货）。只做提示，确认后才用。"""
    s, out, i = SKU[name], [], INFO[name]
    if i['scope'] == '试点': return out
    end = (s['delistDay'] or len(s['cups']) + 1) - 1
    for d in range(5, end + 1):
        # 疑似断货：覆盖率（动销门店 ÷ 全国营业门店）比前一天、比上周同一天都少 20% 以上，至少少 100 家；
        # 同项目一半以上的其他单品当天没跟着掉（一起掉多半是客流原因，不是断货）
        cov = lambda n, j: SKU[n]['stores'][j - 1] / NET[INFO[n]['launch'] + dt.timedelta(days=j - 1)]['stores'] if 1 <= j <= len(SKU[n]['stores']) else None
        if d > 7 and cov(name, d) < 0.8 * cov(name, d - 1) and cov(name, d) < 0.8 * cov(name, d - 7) and s['stores'][d - 2] - s['stores'][d - 1] >= 100:
            sib = [n for n in siblings if n != name and cov(n, d) and cov(n, d - 1)]
            fell = [n for n in sib if cov(n, d) < 0.9 * cov(n, d - 1)]
            if len(fell) <= len(sib) / 2:
                out.append({'day': d, 'type': 'stockout', 'note': f'动销门店从 {s["stores"][d - 2]} 家掉到 {s["stores"][d - 1]} 家' + ('，同项目其他单品没跟着掉' if sib else '')})
        nb = [j for j in range(d - 3, d + 4) if j != d and 1 <= j <= end]
        norm = lambda j: s['cups'][j - 1] / NET[i['launch'] + dt.timedelta(days=j - 1)]['cups'] if (i['launch'] + dt.timedelta(days=j - 1)) in NET else None
        vals = [norm(j) for j in nb if norm(j) is not None]
        me = norm(d)
        if len(vals) >= 4 and me and s['cups'][d - 1] >= 800 and statistics.median(vals) > 0 and me / statistics.median(vals) >= 1.45:
            out.append({'day': d, 'type': 'spike', 'note': f'扣掉全国大盘后是前后几天的 {me / statistics.median(vals):.1f} 倍'})
    return out


# 名称像热饮、但标成冷饮的，需要确认（不改数据）
TEMP_CHECK = [n for n, i in INFO.items() if i['temp'] == '冷' and re.search(r'姜(?!黄)', n)]  # 姜黄是香料，不算


def net_avg(start, days, key='stores'):
    vals = [NET[start + dt.timedelta(days=i)][key] for i in range(days) if start + dt.timedelta(days=i) in NET]
    return sum(vals) / len(vals) if vals else None


# ---------------- 读项目表（目标、级别、2025-09 前的老项目） ----------------
PROJECT_FILE = latest('产品营销数据_*.xlsx', r'20\d\d-\d\d-\d\d')
EXPORT = dt.date.fromisoformat(re.findall(r'20\d\d-\d\d-\d\d', os.path.basename(PROJECT_FILE))[-1])
PROJECT_END = EXPORT - dt.timedelta(days=1)
pw = openpyxl.load_workbook(PROJECT_FILE, data_only=True).worksheets[0]
H = [c.value for c in pw[2]]
col = lambda name: H.index(name)
PT = {}
for r in pw.iter_rows(min_row=3, values_only=True):
    if r[0]: PT[r[0]] = r
CP = [(1, '饮品GMV'), (7, '累计7日饮品GMV'), (14, '累计14日饮品GMV'), (21, '累计21日饮品GMV'), (28, '累计28日饮品GMV'), (30, '累计30日饮品GMV'), (35, '累计35日饮品GMV')]

TAG = {'emo联名上新项目': 'IP联名', '不良人联名项目': 'IP联名', '乌龙系列x上海动物园联名': '跨界联名', '光遇联名上新项目': 'IP联名', '抹茶联名上线': 'IP联名',
       '招牌升级&代言人活动': '代言人', '热柠茶上新&半亩花田联名': '跨界联名', '草莓系列联名上新': 'IP联名', '酒酿系列新品+丝塔芙联名项目': '跨界联名',
       '阿芙&芭乐上新': '跨界联名', '魔兽联名上新项目': 'IP联名', '鹅鸭杀联名项目': 'IP联名'}

# 项目 → 单品。默认按「上新日相同的全国 + 区域单品」；下面是和项目表逐项核对后的例外（核对结果见 README）。
PROJECT_SKUS = {
    '酒酿系列新品+丝塔芙联名项目': ['凤梨桂花酒酿', '柠檬桂花酒酿', '热柠檬桂花酒酿'],
    '林里开学季': ['金芒百香冰柠茶', '白葡萄冰柠奶'],
    '乌龙系列x上海动物园联名': ['杏运佛手柑冰柠茶', '杏运黄皮冰柠茶', '黄皮青芒香柠水'],
    '鹅鸭杀联名项目': ['蜜桃芭乐冰柠茶', '黄桃凤梨冰柠茶'],
}
# 没有项目名的上新批次，按（上新日, 铺货范围）命名。沿用旧版名称和上新日，保持已保存项目里的对标选择不失效。
BATCH_NAME = {
    ('2025-09-12', '全国'): '黄皮黄桃冰柠茶', ('2025-10-30', '全国'): '橙C冰柠茶系列', ('2025-11-06', '区域'): '红山楂系列（区域）',
    ('2025-11-28', '全国'): '茉莉龙毫柠檬奶茶', ('2025-12-11', '全国'): '糯糯奶系列', ('2025-12-25', '区域'): '泰红奶系列（区域）',
    ('2025-12-31', '区域'): '冻梨·咸法酪抹茶系列（区域）', ('2026-01-19', '全国'): '清新柠檬水（无鸭鸭版）', ('2026-04-29', '区域'): '杨梅系列',
    ('2026-06-01', '全国'): '六一·蜜桃冰柠椰', ('2026-07-03', '全国'): '手打香柠水', ('2026-07-17', '全国'): '兰香椰青水',
    ('2026-07-23', '全国'): '苦瓜系列', ('2026-07-23', '区域'): '苦瓜轻蔬冰柠茶（区域）', ('2026-08-06', '全国'): '柠檬奶系列',
    ('2026-08-14', '全国'): '青柠薄荷气泡水', ('2026-08-22', '全国'): '薄荷系列', ('2026-08-22', '区域'): '康普茶系列（区域）',
    ('2026-08-28', '全国'): '柠香芒芒', ('2026-08-28', '区域'): '轻乳茶系列（区域）', ('2026-09-17', '全国'): '青芒杨桃系列',
    ('2026-10-23', '区域'): '红心苹果轻乳茶（区域）', ('2026-10-28', '区域'): '青苹果系列（区域）', ('2026-10-29', '全国'): '热苹果柠檬茶'}
BATCH_LEVEL = {'六一·蜜桃冰柠椰': 'B'}
LEGACY_LAUNCH = {'手打香柠水': '2026-07-02'}  # 旧版按“首日≥100杯”定为 7/02，保留 id；实际开售日记在 launch_real
MIN_GMV30 = 500_000  # 30 天 GMV 不到 50 万的单品不进对标库（量太小，曲线噪声大）


def sku_list_for(proj_name, launch):
    if proj_name in PROJECT_SKUS: return PROJECT_SKUS[proj_name]
    return [n for n, i in INFO.items() if i['launch'] == launch and i['scope'] != '试点']


def series(names, start):
    """把若干单品按项目第几天（以 start 为第 1 天）对齐求和。"""
    last = min(60, (BI_END - start).days + 1)
    gmv = [0.0] * last; cups = [0.0] * last
    for n in names:
        off = (INFO[n]['launch'] - start).days
        for i, (g, c) in enumerate(zip(SKU[n]['gmv'], SKU[n]['cups'])):
            j = off + i
            if 0 <= j < last: gmv[j] += g; cups[j] += c
    return gmv, cups


CHECK = [1, 3, 7, 14, 21, 28, 30, 35, 45, 60]


def build(name, names, start, launch_id, src, level, tag, extra=None):
    gmv, cups = series(names, start)
    cum = 0; cumd = []
    for g in gmv: cum += g; cumd.append(round(cum))
    n = len(gmv)
    pts = [[d, cumd[d - 1]] for d in CHECK if d <= n]
    if pts[-1][0] != n: pts.append([n, cumd[-1]])
    regional = all(INFO[x]['scope'] == '区域' for x in names)
    net7 = net_avg(start, min(7, n))
    # 区域项目没有门店并集，用首周「单品当日动销门店」的最大值近似（同一门店卖多款不会重复计）
    first7 = max(max(SKU[x]['stores'][:7]) for x in names)
    sku_cover = max(sum(SKU[x]['stores'][:7]) / len(SKU[x]['stores'][:7]) for x in names)
    p = {'name': name, 'launch': launch_id, 'level': level, 'tag': tag, 'src': src, 'bi': True,
         'pts': pts, 'daily': [round(g) for g in gmv], 'cups': [round(c) for c in cups],
         'price': round(sum(gmv) / sum(cups), 2) if sum(cups) else None,
         'skus': names, 'flags': [],
         'store': round(first7) if regional else round(net7),
         'storeNote': '区域铺货：取首周单品当日动销门店的最高值' if regional else '上新后 7 天全国营业门店的日均数',
         'coverage7': round(sku_cover / net7, 3) if net7 else None,
         'weekday': start.isoweekday(),
         'skuCups': [{'name': x, 'temp': INFO[x]['temp'], 'scope': INFO[x]['scope'], 'cup': INFO[x]['cup'], 'launch': INFO[x]['launch'].isoformat(),
                      'dailyCups': SKU[x]['cups'], 'dailyGmv': [round(g, 2) for g in SKU[x]['gmv']], 'dailyStores': SKU[x]['stores'], 'imputedDays': [],
                      'suspects': suspects(x, names), 'marks': KNOWN_MARKS.get(x, []),
                      **({'delistDay': SKU[x]['delistDay']} if SKU[x]['delistDay'] else {})} for x in names]}
    if start.isoformat() != launch_id: p['launch_real'] = start.isoformat()
    if extra: p.update(extra)
    for x in names:
        if SKU[x]['delistDay']: p['flags'].append(f'{x} 第 {SKU[x]["delistDay"]} 天起销量为 0（下架），之后的累计不代表自然衰减')
        if SKU[x]['negative']: p['flags'].append(f'{x} 第 {"、".join(map(str, SKU[x]["negative"]))} 天为负数（退款冲销），已按 0 计')
        if x in TEMP_CHECK: p['flags'].append(f'{x} 在 BI 里标为冷饮，名称像热饮，冷热待确认')
        for m in KNOWN_MARKS.get(x, []): p['flags'].append(f'{x} 第 {m["from"]}–{m["to"]} 天{"断货" if m["type"] == "stockout" else "清货"}：{m["note"]}')
    if regional:
        notes = sorted({INFO[x]['scopeNote'] for x in names if INFO[x]['scopeNote']})
        p['flags'].append('区域铺货' + (f'（{"；".join(notes)}）' if notes else '') + '，规模按区域门店折算')
    elif any(INFO[x]['scope'] == '区域' for x in names):
        p['flags'].append('项目里含区域铺货的单品：' + '、'.join(x for x in names if INFO[x]['scope'] == '区域'))
    return p


projects, used = [], set()
for pname, r in PT.items():
    launch = D(r[1])
    level = r[3] or '未分级'
    t = {'t60': r[col('60日饮品GMV目标')] or None, 't7': r[col('累计7日饮品GMV目标')] or None, 't30': r[col('累计30日饮品GMV目标')] or None,
         'share7': r[col('累计7日饮品GMV占比（大盘）')] or None, 'share30': r[col('累计30日饮品GMV占比（大盘）')] or None}
    names = sku_list_for(pname, launch) if launch >= min(NET) else []
    if names:
        start = min(INFO[x]['launch'] for x in names)
        p = build(pname, names, start, launch.isoformat(), '项目表', level, TAG.get(pname, '纯产品'), t)
        used.update(names)
        # 和项目表 7 日 GMV 对比，口径差别写进提醒
        pt7 = r[col('累计7日饮品GMV')]
        bi7 = next(v for d, v in p['pts'] if d == 7) if any(d == 7 for d, _ in p['pts']) else None
        if pt7 and bi7 and not p.get('launch_real'):
            if bi7 < pt7 * 0.95: p['flags'].append(f'项目表 7 日 GMV 比单品合计大 {pt7 / bi7 - 1:.0%}（项目表含单品清单以外的销售）。本工具按新品单品口径；项目表目标按项目口径定，达成率仅供参考')
            elif bi7 > pt7 * 1.5: p['flags'].append(f'项目表数值只有单品合计的 {pt7 / bi7:.0%}，口径不全；已按单品口径')
        if p.get('launch_real'): p['flags'].append(f'项目表上线日 {launch.isoformat()}，新品实际开售日 {p["launch_real"]}，按开售日为第 1 天')
        projects.append(p)
    else:
        # BI 明细之前的老项目：只有项目表的累计节点，没有日曲线
        pts = [[dd, round(r[col(c)])] for dd, c in CP if r[col(c)]]
        cur = r[col('目前累计饮品GMV')]; curday = min(60, (PROJECT_END - launch).days + 1)
        if cur and curday not in [x[0] for x in pts]: pts.append([curday, round(cur)])
        pts = sorted(pts)
        projects.append({'name': pname, 'launch': launch.isoformat(), 'level': level, 'tag': TAG.get(pname, '纯产品'), 'src': '项目表', **t,
                         'pts': pts, 'store': round(net_avg(min(NET), 7)), 'storeNote': f'上新早于 BI 数据起点，取 {min(NET).isoformat()} 起 7 天全国营业门店日均',
                         'weekday': launch.isoweekday(),
                         'flags': ['上新早于 BI 新品明细的起点（2025-09-01），只有项目表的累计节点，没有日曲线和单品杯量', '门店数取 BI 数据起点首周的全国营业门店，略高于当时实际']})

# ---------------- 历史单品日明细：主数据之前的老季 ----------------
CNY = {2024: '2024-02-09', 2025: '2025-01-28', 2026: '2026-02-16', 2027: '2027-02-05'}  # 除夕


def cny_flag(start, n):
    for y, iso in CNY.items():
        d = (dt.date.fromisoformat(iso) - start).days + 1
        if 1 <= d <= n: return f'第 {d} 天是除夕（{iso}），春节前后销量和门店会明显波动，星期调整管不到'
    return None


for f in sorted(glob.glob(os.path.join(RAW, '历史单品日明细_*.xlsx'))):
    hb = openpyxl.load_workbook(f, data_only=True, read_only=True)
    sh = next((s for s in hb.sheetnames if '逐日' in s), None)
    if not sh: raise SystemExit(f'{os.path.basename(f)} 没有「逐日明细」工作表')
    it = hb[sh].iter_rows(values_only=True); head = [str(h).strip() if h else '' for h in next(it)]
    ci = lambda *names: next(head.index(n) for n in names if n in head)
    cN, cD, cT, cC, cG, cS = ci('商品', 'SKU'), ci('日期'), ci('上市第几天'), ci('当日杯量'), ci('当日GMV(元)'), ci('当日在销门店', '当日在销门店数', '当日动销门店数')
    by = {}
    for r in it:
        if not r[cN] or not isinstance(r[cT], (int, float)): continue
        by.setdefault(str(r[cN]).strip(), []).append((int(r[cT]), D(r[cD]), r[cC] or 0, r[cG] or 0, r[cS] or 0))
    season = (re.findall(r'(20\d\d)季', os.path.basename(f)) or [None])[0]
    old = {}
    for sku, rs in by.items():
        rs.sort(); rs = rs[:90]; launch = rs[0][1]  # 历史季留 90 天，90 天考核不用外推
        if [x[0] for x in rs] != list(range(1, len(rs) + 1)): raise SystemExit(f'{os.path.basename(f)} {sku} 天数不连续')
        bi_name = next((n for n in INFO if n == sku or n == re.sub(r'（.*?）', '', sku)), None)
        if launch >= min(NET):
            # 主数据已经有：只核对
            same = bi_name and INFO[bi_name]['launch'] == launch and SKU[bi_name]['cups'][:len(rs)] == [x[2] for x in rs]
            print('历史表核对', sku, launch, '和 BI 主数据一致' if same else '和 BI 主数据不一致，以主数据为准')
            continue
        old.setdefault(launch, []).append((sku, rs))
    # 同一天上新的几个单品算一个项目（比如泰绿常规杯、霸王杯、双柠两款）
    for launch, group in sorted(old.items()):
        group.sort(key=lambda x: -sum(r[2] for r in x[1]))
        n = min(len(rs) for _, rs in group)
        base = lambda s: re.sub(r'（冷/热）|（冷）|（热）', '', s)
        if len(group) == 1:
            name = f'{base(group[0][0])}（{season or launch.year}季）'; skuname = lambda s: name
        else:
            name = f'{base(group[0][0])}系列（{season or launch.year}季）'; skuname = lambda s: base(s)
        gmv = [sum(rs[d][3] for _, rs in group) for d in range(n)]; cups = [sum(rs[d][2] for _, rs in group) for d in range(n)]
        cum = 0; cumd = []
        for g in gmv: cum += g; cumd.append(round(cum))
        pts = [[d, cumd[d - 1]] for d in CHECK if d <= n]
        if pts[-1][0] != n: pts.append([n, cumd[-1]])
        first7 = max(max(x[4] for x in rs[:7]) for _, rs in group)
        flags = [f'{min(NET).isoformat()} 之前的历史季，来自单独导出的 BI 单品逐日表',
                 '当时的全国营业门店数没有，按首周单品在销门店最高值近似（全国门店通常多 2–3%，折算后略偏高）']
        if any('冷/热' in s for s, _ in group): flags.append('BI 里冷、热两种做法是同一个 SKU，杯量已合并')
        cf = cny_flag(launch, n)
        if cf: flags.append(cf)
        globals().setdefault('HIST', []).append({'name': name, 'launch': launch.isoformat(), 'level': '未分级', 'tag': '纯产品', 'src': '历史单品表', 'bi': True,
                     'pts': pts, 'daily': [round(g) for g in gmv], 'cups': cups, 'price': round(sum(gmv) / sum(cups), 2),
                     'skus': [skuname(s) for s, _ in group], 'flags': flags, 'store': first7, 'storeNote': '首周单品在销门店最高值（当时全国营业门店数据缺）',
                     'coverage7': None, 'weekday': launch.isoweekday(),
                     'skuCups': [{'name': skuname(s), 'temp': '热' if base(s).startswith('热') else '冷', 'scope': '全国', 'cup': '霸王杯' if '霸王杯' in s else '常规', 'launch': launch.isoformat(),
                                  'dailyCups': [x[2] for x in rs[:n]], 'dailyGmv': [round(x[3], 2) for x in rs[:n]], 'dailyStores': [x[4] for x in rs[:n]], 'imputedDays': [],
                                  'suspects': [], 'marks': []} for s, rs in group]})
        print('历史季', name, launch, [s for s, _ in group], 'D60', sum(cups), '杯', 'store', first7)

excluded = []
groups = {}
for n, i in INFO.items():
    if n in used: continue
    if i['scope'] == '试点': excluded.append((n, '试点')); continue
    groups.setdefault((i['launch'].isoformat(), i['scope']), []).append(n)
for (day, scope), names in sorted(groups.items()):
    start = dt.date.fromisoformat(day)
    days = min(30, max(len(SKU[x]['gmv']) for x in names))
    gmv30 = sum(sum(SKU[x]['gmv'][:30]) for x in names) / days * 30  # 窗口没走完的按日均折成 30 天
    if gmv30 < MIN_GMV30: excluded.extend((x, f'30 天 GMV {gmv30 / 1e4:.1f} 万，量太小') for x in names); continue
    name = BATCH_NAME.get((day, scope)) or (names[0] if len(names) == 1 else f'{names[0]}等{len(names)}款') + ('（区域）' if scope == '区域' and (day, scope) not in BATCH_NAME else '')
    launch_id = LEGACY_LAUNCH.get(name, day)
    p = build(name, sorted(names, key=lambda x: -sum(SKU[x]['gmv'][:30])), start, launch_id, 'BI单品', BATCH_LEVEL.get(name, '未分级'), '纯产品')
    if (day, scope) not in BATCH_NAME: p['flags'].append('项目表里没有这一波，名称按单品自动生成')
    if p.get('launch_real'): p['flags'].append(f'沿用旧版上新日 {launch_id}；BI 认定的开售日是 {p["launch_real"]}，按开售日为第 1 天')
    projects.append(p)

projects.extend(globals().get('HIST', []))
for p in projects:
    if p.get('bi') and p['src'] != '历史单品表':
        cf = cny_flag(dt.date.fromisoformat(p.get('launch_real') or p['launch']), p['pts'][-1][0])
        if cf: p['flags'].append(cf)
projects.sort(key=lambda p: p['launch'])
ids = [p['name'] + '|' + p['launch'] for p in projects]
if len(ids) != len(set(ids)): raise SystemExit('项目 id 重复：' + str([x for x in ids if ids.count(x) > 1]))
latest7 = [NET[BI_END - dt.timedelta(days=i)]['stores'] for i in range(7)]
out = {'asof': BI_END.isoformat(), 'source': {'bi': os.path.basename(BI_FILE), 'projects': os.path.basename(PROJECT_FILE)},
       'network': {'stores7': round(sum(latest7) / 7), 'asof': BI_END.isoformat(), 'start': _days[0].isoformat(),
                   'stores': [NET[d]['stores'] for d in _days], 'cups': [NET[d]['cups'] for d in _days], 'weekday': WEEKDAY},
       'excluded': [{'name': n, 'reason': why} for n, why in excluded], 'tempCheck': TEMP_CHECK, 'projects': projects}
json.dump(out, open(os.path.join(ROOT, 'data', 'data.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
for p in projects:
    print(p['launch'], p['name'], p['level'], p['tag'], p['src'], 'store', p['store'], 'days', p['pts'][-1][0], 'price', p.get('price'), '|', '；'.join(p['flags'])[:120])
print('excluded',excluded)
print('weekday factors (Mon..Sun)', WEEKDAY)
assert all((_days[i] - _days[0]).days == i for i in range(len(_days))), '全国大盘日期不连续'
print(len(projects), 'projects;', len(excluded), 'SKUs excluded; network stores7', out['network'])
