# EverSoil CSV Test Tool — local sandbox only, not the production app.
# Lets you upload a real lab CSV and see exactly what's in it, plus
# whether it matches the column format the real API will expect.
# Run with: python app.py  then open http://localhost:5050

import csv
import io
import os
import sqlite3
import hashlib
from datetime import datetime
from flask import Flask, request, render_template_string, redirect, url_for

app = Flask(__name__)
DB_PATH = os.path.join(os.path.dirname(__file__), "test_imports.db")

SNAPLANDS_EXPECTED = [
    "site_name", "test_date", "organic_matter_pct", "water_infiltration_rate",
    "ph", "cec", "nitrogen_ppm", "phosphorus_ppm", "potassium_ppm",
    "snaplands_sample_id",
]
VANVLIET_EXPECTED = [
    "lot_id", "test_date", "omega3_mg", "omega6_mg", "vitamin_e_mg",
    "iron_mg", "b12_mcg", "zinc_mg", "cla", "cadmium_ppm", "lead_ppm",
    "arsenic_ppm", "nickel_ppm", "heavy_metals_clear", "sample_id",
]


def init_db():
    conn = sqlite3.connect(DB_PATH)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS imports (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            filename TEXT,
            lab_type TEXT,
            row_count INTEGER,
            file_hash TEXT,
            imported_at TEXT,
            columns_found TEXT
        )
    """)
    conn.commit()
    conn.close()


init_db()

PAGE = """
<!doctype html>
<html>
<head>
<title>EverSoil CSV Test Tool</title>
<style>
  body { font-family: -apple-system, sans-serif; max-width: 900px; margin: 40px auto; padding: 0 20px; color: #1a1a1a; }
  h1 { font-size: 22px; }
  .note { background: #fff8e1; border: 1px solid #ffe082; padding: 12px 16px; border-radius: 8px; font-size: 14px; margin-bottom: 24px; }
  .card { border: 1px solid #e0e0e0; border-radius: 10px; padding: 20px; margin-bottom: 20px; }
  .card h2 { margin-top: 0; font-size: 17px; }
  input[type=file] { display: block; margin: 12px 0; }
  button { background: #166534; color: white; border: none; padding: 10px 18px; border-radius: 6px; font-size: 14px; cursor: pointer; }
  button:hover { background: #14532d; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 12px; }
  th, td { text-align: left; padding: 6px 10px; border-bottom: 1px solid #eee; }
  .match { color: #166534; font-weight: 500; }
  .mismatch { color: #b91c1c; font-weight: 500; }
  .col-found { display: inline-block; background: #f1f5f9; padding: 2px 8px; border-radius: 4px; margin: 2px; font-size: 12px; font-family: monospace; }
  .col-expected-missing { display: inline-block; background: #fee2e2; padding: 2px 8px; border-radius: 4px; margin: 2px; font-size: 12px; font-family: monospace; }
  .history { font-size: 13px; color: #555; }
</style>
</head>
<body>
  <h1>EverSoil CSV test tool (local sandbox)</h1>
  <div class="note">
    This is a local testing tool, not the real EverSoil API. It lets you upload a real lab CSV
    and see exactly what columns it contains, so we can confirm the import logic matches your
    lab's actual export format before building it into the real app.
  </div>

  <div class="card">
    <h2>Upload a CSV file</h2>
    <form method="post" action="/upload" enctype="multipart/form-data">
      <label>Which lab is this from?</label><br>
      <select name="lab_type" style="padding:6px; margin: 8px 0;">
        <option value="snaplands">Snaplands (soil test)</option>
        <option value="vanvliet">Van Vliet Lab (nutrient test)</option>
        <option value="unknown">Not sure / other</option>
      </select>
      <input type="file" name="file" accept=".csv" required>
      <button type="submit">Upload and inspect</button>
    </form>
  </div>

  {% if result %}
  <div class="card">
    <h2>Result: {{ result.filename }}</h2>
    <p><strong>{{ result.row_count }}</strong> rows found.</p>

    <p><strong>Columns in your file:</strong></p>
    {% for col in result.columns_found %}<span class="col-found">{{ col }}</span>{% endfor %}

    <p style="margin-top:16px;"><strong>Comparison to expected format ({{ result.lab_type }}):</strong></p>
    {% if result.missing_columns %}
      <p class="mismatch">⚠ Missing columns the real importer expects:</p>
      {% for col in result.missing_columns %}<span class="col-expected-missing">{{ col }}</span>{% endfor %}
      <p style="font-size:13px; color:#666; margin-top:8px;">This doesn't mean the file is wrong — it likely means the lab's real column names are different from what we guessed. We'll map the importer to whatever your lab actually uses.</p>
    {% else %}
      <p class="match">✓ All expected columns are present — this file would import cleanly.</p>
    {% endif %}

    <p style="margin-top:16px;"><strong>First 3 rows:</strong></p>
    <table>
      <tr>{% for col in result.columns_found %}<th>{{ col }}</th>{% endfor %}</tr>
      {% for row in result.preview_rows %}
      <tr>{% for col in result.columns_found %}<td>{{ row.get(col, '') }}</td>{% endfor %}</tr>
      {% endfor %}
    </table>
  </div>
  {% endif %}

  <div class="card">
    <h2>Upload history</h2>
    {% if history %}
    <table>
      <tr><th>File</th><th>Lab type</th><th>Rows</th><th>Uploaded</th></tr>
      {% for h in history %}
      <tr><td>{{ h[0] }}</td><td>{{ h[1] }}</td><td>{{ h[2] }}</td><td>{{ h[4] }}</td></tr>
      {% endfor %}
    </table>
    {% else %}
    <p class="history">No files uploaded yet.</p>
    {% endif %}
  </div>
</body>
</html>
"""


@app.route("/")
def index():
    conn = sqlite3.connect(DB_PATH)
    history = conn.execute(
        "SELECT filename, lab_type, row_count, file_hash, imported_at FROM imports ORDER BY id DESC LIMIT 10"
    ).fetchall()
    conn.close()
    return render_template_string(PAGE, result=None, history=history)


@app.route("/upload", methods=["POST"])
def upload():
    file = request.files.get("file")
    lab_type = request.form.get("lab_type", "unknown")

    if not file or not file.filename.endswith(".csv"):
        return "Please upload a .csv file. <a href='/'>Go back</a>"

    raw_bytes = file.read()
    file_hash = hashlib.sha256(raw_bytes).hexdigest()
    text = raw_bytes.decode("utf-8-sig", errors="replace")

    reader = csv.DictReader(io.StringIO(text))
    rows = list(reader)
    columns_found = reader.fieldnames or []

    expected = SNAPLANDS_EXPECTED if lab_type == "snaplands" else VANVLIET_EXPECTED if lab_type == "vanvliet" else []
    missing_columns = [c for c in expected if c not in columns_found] if expected else []

    conn = sqlite3.connect(DB_PATH)
    conn.execute(
        "INSERT INTO imports (filename, lab_type, row_count, file_hash, imported_at, columns_found) VALUES (?, ?, ?, ?, ?, ?)",
        (file.filename, lab_type, len(rows), file_hash, datetime.now().isoformat(), ", ".join(columns_found)),
    )
    conn.commit()
    history = conn.execute(
        "SELECT filename, lab_type, row_count, file_hash, imported_at FROM imports ORDER BY id DESC LIMIT 10"
    ).fetchall()
    conn.close()

    result = {
        "filename": file.filename,
        "row_count": len(rows),
        "columns_found": columns_found,
        "missing_columns": missing_columns,
        "preview_rows": rows[:3],
        "lab_type": lab_type,
    }
    return render_template_string(PAGE, result=result, history=history)


if __name__ == "__main__":
    print("\n  EverSoil CSV test tool running.")
    print("  Open this in your browser: http://localhost:5050\n")
    app.run(host="127.0.0.1", port=5050, debug=False)
