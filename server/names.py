"""Name normalization queue for agents (agy / Claude Code). See server/AGENTS.md.

  python3 server/names.py pending   # receipt texts without a clean name, as JSON
  python3 server/names.py known     # clean names already chosen (reuse them for the same product)
  python3 server/names.py set < answers.json   # [{"raw": "...", "name": "..."}, ...]
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import store  # noqa: E402


def pending(db):
    rows = db.execute("""select n.raw, count(i.key), group_concat(distinct i.unit), max(r.store)
                         from names n left join items i on i.key=n.key left join receipts r on r.id=i.receipt
                         where n.name is null group by n.key order by n.raw""")
    return [{'raw': raw, 'times': times, 'units': units, 'store': shop} for raw, times, units, shop in rows]


def known(db):
    return sorted({name for (name,) in db.execute('select name from names where name is not null')})


def put(db, answers):
    if isinstance(answers, dict):
        answers = [{'raw': k, 'name': v} for k, v in answers.items()]
    done = 0
    with db:
        for a in answers:
            raw, name = a.get('raw'), (a.get('name') or '').strip()
            if not isinstance(raw, str) or not name or len(name) > 160:
                raise ValueError(f'resposta inválida: {a!r}')
            done += db.execute("update names set name=?, source='agent', updated=datetime('now') where key=?", (name, store.norm(raw))).rowcount
    return done


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    db = store.connect()
    if cmd == 'pending':
        print(json.dumps(pending(db), ensure_ascii=False, indent=1))
    elif cmd == 'known':
        print(json.dumps(known(db), ensure_ascii=False, indent=1))
    elif cmd == 'set':
        print(f'{put(db, json.load(sys.stdin))} nome(s) salvos')
    else:
        sys.exit(__doc__)
