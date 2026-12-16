#!/usr/bin/env python3
"""يقارن ما يرسمه زاد لكل رواية (data/qiraat/pages) بنصوص مصاحف مجمع الملك فهد المطبوعة.

أداة للمطوّر، لا تعمل في CI لأنها تحتاج نسخة من المستودع العام thetruetruth/quran-data-kfgqpc:

    git clone --depth 1 https://github.com/thetruetruth/quran-data-kfgqpc /tmp/kfgqpc
    python3 scripts/qiraat/audit-printed.py /tmp/kfgqpc [warsh qalun ...]

المعايرة: حفص زاد مقابل حفص المطبوع يجب أن يعطي 0 فروق.
تطبع الأداة فروق الحركات في الكلمات التي يدّعي زاد فيها نصًا (ملوّنة، أو بلا علامة)، وتترك:
  - الكلمات التي يعرضها زاد كاملة مع نص المركز (u): لا يدّعي فيها رسمًا؛
  - فروق الشدة وحدها: أغلبها اصطلاح ضبط (المغاربة، الإدغام بين كلمتين)؛
  - فروق الحروف: أغلبها ياءات الزوائد الصغيرة ورسم المغاربة. تُطبع بـ --letters.
ما تطبعه يُراجع بالموسوعة القرآنية وكتب القراءات قبل أي تصحيح.
"""
import collections, difflib, json, os, re, sys, unicodedata, bisect

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
SRC = {'hafs': 'hafs/data/hafsData_v18.json', 'warsh': 'warsh/data/warshData_v10.json',
       'qalun': 'qaloon/data/QaloonData_v10.json', 'duri': 'doori/data/DooriData_v09.json',
       'susi': 'soosi/data/SoosiData09.json', 'bazzi': 'bazzi/data/BazziData_v07.json',
       'qunbul': 'qumbul/data/QumbulData_v07.json', 'shubah': 'shouba/data/ShoubaData08.json'}
# الحركات والتنوين، ومنه التنوين المفتوح بترميزيه
V = {'َ': 'a', 'ُ': 'u', 'ِ': 'i', 'ً': 'A', 'ٌ': 'U', 'ٍ': 'I',
     'ࣰ': 'A', 'ࣱ': 'U', 'ࣲ': 'I', 'ٞ': 'U', 'ٗ': 'A', 'ٖ': 'I'}
LET = {'ٱ': 'ا', 'آ': 'ا', 'أ': 'ا', 'إ': 'ا', 'ؤ': 'و', 'ئ': 'ي', 'ى': 'ي', 'ة': 'ه',
       'ٮ': 'ب', 'ڡ': 'ف', 'ٯ': 'ق', 'ں': 'ن'}
DROP = re.compile('[\u0640\u06d6-\u06ed\u0670\u0652\u06e1\u0653-\u0656\u065c\u06df\u06e0\u08d3-\u08ef\u08f3\u0610-\u061a\u06e5\u06e6]|[\u0660-\u06690-9]')


def norm(w):
    """[حرف، حركة، شدة] لكل حرف. الهمزة المنفردة تسقط مع حركتها (تُكتب على السطر أو فوق حرف)."""
    out, skip = [], False
    for ch in unicodedata.normalize('NFC', w):
        if ch == 'ء':
            skip = True
        elif ch in V:
            if skip:
                skip = False
            elif out:
                out[-1][1] = V[ch]
        elif ch == 'ّ':
            if out:
                out[-1][2] = True
        elif DROP.match(ch) or ch.isspace():
            continue
        else:
            skip = False
            c = LET.get(ch, ch)
            if '؀' <= c <= 'ۿ':
                out.append([c, '', False])
    return out


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    letters = '--letters' in sys.argv
    if not args:
        sys.exit(__doc__)
    kf, riwayat = args[0], args[1:] or list(SRC)
    H = json.load(open(os.path.join(ROOT, 'data/mushaf-src/hafs.json')))
    HW, SS, AS = H['words'], H['surah_starts'] + [len(H['words'])], H['ayah_starts']
    ours, cat = collections.defaultdict(dict), collections.defaultdict(dict)
    pages = os.path.join(ROOT, 'data/qiraat/pages')
    for f in sorted(os.listdir(pages)):
        P = json.load(open(os.path.join(pages, f)))
        for r, R in P['riwayat'].items():
            for i, (gi, *_) in enumerate(P['words']):
                c = R.get('c', {}).get(str(i))
                if c:
                    ours[r][gi] = ''.join(x if isinstance(x, str) else x[0] for x in c)
                cat[r][gi] = 'u' if i in R.get('u', []) else 'c' if c else ''

    def ref(gi):
        s = bisect.bisect_right(SS, gi)
        return f'{s}:{bisect.bisect_right(AS, gi) - bisect.bisect_right(AS, SS[s - 1]) + 1}'

    found = collections.defaultdict(list)
    for r in riwayat:
        rows = json.load(open(os.path.join(kf, SRC[r])))
        printed = collections.defaultdict(list)
        for a in rows:
            s = int(a.get('sura_no') or a.get('sora'))
            printed[s] += [w for w in re.sub('[٠-٩0-9]+', '', a['aya_text']).split() if norm(w)]
        n = 0
        for s in range(1, 115):
            G = list(range(SS[s - 1], SS[s]))
            A = [HW[g] if r == 'hafs' else ours[r].get(g, HW[g]) for g in G]
            na, nb = [norm(w) for w in A], [norm(w) for w in printed[s]]
            sk = lambda x: ''.join(c[0] for c in x)
            sm = difflib.SequenceMatcher(None, [sk(x) for x in na], [sk(x) for x in nb], autojunk=False)
            for tag, i1, i2, j1, j2 in sm.get_opcodes():
                if tag == 'replace' and letters and i2 - i1 == j2 - j1:
                    for k in range(i2 - i1):
                        if cat[r].get(G[i1 + k]) != 'u':
                            found[(ref(G[i1 + k]), A[i1 + k], printed[s][j1 + k], 'حروف')].append(r)
                if tag != 'equal':
                    continue
                for k in range(i2 - i1):
                    n += 1
                    x, y = na[i1 + k], nb[j1 + k]
                    if any(a[1] and b[1] and a[1] != b[1] for a, b in zip(x, y)):
                        if r == 'hafs' or cat[r].get(G[i1 + k]) != 'u':
                            found[(ref(G[i1 + k]), A[i1 + k], printed[s][j1 + k], 'حركة')].append(r)
        print(f'{r}: {n} كلمة قوبلت', file=sys.stderr)
    for (rf, a, b, kind), rs in sorted(found.items()):
        print(f'{rf}\t{kind}\tزاد: {a}\tالمطبوع: {b}\t{",".join(rs)}')
    print(f'{len(found)} موضعًا', file=sys.stderr)


if __name__ == '__main__':
    main()
