#!/usr/bin/env python3
"""docs/data/concerts.json を検証する。

    python3 scripts/validate.py [JSONファイル]   # 省略時は docs/data/concerts.json

エラーがあれば終了コード 1 で終わる。警告は内容を確認し、問題なければそのままでよい。
データは変更しない。
"""
import difflib
import json
import re
import subprocess
import sys
import unicodedata
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "docs" / "data" / "concerts.json"

PREFS = set("北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 "
            "新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県 三重県 滋賀県 京都府 大阪府 兵庫県 "
            "奈良県 和歌山県 鳥取県 島根県 岡山県 広島県 山口県 徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 長崎県 "
            "熊本県 大分県 宮崎県 鹿児島県 沖縄県".split())
FORMATS = {"オーケストラ", "吹奏楽", "アンサンブル", "ピアノ", "バンド", "歌唱", "DJ"}
REQUIRED = ["id", "title", "franchise", "format", "performances", "url"]
KEYS = {"id", "title", "franchise", "format", "amateur", "works", "series", "performers",
        "performances", "url", "ticket_url", "notes", "updated_at"}
PERF_KEYS = {"date", "open", "start", "venue", "prefecture", "works", "source"}
# notes は閲覧者向け。作業メモらしい言い回しを警告する
MEMO_WORDS = ["担当", "要判断", "確認時", "重複の可能性", "確認できず", "確認できた", "未掲載", "エージェント"]

errors, warnings = [], []


def err(msg):
    errors.append(msg)


def warn(msg):
    warnings.append(msg)


def norm(s):
    """表記揺れ比較用：全角半角・大小文字・空白と記号の違いを無視する"""
    s = unicodedata.normalize("NFKC", s).lower()
    return re.sub(r"[\s・:：\-－ー〜~（）()「」『』!！?？.,、。]", "", s)


def head_franchises():
    """直前のコミット時点のシリーズ名（取得できなければ空）"""
    try:
        out = subprocess.run(["git", "show", "HEAD:docs/data/concerts.json"],
                             capture_output=True, text=True, cwd=DATA.parent, check=True).stdout
        return {c.get("franchise") for c in json.loads(out)}
    except (subprocess.CalledProcessError, json.JSONDecodeError, FileNotFoundError):
        return set()


def main():
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else DATA
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        print(f"エラー: JSON として読めません: {e}")
        return 1
    if not isinstance(data, list):
        print("エラー: トップレベルは配列である必要があります")
        return 1

    ids = {}
    slots = {}
    for i, c in enumerate(data):
        tag = c.get("id") or f"#{i}"
        for k in REQUIRED:
            if not c.get(k):
                err(f"{tag}: 必須の {k} がない")
        for k in set(c) - KEYS:
            warn(f"{tag}: 想定外のキー {k}")

        cid = c.get("id", "")
        if cid and not re.fullmatch(r"\d{4}-[a-z0-9]+(?:-[a-z0-9]+)*", cid):
            err(f"{tag}: id は「開催年-英小文字・数字・ハイフン」の形式にする")
        if cid in ids:
            err(f"{tag}: id が重複している")
        ids[cid] = True

        if c.get("format") and c["format"] not in FORMATS:
            err(f"{tag}: format「{c['format']}」は {sorted(FORMATS)} のどれかにする")
        if "amateur" in c and c["amateur"] is not True:
            err(f"{tag}: amateur は true のときだけ書く（プロ・公式なら省略）")
        for k in ("url", "ticket_url"):
            if c.get(k) and not re.match(r"https?://", c[k]):
                err(f"{tag}: {k} が http(s) で始まっていない")
        for k in ("works", "series", "performers"):
            if k in c and not (isinstance(c[k], list) and all(isinstance(x, str) and x for x in c[k])):
                err(f"{tag}: {k} は文字列の配列にする")
        notes = c.get("notes", "")
        for w in MEMO_WORDS:
            if w in notes:
                warn(f"{tag}: notes に作業メモらしい語「{w}」がある（閲覧者向けの文にする）")
        all_works = c.get("works", []) + [w for p in c.get("performances") or [] for w in p.get("works", [])]
        if re.search(r"[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩⅪ]", " ".join(all_works)):
            err(f"{tag}: works のローマ数字は ASCII（I, V, X）で書く")

        perfs = c.get("performances") or []
        if not isinstance(perfs, list):
            err(f"{tag}: performances は配列にする")
            continue
        prev = ("", "")
        for p in perfs:
            ptag = f"{tag} {p.get('date', '?')}"
            for k in set(p) - PERF_KEYS:
                warn(f"{ptag}: 日程に想定外のキー {k}")
            d = p.get("date", "")
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", d):
                err(f"{ptag}: date は YYYY-MM-DD にする")
            if (d, p.get("start", "")) < prev:
                warn(f"{ptag}: 日程が日付・開演時刻の順に並んでいない")
            prev = (d, p.get("start", "")) if d else prev
            if p.get("source") and not re.match(r"https?://", p["source"]):
                err(f"{ptag}: source が http(s) で始まっていない")
            for k in ("open", "start"):
                if k in p and not re.fullmatch(r"\d{1,2}:\d{2}", str(p[k])):
                    err(f"{ptag}: {k} は HH:MM にする")
            if p.get("open") and p.get("start") and p["open"].zfill(5) > p["start"].zfill(5):
                err(f"{ptag}: 開場が開演より遅い")
            if p.get("prefecture") and p["prefecture"] not in PREFS:
                err(f"{ptag}: prefecture「{p['prefecture']}」は都道府県名（例: 東京都）にする")
            if not p.get("venue"):
                warn(f"{ptag}: 会場がない（地方で絞り込むと表示されない）")
            if "works" in p and not (isinstance(p["works"], list) and p["works"]):
                err(f"{ptag}: 日程の works は空でない配列にする")
            slots.setdefault((d, p.get("venue")), set()).add(cid)

    # 同じ日・同じ会場に別の公演がある → 重複登録の疑い
    for (d, venue), cids in sorted(slots.items(), key=lambda x: x[0][0]):
        if venue and len(cids) > 1:
            warn(f"重複の疑い: {d} {venue} に {sorted(cids)}")

    # シリーズ名の表記揺れ
    names = sorted({c.get("franchise") for c in data if c.get("franchise")})
    for a_i, a in enumerate(names):
        for b in names[a_i + 1:]:
            na, nb = norm(a), norm(b)
            if na == nb or (min(len(na), len(nb)) >= 3 and (na in nb or nb in na)) \
                    or difflib.SequenceMatcher(None, na, nb).ratio() >= 0.8:
                warn(f"シリーズ名の表記揺れの疑い:「{a}」と「{b}」")
    before = head_franchises()
    if before:
        for n in names:
            if n not in before:
                close = difflib.get_close_matches(n, list(before), n=3, cutoff=0.5)
                hint = f"（似た既存の名前: {'、'.join(close)}）" if close else ""
                warn(f"新しいシリーズ名「{n}」{hint}。既存の名前と同じ作品でないか確認する")

    for w in warnings:
        print(f"警告: {w}")
    for e in errors:
        print(f"エラー: {e}")
    print(f"\n{len(data)} 件を検証：エラー {len(errors)} 件、警告 {len(warnings)} 件")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
