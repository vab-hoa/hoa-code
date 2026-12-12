#!/usr/bin/env python3
"""Load the county ownership workbook into properties and ownership_transfers.

Re-running replaces the chain from this source. Names are stored as written.
"""

import re
import sys
import zipfile
from datetime import datetime, timedelta
from pathlib import Path
from xml.etree import ElementTree as ET

import psycopg2

DEFAULT_XLSX = (
    "/home/dee/Documents/Villas at the Boulders/Member Lists/2026/"
    "Ownership_Histories_Updated_2026.12.12.xlsx"
)
PASSWORD_FILE = Path(__file__).resolve().parent / "secrets" / ".supabase_db_password"
SOURCE = "broomfield-eagleweb-2026-12-12"
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
EPOCH = datetime(1899, 12, 30)
STREETS = {
    "BOULDER CIR": "BC",
    "BOULDER PT": "BP",
    "ROCK PT": "RP",
    "STONE CIR": "SC",
    "PLASTER PT": "PP",
    "BROADLANDS LN": "BL",
}
DEVELOPERS = ("LAKEVIEW LAND", "COMMUNITY DEVELOPMENT", "GENESEE COMMUNIT")


def colrow(ref):
    match = re.match(r"([A-Z]+)(\d+)", ref)
    number = 0
    for ch in match.group(1):
        number = number * 26 + ord(ch) - 64
    return number, int(match.group(2))


def sheet_rows(archive, target):
    root = ET.fromstring(archive.read(target.lstrip("/")))
    rows = {}
    for cell in root.findall(".//m:c", NS):
        ref = cell.attrib.get("r")
        if not ref:
            continue
        col, row = colrow(ref)
        kind = cell.attrib.get("t")
        value = cell.find("m:v", NS)
        inline = cell.find("m:is", NS)
        text = None
        if kind == "inlineStr" and inline is not None:
            text = "".join(
                node.text or ""
                for node in inline.iter("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t")
            )
        elif value is not None:
            text = value.text
        rows.setdefault(row, {})[col] = text
    return rows


def workbook_sheets(path):
    archive = zipfile.ZipFile(path)
    workbook = ET.fromstring(archive.read("xl/workbook.xml"))
    rels = ET.fromstring(archive.read("xl/_rels/workbook.xml.rels"))
    targets = {rel.attrib["Id"]: rel.attrib["Target"] for rel in rels}
    sheets = []
    for sheet in workbook.findall("m:sheets/m:sheet", NS):
        name = sheet.attrib["name"]
        target = targets[sheet.attrib["{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"]]
        sheets.append((name, sheet_rows(archive, target)))
    return sheets


def is_developer(name):
    upper = (name or "").upper()
    return any(token in upper for token in DEVELOPERS)


def parse_units(path):
    units = []
    for name, rows in workbook_sheets(path):
        if name in ("Recent Updates", "Index"):
            continue
        header = {}
        deed_header = None
        for row_number in sorted(rows):
            label = rows[row_number].get(1)
            if label and str(label).endswith(":"):
                header[label] = rows[row_number].get(2)
            if label == "Grantee":
                deed_header = row_number
        if deed_header is None:
            raise SystemExit(f"{name}: no deed table")
        address = (header.get("Address:") or "").strip()
        unit = str(header.get("Building/Unit:") or "").strip()
        number, street = address.split(" ", 1)
        code = STREETS.get(street)
        if not code or unit not in ("101", "102"):
            raise SystemExit(f"{name}: cannot read address {address!r} unit {unit!r}")
        deeds = []
        for row_number in sorted(rows):
            if row_number <= deed_header:
                continue
            cells = rows[row_number]
            grantee, grantor, raw_date, raw_price = (cells.get(i) for i in range(1, 5))
            if not any((grantee, grantor, raw_date, raw_price)):
                continue
            if not grantee or not grantor or raw_date is None or raw_price is None:
                raise SystemExit(f"{name} row {row_number}: incomplete deed")
            sale_date = EPOCH + timedelta(days=int(float(raw_date)))
            if sale_date.year < 1990:
                sale_date = None
            else:
                sale_date = sale_date.date()
            price = float(raw_price)
            if is_developer(grantor) and is_developer(grantee):
                kind = "land"
            elif price == 0:
                kind = "transfer"
            else:
                kind = "sale"
            deeds.append((grantor.strip(), grantee.strip(), sale_date, price, kind))
        units.append({
            "sheet": name,
            "parcel_code": f"{number}{code}{unit[-1]}",
            "fallback": f"{number}{code}" if unit == "101" else None,
            "county_parcel": str(header.get("Parcel Number:") or "").strip(),
            "county_account": str(header.get("Account Number:") or "").strip(),
            "county_owner": (header.get("Owner:") or "").strip(),
            "deeds": deeds,
        })
    return units


def main():
    path = Path(sys.argv[1] if len(sys.argv) > 1 else DEFAULT_XLSX)
    units = parse_units(path)
    password = PASSWORD_FILE.read_text().strip()
    conn = psycopg2.connect(
        host="db.obveytoovkzjrpzrhrim.supabase.co",
        port=5432,
        dbname="postgres",
        user="postgres",
        password=password,
        connect_timeout=20,
    )
    conn.autocommit = False
    cur = conn.cursor()
    cur.execute("select id, parcel_code from properties")
    by_code = {code: pid for pid, code in cur.fetchall()}
    unmatched = []
    rows = []
    property_updates = []
    for unit in units:
        property_id = by_code.get(unit["parcel_code"])
        if property_id is None and unit["fallback"]:
            property_id = by_code.get(unit["fallback"])
        if property_id is None:
            unmatched.append((unit["sheet"], unit["parcel_code"]))
            continue
        property_updates.append((
            unit["county_parcel"], unit["county_account"], unit["county_owner"], property_id,
        ))
        for position, deed in enumerate(unit["deeds"], start=1):
            grantor, grantee, sale_date, price, kind = deed
            rows.append((property_id, position, grantor, grantee, sale_date, price, kind, SOURCE))
    if unmatched:
        conn.rollback()
        raise SystemExit("unmatched sheets: " + "; ".join(f"{sheet} -> {code}" for sheet, code in unmatched))
    cur.execute("delete from ownership_transfers where source = %s", (SOURCE,))
    cur.executemany(
        """
        update properties
           set county_parcel = %s, county_account = %s, county_owner_name = %s
         where id = %s
        """,
        property_updates,
    )
    cur.executemany(
        """
        insert into ownership_transfers
          (property_id, position, grantor, grantee, sale_date, sale_price, kind, source)
        values (%s, %s, %s, %s, %s, %s, %s, %s)
        """,
        rows,
    )
    cur.execute(
        """
        select count(*),
               count(*) filter (where kind = 'land'),
               count(*) filter (where kind = 'sale'),
               count(*) filter (where kind = 'transfer'),
               count(*) filter (where sale_date is null),
               count(distinct property_id)
          from ownership_transfers
         where source = %s
        """,
        (SOURCE,),
    )
    print("transfers total land sale transfer undated properties", cur.fetchone())
    cur.execute("select count(*) from properties where county_parcel is not null")
    print("properties with county parcel", cur.fetchone()[0])
    cur.execute("notify pgrst, 'reload schema'")
    conn.commit()
    cur.close()
    conn.close()
    print("committed", len(units), "sheets from", path.name)


if __name__ == "__main__":
    main()
