#!/usr/bin/env python3
"""
Merge all batch response files into response_library.csv.
"""

import argparse
import csv
import json
import sys
from pathlib import Path


def merge_respond(results_dir: str, output_file: str) -> dict:
    results_path = Path(results_dir)
    if not results_path.exists():
        return {"success": False, "error": f"Results directory does not exist: {results_dir}"}

    result_files = sorted(results_path.glob("batch_*_responses.csv"))
    if not result_files:
        return {"success": False, "error": f"No response-result files found in {results_dir}"}

    all_rows = []
    headers = None
    errors = []

    for f in result_files:
        try:
            with open(f, "r", encoding="utf-8-sig") as fp:
                reader = csv.DictReader(fp)
                if headers is None:
                    headers = reader.fieldnames or []
                rows = list(reader)
                all_rows.extend(rows)
        except Exception as e:
            errors.append(f"Failed to read {f.name}: {e}")

    if not all_rows:
        return {"success": False, "error": "Failed to read all files", "details": errors}

    output_path = Path(output_file)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    with open(output_file, "w", encoding="utf-8-sig", newline="") as fp:
        writer = csv.DictWriter(fp, fieldnames=headers)
        writer.writeheader()
        writer.writerows(all_rows)

    return {
        "success": True,
        "total_rows": len(all_rows),
        "batch_count": len(result_files),
        "columns": headers,
        "errors": errors,
    }


def main():
    parser = argparse.ArgumentParser(description="Merge VOC user-response wording results")
    parser.add_argument("--results-dir", required=True, help="directory containing the batch response files")
    parser.add_argument("--output", required=True, help="output file path for the merged result")
    args = parser.parse_args()

    result = merge_respond(args.results_dir, args.output)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    sys.exit(0 if result["success"] else 1)


if __name__ == "__main__":
    main()
