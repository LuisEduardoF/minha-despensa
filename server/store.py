"""SQLite store on the laptop: receipts as sent by the phone, plus the learned receipt-text -> clean-name table."""
import os
import sqlite3
import unicodedata
from pathlib import Path

DATA = Path(os.environ.get('DESPENSA_DATA', Path(__file__).parent / 'data'))

SCHEMA = """
create table if not exists receipts(id text primary key, date text not null, store text not null, fiscal text, hash text, photo text, json text not null, received text default current_timestamp);
create table if not exists items(receipt text not null references receipts(id) on delete cascade, pos integer not null, raw text not null, name text not null, cat text, qty real, unit text, cost integer, key text not null, primary key(receipt, pos));
create table if not exists names(key text primary key, raw text not null, name text, source text, updated text);
"""


def norm(s):
    """Same rule as norm() in dist/db.js, so phone and laptop agree on keys."""
    s = unicodedata.normalize('NFD', s.strip())
    return ' '.join(''.join(c for c in s if unicodedata.category(c) != 'Mn').lower().split())


def connect():
    DATA.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DATA / 'despensa.db')
    db.execute('pragma foreign_keys=on')
    db.executescript(SCHEMA)
    return db


def save_receipt(db, r, photo=None):
    """Insert or replace one receipt (idempotent by id) and queue its new receipt texts for naming."""
    import json
    if not isinstance(r, dict) or not isinstance(r.get('id'), str) or not r['id'] or len(r['id']) > 90:
        raise ValueError('receipt id missing')
    items = r.get('items')
    if not isinstance(items, list) or not items or len(items) > 3000:
        raise ValueError('receipt items missing')
    for i in items:
        if not isinstance(i, dict) or not isinstance(i.get('raw'), str) or not i['raw'].strip() or len(i['raw']) > 160:
            raise ValueError('item raw text missing')
    with db:
        db.execute('delete from items where receipt=?', (r['id'],))
        db.execute('insert or replace into receipts(id,date,store,fiscal,hash,photo,json) values(?,?,?,?,?,coalesce(?,(select photo from receipts where id=?)),?)',
                   (r['id'], str(r.get('date', '')), str(r.get('store', '')), r.get('fiscal') or None, r.get('hash') or None, photo, r['id'], json.dumps(r, ensure_ascii=False)))
        for n, i in enumerate(items):
            db.execute('insert into items values(?,?,?,?,?,?,?,?,?)', (r['id'], n, i['raw'], str(i.get('name') or i['raw']), i.get('cat'), i.get('qty'), i.get('unit'), i.get('cost'), norm(i['raw'])))
            db.execute('insert or ignore into names(key,raw) values(?,?)', (norm(i['raw']), i['raw']))


def learned(db):
    return dict(db.execute('select key,name from names where name is not null'))
