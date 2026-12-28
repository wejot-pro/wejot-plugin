#!/usr/bin/env python3
"""
Validate a worker batch_result.csv output against the analysis plan.
Uses the standard-library csv module; pandas is not required.
"""

import argparse
import csv
import json
import sys


def read_csv_dict(filename):
    """Read CSV rows as dictionaries and return the column names."""
    with open(filename, "r", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        rows = list(reader)
    return rows, reader.fieldnames or []


def validate_batch(input_file: str, output_file: str, plan_file: str) -> tuple[bool, list[str]]:
    """Validate the output quality of one batch."""
    errors = []

    try:
        input_rows, input_cols = read_csv_dict(input_file)
    except Exception as e:
        return False, [f"Cannot read input file: {e}"]

    try:
        output_rows, output_cols = read_csv_dict(output_file)
    except Exception as e:
        return False, [f"Cannot read output file: {e}"]

    try:
        plan_rows, _ = read_csv_dict(plan_file)
    except Exception as e:
        return False, [f"Cannot read the analysis plan: {e}"]

    # 1. Row count
    if len(input_rows) != len(output_rows):
        errors.append(
            f"Row count mismatch: input {len(input_rows)} rows != output {len(output_rows)} rows"
        )

    # 2. Original columns retained
    for col in input_cols:
        if col not in output_cols:
            errors.append(f"original column '{col}' was removed from the output")

    # 3. ID column consistency
    if "id" in input_cols and "id" in output_cols:
        input_ids = [r.get("id") for r in input_rows]
        output_ids = [r.get("id") for r in output_rows]
        if input_ids != output_ids:
            errors.append("ID column mismatch (order or content changed)")

    # 4. Analysis columns present and nonempty
    for dim in plan_rows:
        col = dim.get("dimension_name", "").strip()
        if not col:
            continue
        if col not in output_cols:
            errors.append(f"missing analysis column '{col}'")
            continue

        null_count = sum(1 for r in output_rows if not r.get(col, "").strip())
        if null_count > 0:
            errors.append(f"Column '{col}' has {null_count} empty value(s)")

    # 5. Data types and ranges
    for dim in plan_rows:
        col = dim.get("dimension_name", "").strip()
        if not col or col not in output_cols:
            continue

        dim_type = dim.get("dimension_type", "").strip()
        options = dim.get("options_or_range", "")

        if dim_type == "enum":
            valid_values = set(str(v).strip() for v in str(options).split("|") if v.strip())
            if not valid_values:
                continue

            actual_values = set(str(r.get(col, "")).strip() for r in output_rows if str(r.get(col, "")).strip())
            invalid = actual_values - valid_values
            if invalid:
                # Detect values joined with separators instead of one enum value.
                multivalue_hints = [v for v in invalid if "/" in v or "、" in v or "|" in v or "," in v]
                if multivalue_hints:
                    errors.append(
                        f"column '{col}' contains invalid value(s): {sorted(invalid)}."
                        f" Note: an enum type must select exactly one single value from the legal values; "
                        f"joining multiple values is forbidden. If the text covers multiple topics, choose "
                        f"only the most central/relevant one. Legal values: {sorted(valid_values)}"
                    )
                else:
                    errors.append(
                        f"Column '{col}' contains illegal value(s): {sorted(invalid)}; legal values: {sorted(valid_values)}"
                    )

        elif dim_type == "score":
            try:
                range_parts = str(options).split("-")
                if len(range_parts) == 2:
                    min_val = float(range_parts[0].strip())
                    max_val = float(range_parts[1].strip())
                    out_of_range = 0
                    for r in output_rows:
                        val = r.get(col, "").strip()
                        try:
                            fval = float(val)
                            if fval < min_val or fval > max_val:
                                out_of_range += 1
                        except (ValueError, TypeError):
                            out_of_range += 1
                    if out_of_range > 0:
                        errors.append(
                            f"column '{col}' has {out_of_range} row(s) out of range [{min_val}, {max_val}]"
                        )
                else:
                    errors.append(f"column '{col}' has a malformed range: '{options}'; expected 'min-max'")
            except (ValueError, TypeError) as e:
                errors.append(f"column '{col}' range parse failed: {e}")

        elif dim_type == "boolean":
            valid_bool = {"true", "false", "True", "False", "TRUE", "FALSE", "1", "0", "是", "否", "yes", "no", "Yes", "No", "YES", "NO"}
            actual_values = set(str(r.get(col, "")).strip() for r in output_rows if str(r.get(col, "")).strip())
            invalid = actual_values - valid_bool
            if invalid:
                errors.append(f"column '{col}' contains a non-boolean value: {sorted(invalid)}")

    return len(errors) == 0, errors


def main():
    parser = argparse.ArgumentParser(description="Batch analysis result acceptance")
    parser.add_argument("--input", required=True, help="Input batch CSV file path")
    parser.add_argument("--output", required=True, help="Output result CSV file path")
    parser.add_argument("--plan", required=True, help="Analysis plan CSV file path")
    args = parser.parse_args()

    ok, errors = validate_batch(args.input, args.output, args.plan)

    result = {
        "passed": ok,
        "errors": errors,
        "input_file": args.input,
        "output_file": args.output,
    }

    print(json.dumps(result, ensure_ascii=False, indent=2))
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
