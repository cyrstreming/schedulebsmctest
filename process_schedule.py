#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Парсер Excel-расписания в JSON для Telegram Mini App."""

from __future__ import annotations

import json
import re
import sys
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any, Iterable

import openpyxl
import pandas as pd
from openpyxl.worksheet.worksheet import Worksheet

SCRIPT_DIR = Path(__file__).resolve().parent
THEORY_DIR = SCRIPT_DIR / "theory"
PRACTICE_DIR = SCRIPT_DIR / "practice"
THEORY_JSON = SCRIPT_DIR / "schedule_theory.json"
PRACTICE_JSON = SCRIPT_DIR / "schedule_practice.json"

WEEKDAY_INDEX = {
    "понедельник": 0,
    "вторник": 1,
    "среда": 2,
    "четверг": 3,
    "пятница": 4,
    "суббота": 5,
    "воскресенье": 6,
}

WEEKDAY_CANON = {
    0: "Понедельник",
    1: "Вторник",
    2: "Среда",
    3: "Четверг",
    4: "Пятница",
    5: "Суббота",
    6: "Воскресенье",
}

ROMAN_PAIRS = {
    "I": 1,
    "II": 2,
    "III": 3,
    "IV": 4,
    "V": 5,
    "VI": 6,
    "VII": 7,
    "VIII": 8,
}

HEADER_SKIP = {
    "день",
    "пары",
    "время",
    "ауд",
    "ауд.",
    "аудитория",
    "учебные предметы",
    "предметы",
}

GROUP_RE = re.compile(r"([А-ЯA-ZЁ]{2,8}-?\d{1,3}[А-ЯA-Zа-яa-zё]*)")
FIO_RE = re.compile(
    r"([А-ЯЁ][а-яё]+(?:-[А-ЯЁ][а-яё]+)?(?:\s+[А-ЯЁ][а-яё]+)?\s+[А-ЯЁ]\.\s*[А-ЯЁ]\.?)"
)
SUBGROUP_RE = re.compile(
    r"(\d+)\s*(?:п\s*/\s*гр|п/гр|п\\гр|пгр|пг)\.?",
    re.IGNORECASE,
)
SHIFT_RE = re.compile(r"(\d+)\s*см\.?", re.IGNORECASE)
WEEKS_BLOCK_RE = re.compile(
    r"(?P<weeks>\d[\d\s,.\-–—]*)\s*нед\.?\s*",
    re.IGNORECASE,
)
DATE_HEADER_RE = re.compile(
    r"(понедельник|вторник|среда|четверг|пятница|суббота|воскресенье)"
    r"\s+(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?",
    re.IGNORECASE,
)
SEMESTER_START_RE = re.compile(
    r"начало\s+семестра\s*[:\-]?\s*(\d{1,2})[./](\d{1,2})[./](\d{2,4})",
    re.IGNORECASE,
)
ACADEMIC_YEAR_RE = re.compile(r"(20\d{2})\s*/\s*(20\d{2})")
TIME_RE = re.compile(r"(\d{1,2})[.:](\d{2})")
DIGITS_RE = re.compile(r"\d+")


def warn(message: str) -> None:
    print(f"Предупреждение: {message}")


def cell_to_str(value: Any) -> str:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return ""
    if isinstance(value, datetime):
        return value.strftime("%d.%m.%Y")
    if isinstance(value, date):
        return value.strftime("%d.%m.%Y")
    text = str(value).replace("\xa0", " ").strip()
    if text.lower() in {"none", "nan"}:
        return ""
    return text


def is_empty(value: Any) -> bool:
    return cell_to_str(value) == ""


def digits_only(value: str, default: str = "") -> str:
    match = DIGITS_RE.search(value or "")
    return match.group(0) if match else default


def parse_weeks(weeks_str: str) -> list[int]:
    """Превращает '1-9,11-19' в [1, 2, ..., 9, 11, ..., 19]."""
    if not weeks_str:
        return []
    cleaned = (
        str(weeks_str)
        .replace(" ", "")
        .replace("–", "-")
        .replace("—", "-")
        .replace(".", ",")
        .strip(" ,-")
    )
    result: list[int] = []
    for part in cleaned.split(","):
        if not part:
            continue
        try:
            if "-" in part:
                left, right = part.split("-", 1)
                start, end = int(left), int(right)
                if start > end:
                    start, end = end, start
                result.extend(range(start, end + 1))
            else:
                result.append(int(part))
        except ValueError:
            warn(f"Не удалось разобрать фрагмент недель '{part}' в '{weeks_str}'")
    return sorted(set(result))


def extract_teacher(text: str) -> tuple[str, str]:
    """Отделяет предмет от ФИО преподавателя (обычно в конце строки)."""
    raw = re.sub(r"[ \t]+", " ", (text or "").replace("\xa0", " ")).strip(" ,;")
    if not raw:
        return "", ""
    matches = list(FIO_RE.finditer(raw))
    if not matches:
        return raw.strip(" ,;"), ""
    match = matches[-1]
    teacher = re.sub(r"\s+", " ", match.group(1)).strip(" ,;")
    if teacher and not teacher.endswith("."):
        teacher += "."
    subject = (raw[: match.start()] + " " + raw[match.end() :]).strip(" ,;")
    subject = re.sub(r"\s+", " ", subject).strip(" ,;")
    return subject, teacher


def extract_subgroup(text: str, default: str = "all") -> tuple[str, str]:
    """Возвращает (очищенный текст, номер подгруппы или 'all')."""
    if not text:
        return "", default
    match = SUBGROUP_RE.search(text)
    if not match:
        return text, default
    subgroup = match.group(1)
    cleaned = (text[: match.start()] + " " + text[match.end() :]).strip(" ,;")
    return re.sub(r"\s+", " ", cleaned).strip(), subgroup


def split_subject_teacher(text: str) -> tuple[str, str]:
    """Для практики: сначала режет по переводам строк, затем ищет ФИО."""
    raw = (text or "").replace("\xa0", " ").strip()
    if not raw:
        return "", ""
    lines = [line.strip(" ,;") for line in re.split(r"[\n\r]+", raw) if line.strip()]
    if len(lines) >= 2 and FIO_RE.search(lines[-1]):
        subject = re.sub(r"\s+", " ", " ".join(lines[:-1])).strip(" ,;")
        teacher = re.sub(r"\s+", " ", lines[-1]).strip()
        return subject, teacher
    joined = re.sub(r"\s+", " ", " ".join(lines) if lines else raw)
    return extract_teacher(joined)


def normalize_time(value: Any) -> str:
    text = cell_to_str(value)
    if not text:
        return ""
    times = TIME_RE.findall(text.replace(",", "."))
    if len(times) >= 2:
        start_h, start_m = times[0]
        end_h, end_m = times[-1]
        return f"{int(start_h):02d}:{start_m} - {int(end_h):02d}:{end_m}"
    if len(times) == 1:
        hour, minute = times[0]
        return f"{int(hour):02d}:{minute}"
    return text


def parse_pair_number(value: Any) -> int | None:
    text = cell_to_str(value).upper().replace("ПАРА", "").strip()
    if not text:
        return None
    if text in ROMAN_PAIRS:
        return ROMAN_PAIRS[text]
    match = re.search(r"\d+", text)
    if match:
        return int(match.group(0))
    return None


def normalize_weekday(value: Any) -> str:
    text = cell_to_str(value).lower()
    text = re.sub(r"[^а-яё]", "", text)
    for name in WEEKDAY_INDEX:
        if text.startswith(name[:3]):
            return name
    return cell_to_str(value).lower()


def week1_monday(semester_start: date) -> date:
    return semester_start - timedelta(days=semester_start.weekday())


def lesson_date(semester_start: date, week_number: int, weekday_name: str) -> date | None:
    weekday = WEEKDAY_INDEX.get(normalize_weekday(weekday_name))
    if weekday is None or week_number < 1:
        return None
    return week1_monday(semester_start) + timedelta(days=(week_number - 1) * 7 + weekday)


def parse_year(year_str: str) -> int:
    year = int(year_str)
    if year < 100:
        year += 2000
    return year


def academic_date(day: int, month: int, years: tuple[int, int] | None) -> date:
    if years:
        year = years[0] if month >= 9 else years[1]
    else:
        year = date.today().year
        if month < 9 and date.today().month >= 9:
            year += 1
    return date(year, month, day)


def find_academic_years(texts: Iterable[str]) -> tuple[int, int] | None:
    for text in texts:
        match = ACADEMIC_YEAR_RE.search(text)
        if match:
            return int(match.group(1)), int(match.group(2))
    return None


def find_group_name(texts: Iterable[str], default: str = "") -> str:
    for text in texts:
        cleaned = cell_to_str(text)
        if not cleaned:
            continue
        lowered = cleaned.lower()
        if lowered in HEADER_SKIP:
            continue
        group_match = GROUP_RE.search(cleaned.replace(" ", ""))
        if group_match and "семестр" not in lowered:
            return group_match.group(1)
        labeled = re.search(r"группа\s+([А-ЯA-ZЁ0-9\-]+)", cleaned, re.IGNORECASE)
        if labeled:
            return labeled.group(1).strip()
    return default


def worksheet_to_grid(ws: Worksheet) -> list[list[Any]]:
    max_row = ws.max_row or 0
    max_col = ws.max_column or 0
    grid = [[None] * max_col for _ in range(max_row)]
    for row in ws.iter_rows(min_row=1, max_row=max_row, min_col=1, max_col=max_col):
        for cell in row:
            grid[cell.row - 1][cell.column - 1] = cell.value
    for merged in ws.merged_cells.ranges:
        value = ws.cell(merged.min_row, merged.min_col).value
        for row_idx in range(merged.min_row, merged.max_row + 1):
            for col_idx in range(merged.min_col, merged.max_col + 1):
                grid[row_idx - 1][col_idx - 1] = value
    return grid


def load_workbook_grids(path: Path) -> list[tuple[str, pd.DataFrame]]:
    workbook = openpyxl.load_workbook(path, data_only=True)
    sheets: list[tuple[str, pd.DataFrame]] = []
    for name in workbook.sheetnames:
        grid = worksheet_to_grid(workbook[name])
        if not grid:
            continue
        sheets.append((name, pd.DataFrame(grid)))
    return sheets


def list_xlsx(folder: Path) -> list[Path]:
    return sorted(folder.glob("*.xlsx"))


def parse_semester_start(df: pd.DataFrame, filename: str) -> date | None:
    for row_idx in range(len(df) - 1, max(-1, len(df) - 25), -1):
        try:
            row_text = " ".join(cell_to_str(value) for value in df.iloc[row_idx].tolist())
            match = SEMESTER_START_RE.search(row_text)
            if not match:
                continue
            day, month, year = int(match.group(1)), int(match.group(2)), parse_year(match.group(3))
            return date(year, month, day)
        except Exception as exc:
            warn(f"Не удалось распарсить строку {row_idx + 1} в файле {filename}: {exc}")
    return None


def parse_subject_blocks(text: str, filename: str, row_number: int) -> list[dict[str, Any]]:
    raw = cell_to_str(text)
    if not raw:
        return []
    matches = list(WEEKS_BLOCK_RE.finditer(raw))
    if not matches:
        warn(
            f"Не удалось распарсить строку {row_number} в файле {filename}: "
            "нет блоков с неделями"
        )
        subject, teacher = extract_teacher(raw)
        subject, subgroup = extract_subgroup(subject)
        if not subject:
            subject, subgroup = extract_subgroup(raw)
            subject, teacher = extract_teacher(subject)
        return [
            {
                "weeks": [],
                "subject": subject,
                "teacher": teacher,
                "subgroup": subgroup,
            }
        ]

    blocks: list[dict[str, Any]] = []
    for index, match in enumerate(matches):
        try:
            weeks = parse_weeks(match.group("weeks"))
            start = match.end()
            end = matches[index + 1].start() if index + 1 < len(matches) else len(raw)
            body = raw[start:end].strip(" ;\n\r")
            body, subgroup = extract_subgroup(body)
            subject, teacher = extract_teacher(body)
            if not subject and not teacher:
                continue
            blocks.append(
                {
                    "weeks": weeks,
                    "subject": subject,
                    "teacher": teacher,
                    "subgroup": subgroup,
                }
            )
        except Exception as exc:
            warn(
                f"Не удалось распарсить строку {row_number} в файле {filename}: {exc}"
            )
    return blocks


def process_theory_file(path: Path) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    try:
        sheets = load_workbook_grids(path)
    except Exception as exc:
        warn(f"Не удалось открыть файл {path.name}: {exc}")
        return records

    for sheet_name, df in sheets:
        if df.empty:
            continue
        header_row = 3 if len(df) > 3 else 0
        for candidate in range(min(8, len(df))):
            row_text = " ".join(cell_to_str(value) for value in df.iloc[candidate].tolist()).lower()
            if "день" in row_text and ("пар" in row_text or "время" in row_text):
                header_row = candidate
                break

        group = find_group_name(
            [cell_to_str(value) for value in df.iloc[header_row].tolist()]
            + [cell_to_str(value) for row in df.head(6).values for value in row]
        )
        semester_start = parse_semester_start(df, path.name)
        if semester_start is None:
            warn(
                f"В файле {path.name} (лист {sheet_name}) не найдена дата начала семестра, "
                "записи этого листа пропущены"
            )
            continue

        current_day = ""
        current_pair: int | None = None
        current_time = ""
        current_room = ""

        for row_idx in range(header_row + 1, len(df)):
            try:
                row = df.iloc[row_idx]
                col_a = cell_to_str(row.iloc[0] if len(row) > 0 else "")
                col_b = row.iloc[1] if len(row) > 1 else None
                col_c = row.iloc[2] if len(row) > 2 else None
                col_d = row.iloc[3] if len(row) > 3 else None
                col_e = row.iloc[4] if len(row) > 4 else None

                day_value = normalize_weekday(col_a)
                if day_value in WEEKDAY_INDEX:
                    current_day = day_value

                pair = parse_pair_number(col_b)
                if pair is not None:
                    current_pair = pair

                time_value = normalize_time(col_c)
                if time_value:
                    current_time = time_value

                room_value = cell_to_str(col_e)
                if room_value and not room_value.lower().startswith("ауд"):
                    current_room = room_value

                subject_text = cell_to_str(col_d)
                if not subject_text or not current_day or current_pair is None:
                    continue
                if subject_text.lower() in HEADER_SKIP or "учебные предметы" in subject_text.lower():
                    continue

                for block in parse_subject_blocks(subject_text, path.name, row_idx + 1):
                    weeks = block["weeks"] or [1]
                    for week_number in weeks:
                        try:
                            lesson = lesson_date(semester_start, week_number, current_day)
                            if lesson is None:
                                warn(
                                    f"Не удалось вычислить дату для недели {week_number} "
                                    f"в строке {row_idx + 1} файла {path.name}"
                                )
                                continue
                            if lesson < semester_start:
                                continue
                            records.append(
                                {
                                    "group": group,
                                    "date": lesson.isoformat(),
                                    "day": WEEKDAY_CANON[WEEKDAY_INDEX[current_day]],
                                    "pair": current_pair,
                                    "time": current_time,
                                    "room": current_room,
                                    "subject": block["subject"],
                                    "teacher": block["teacher"],
                                    "subgroup": block["subgroup"] or "all",
                                }
                            )
                        except Exception as exc:
                            warn(
                                f"Не удалось распарсить строку {row_idx + 1} в файле {path.name}: {exc}"
                            )
            except Exception as exc:
                warn(f"Не удалось распарсить строку {row_idx + 1} в файле {path.name}: {exc}")

    records.sort(key=lambda item: (item["date"], item["pair"], item["subgroup"], item["subject"]))
    return records


def find_date_headers(df: pd.DataFrame) -> list[dict[str, Any]]:
    headers: list[dict[str, Any]] = []
    seen: set[tuple[int, str, int, int]] = set()
    max_col = df.shape[1]
    for row_idx in range(len(df)):
        col_idx = 0
        while col_idx < max_col:
            try:
                text = cell_to_str(df.iat[row_idx, col_idx])
                match = DATE_HEADER_RE.search(text)
                if not match:
                    col_idx += 1
                    continue
                day_name = match.group(1).lower()
                start_col = col_idx
                while (
                    col_idx + 1 < max_col
                    and cell_to_str(df.iat[row_idx, col_idx + 1]) == text
                ):
                    col_idx += 1
                end_col = col_idx
                key = (row_idx, text, start_col, end_col)
                if key not in seen:
                    seen.add(key)
                    headers.append(
                        {
                            "row": row_idx,
                            "text": text,
                            "day": day_name,
                            "day_num": int(match.group(2)),
                            "month": int(match.group(3)),
                            "year": parse_year(match.group(4)) if match.group(4) else None,
                            "start_col": start_col,
                            "end_col": end_col,
                        }
                    )
            except Exception as exc:
                warn(f"Не удалось прочитать ячейку даты в строке {row_idx + 1}: {exc}")
            col_idx += 1
    headers.sort(key=lambda item: (item["row"], item["start_col"]))
    return headers


def shift_map_for_block(df: pd.DataFrame, header: dict[str, Any]) -> dict[int, str]:
    shift_row = header["row"] + 1
    mapping: dict[int, str] = {}
    last_shift = ""
    if shift_row >= len(df):
        return mapping
    for col_idx in range(header["start_col"], header["end_col"] + 1):
        try:
            text = cell_to_str(df.iat[shift_row, col_idx])
            match = SHIFT_RE.search(text)
            if match:
                last_shift = match.group(1)
            if last_shift:
                mapping[col_idx] = last_shift
        except Exception:
            continue
    if not mapping:
        width = header["end_col"] - header["start_col"] + 1
        for offset, col_idx in enumerate(range(header["start_col"], header["end_col"] + 1)):
            mapping[col_idx] = str((offset % 2) + 1 if width > 1 else 1)
    return mapping


def next_header_row(headers: list[dict[str, Any]], current: dict[str, Any], max_row: int) -> int:
    later = [item["row"] for item in headers if item["row"] > current["row"]]
    return min(later) if later else max_row


def process_practice_file(path: Path) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    try:
        sheets = load_workbook_grids(path)
    except Exception as exc:
        warn(f"Не удалось открыть файл {path.name}: {exc}")
        return records

    for sheet_name, df in sheets:
        if df.empty:
            continue
        top_texts = [cell_to_str(value) for row in df.head(6).values for value in row]
        group = find_group_name(top_texts)
        years = find_academic_years(top_texts)
        headers = find_date_headers(df)
        if not headers:
            warn(f"В файле {path.name} (лист {sheet_name}) не найдены блоки с датами")
            continue

        header_rows = {item["row"] for item in headers}

        for header in headers:
            try:
                if header["year"] is not None:
                    lesson = date(header["year"], header["month"], header["day_num"])
                else:
                    lesson = academic_date(header["day_num"], header["month"], years)
            except Exception as exc:
                warn(
                    f"Не удалось собрать дату '{header['text']}' в файле {path.name}: {exc}"
                )
                continue

            shifts = shift_map_for_block(df, header)
            data_start = header["row"] + 2
            data_end = next_header_row(headers, header, len(df))
            current_subgroup = "all"

            for row_idx in range(data_start, data_end):
                if row_idx in header_rows:
                    continue
                try:
                    subgroup_text = cell_to_str(df.iat[row_idx, 0]) if df.shape[1] else ""
                    if SHIFT_RE.search(subgroup_text) and not SUBGROUP_RE.search(subgroup_text):
                        continue
                    if DATE_HEADER_RE.search(subgroup_text):
                        continue
                    extracted = digits_only(subgroup_text)
                    if SUBGROUP_RE.search(subgroup_text) and extracted:
                        current_subgroup = extracted
                    elif extracted and re.search(r"пг|подгрупп", subgroup_text, re.IGNORECASE):
                        current_subgroup = extracted

                    for col_idx in range(header["start_col"], header["end_col"] + 1):
                        try:
                            value = df.iat[row_idx, col_idx]
                            if is_empty(value):
                                continue
                            text = cell_to_str(value)
                            if DATE_HEADER_RE.search(text) or SHIFT_RE.fullmatch(text.replace(" ", "")):
                                continue
                            if SUBGROUP_RE.fullmatch(text.replace(" ", "")):
                                continue
                            subject, teacher = split_subject_teacher(text)
                            if not subject and not teacher:
                                continue
                            shift = digits_only(shifts.get(col_idx, ""), default="1")
                            subgroup = current_subgroup if current_subgroup else "all"
                            if not subgroup_text and not SUBGROUP_RE.search(
                                cell_to_str(df.iat[row_idx, 0]) if df.shape[1] else ""
                            ):
                                if current_subgroup == "all":
                                    subgroup = "all"
                            records.append(
                                {
                                    "group": group,
                                    "date": lesson.isoformat(),
                                    "day": header["day"],
                                    "subgroup": subgroup,
                                    "shift": shift,
                                    "subject": subject,
                                    "teacher": teacher,
                                }
                            )
                        except Exception as exc:
                            warn(
                                f"Не удалось распарсить ячейку ({row_idx + 1}, {col_idx + 1}) "
                                f"в файле {path.name}: {exc}"
                            )
                except Exception as exc:
                    warn(f"Не удалось распарсить строку {row_idx + 1} в файле {path.name}: {exc}")

    unique: list[dict[str, Any]] = []
    seen_records: set[tuple] = set()
    for item in records:
        key = tuple(item.get(field, "") for field in (
            "group", "date", "day", "subgroup", "shift", "subject", "teacher"
        ))
        if key in seen_records:
            continue
        seen_records.add(key)
        unique.append(item)
    unique.sort(key=lambda item: (item["date"], item["shift"], item["subgroup"], item["subject"]))
    return unique


def save_json(path: Path, data: list[dict[str, Any]]) -> bool:
    try:
        path.write_text(
            json.dumps(data, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        return True
    except Exception as exc:
        print(f"Ошибка записи {path.name}: {exc}")
        return False


def process_theory() -> tuple[int, bool, int]:
    files = list_xlsx(THEORY_DIR)
    all_records: list[dict[str, Any]] = []
    processed = 0
    for path in files:
        try:
            all_records.extend(process_theory_file(path))
            processed += 1
            print(f"theory: обработан {path.name}")
        except Exception as exc:
            warn(f"Файл {path.name} в папке theory пропущен: {exc}")
    created = save_json(THEORY_JSON, all_records)
    return processed, created, len(all_records)


def process_practice() -> tuple[int, bool, int]:
    files = list_xlsx(PRACTICE_DIR)
    all_records: list[dict[str, Any]] = []
    processed = 0
    for path in files:
        try:
            all_records.extend(process_practice_file(path))
            processed += 1
            print(f"practice: обработан {path.name}")
        except Exception as exc:
            warn(f"Файл {path.name} в папке practice пропущен: {exc}")
    created = save_json(PRACTICE_JSON, all_records)
    return processed, created, len(all_records)


def main() -> int:
    missing = [name for name, path in (("theory", THEORY_DIR), ("practice", PRACTICE_DIR)) if not path.is_dir()]
    theory_processed = practice_processed = 0
    theory_ok = practice_ok = False
    theory_count = practice_count = 0

    if "theory" not in missing:
        theory_processed, theory_ok, theory_count = process_theory()
    if "practice" not in missing:
        practice_processed, practice_ok, practice_count = process_practice()

    print("\n=== Итог ===")
    print(f"theory: файлов обработано {theory_processed}, записей {theory_count}, "
          f"schedule_theory.json {'создан' if theory_ok else 'не создан'}")
    print(f"practice: файлов обработано {practice_processed}, записей {practice_count}, "
          f"schedule_practice.json {'создан' if practice_ok else 'не создан'}")

    if missing:
        print("\nОшибка: не найдены обязательные папки рядом со скриптом:")
        for name in missing:
            print(f"  - {SCRIPT_DIR / name}")
        print("Создайте папки theory и practice и положите в них .xlsx файлы.")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
