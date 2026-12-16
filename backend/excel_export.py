"""Pure Python standard-library Excel (.xlsx) workbook builder for HCMS reports.

Generates valid OpenXML SpreadsheetML (.xlsx) archives with multiple worksheets,
bold dark-slate header styling, numeric cell typing, and auto-sized column widths,
without requiring third-party packages.
"""

from __future__ import annotations

import io
import re
import zipfile
from typing import Any
from xml.sax.saxutils import escape

# Strip ASCII control characters invalid in XML 1.0
_INVALID_XML_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f]")


def _sanitize_text(value: Any) -> str:
    text = "" if value is None else str(value)
    return _INVALID_XML_CHARS_RE.sub("", text)


def _col_letter(col_idx: int) -> str:
    """Convert 1-based column index to Excel column letters (1 -> A, 27 -> AA)."""
    letters: list[str] = []
    n = col_idx
    while n > 0:
        n, rem = divmod(n - 1, 26)
        letters.append(chr(65 + rem))
    return "".join(reversed(letters))


def _build_cell_xml(row_idx: int, col_idx: int, value: Any, style_id: int = 0) -> str:
    ref = f"{_col_letter(col_idx)}{row_idx}"
    style_attr = f' s="{style_id}"' if style_id else ""
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return f'<c r="{ref}"{style_attr} t="n"><v>{value}</v></c>'
    text = escape(_sanitize_text(value))
    preserve = ' xml:space="preserve"' if text.startswith(" ") or text.endswith(" ") else ""
    return f'<c r="{ref}"{style_attr} t="inlineStr"><is><t{preserve}>{text}</t></is></c>'


def _build_worksheet_xml(
    rows: list[tuple[list[Any], int]],
    min_widths: list[int] | None = None,
) -> str:
    """Build a single worksheet XML string.

    `rows` is a list of `(cell_values, style_id)` tuples.
    """
    max_cols = max((len(r[0]) for r in rows), default=1)
    widths = [min_widths[i] if min_widths and i < len(min_widths) else 12 for i in range(max_cols)]

    for values, _ in rows:
        for i, val in enumerate(values):
            length = len(_sanitize_text(val)) + 3
            if length > widths[i]:
                widths[i] = min(length, 52)

    cols_xml = "".join(
        f'<col min="{i + 1}" max="{i + 1}" width="{w}" customWidth="1"/>'
        for i, w in enumerate(widths)
    )

    row_xml_parts: list[str] = []
    for r_idx, (values, style_id) in enumerate(rows, start=1):
        if not values:
            row_xml_parts.append(f'<row r="{r_idx}"/>')
            continue
        cells_xml = "".join(
            _build_cell_xml(r_idx, c_idx, val, style_id)
            for c_idx, val in enumerate(values, start=1)
        )
        ht = ' ht="22" customHeight="1"' if style_id == 1 else ""
        row_xml_parts.append(f'<row r="{r_idx}"{ht}>{cells_xml}</row>')

    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        f"<cols>{cols_xml}</cols>"
        f"<sheetData>{''.join(row_xml_parts)}</sheetData>"
        "</worksheet>"
    )


_STYLES_XML = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="3">
    <font><sz val="11"/><name val="Calibri"/><color rgb="FF0F172A"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
    <font><b/><sz val="12"/><name val="Calibri"/><color rgb="FF0F172A"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E293B"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="4">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>
  </cellXfs>
</styleSheet>"""


def build_report_workbook(report: dict[str, Any]) -> bytes:
    """Generate a multi-sheet .xlsx workbook from the admin report dictionary."""
    from_label = report.get("fromDate") or "All Time"
    to_label = report.get("toDate") or "Present"
    avg_rating = report.get("averageRating")
    avg_label = f"{avg_rating} / 5" if avg_rating is not None else "No ratings yet"

    # Sheet 1: Summary
    summary_rows: list[tuple[list[Any], int]] = [
        (["Hostel Complaint Management System — Report Summary"], 2),
        (["Date Range", f"{from_label} to {to_label}"], 0),
        (["Total Complaints", int(report.get("total", 0))], 0),
        (["Average Student Rating", avg_label], 0),
        (["Total Feedback Reviews", int(report.get("feedbackCount", 0))], 0),
        ([], 0),
        (["Complaints by Status", "Count"], 1),
    ]
    for row in report.get("byStatus", []):
        summary_rows.append(([row["status"], int(row["count"])], 3))

    summary_rows.append(([], 0))
    summary_rows.append((["Complaints by Category", "Count"], 1))
    for row in report.get("byCategory", []):
        summary_rows.append(([row["category_name"], int(row["count"])], 3))

    summary_rows.append(([], 0))
    summary_rows.append((["Complaints by Hostel Block", "Count"], 1))
    for row in report.get("byBlock", []):
        summary_rows.append(([row["block_name"], int(row["count"])], 3))

    # Sheet 2: All Complaints
    complaints_rows: list[tuple[list[Any], int]] = [
        (
            [
                "Complaint ID",
                "Date",
                "Student Name",
                "USN",
                "Student Phone",
                "Hostel Block",
                "Room No",
                "Category",
                "Priority",
                "Status",
                "Assigned Staff",
                "Description",
                "Staff Remarks",
                "Rating (1-5)",
                "Feedback Comments",
            ],
            1,
        )
    ]
    for c in report.get("complaints", []):
        fb = c.get("feedback") or {}
        complaints_rows.append(
            (
                [
                    int(c["complaint_id"]),
                    c["complaint_date"],
                    c["student_name"],
                    c.get("student_usn", ""),
                    c.get("student_phone", ""),
                    c["block_name"],
                    c["room_no"],
                    c["category_name"],
                    c["priority"],
                    c["status"],
                    c.get("staff_name") or "Unassigned",
                    c["description"],
                    c.get("remarks", ""),
                    int(fb["rating"]) if fb.get("rating") is not None else "",
                    fb.get("comments", ""),
                ],
                3,
            )
        )

    # Sheet 3: Feedback Reviews
    feedback_rows: list[tuple[list[Any], int]] = [
        (
            [
                "Complaint ID",
                "Date",
                "Student Name",
                "Category",
                "Hostel Block",
                "Assigned Staff",
                "Rating (1-5)",
                "Comments",
            ],
            1,
        )
    ]
    for c in report.get("complaints", []):
        fb = c.get("feedback")
        if fb:
            feedback_rows.append(
                (
                    [
                        int(c["complaint_id"]),
                        c["complaint_date"],
                        c["student_name"],
                        c["category_name"],
                        c["block_name"],
                        c.get("staff_name") or "",
                        int(fb["rating"]),
                        fb.get("comments", ""),
                    ],
                    3,
                )
            )

    sheets = [
        ("Summary", _build_worksheet_xml(summary_rows, [32, 24])),
        ("All Complaints", _build_worksheet_xml(complaints_rows, [14, 13, 20, 14, 15, 24, 10, 20, 10, 14, 20, 36, 32, 13, 30])),
        ("Student Feedback", _build_worksheet_xml(feedback_rows, [14, 13, 20, 20, 24, 20, 13, 36])),
    ]

    content_types_overrides = "".join(
        f'<Override PartName="/xl/worksheets/sheet{i}.xml" '
        'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        for i in range(1, len(sheets) + 1)
    )
    content_types_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" '
        'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/styles.xml" '
        'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
        f"{content_types_overrides}"
        "</Types>"
    )

    root_rels_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" '
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" '
        'Target="xl/workbook.xml"/>'
        "</Relationships>"
    )

    workbook_sheets_xml = "".join(
        f'<sheet name="{escape(name)}" sheetId="{i}" r:id="rId{i}"/>'
        for i, (name, _) in enumerate(sheets, start=1)
    )
    workbook_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        f"<sheets>{workbook_sheets_xml}</sheets>"
        "</workbook>"
    )

    wb_rels_items = "".join(
        f'<Relationship Id="rId{i}" '
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" '
        f'Target="worksheets/sheet{i}.xml"/>'
        for i in range(1, len(sheets) + 1)
    )
    styles_rel_id = len(sheets) + 1
    wb_rels_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        f"{wb_rels_items}"
        f'<Relationship Id="rId{styles_rel_id}" '
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" '
        'Target="styles.xml"/>'
        "</Relationships>"
    )

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types_xml.encode("utf-8"))
        zf.writestr("_rels/.rels", root_rels_xml.encode("utf-8"))
        zf.writestr("xl/workbook.xml", workbook_xml.encode("utf-8"))
        zf.writestr("xl/_rels/workbook.xml.rels", wb_rels_xml.encode("utf-8"))
        zf.writestr("xl/styles.xml", _STYLES_XML.encode("utf-8"))
        for i, (_, sheet_xml) in enumerate(sheets, start=1):
            zf.writestr(f"xl/worksheets/sheet{i}.xml", sheet_xml.encode("utf-8"))

    return buf.getvalue()
