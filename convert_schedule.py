#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Конвертер Excel-расписаний колледжа в schedule_theory.json и schedule_practice.json.

Зависимость: openpyxl. Читаются все листы каждой книги.
"""

from __future__ import annotations

import argparse
import json
import logging
import re
import sys
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any, Iterable

import openpyxl
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.worksheet import Worksheet


# ---------------------------------------------------------------------------
# Настройки
# ---------------------------------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent
THEORY_DIR = BASE_DIR / "theory"
PRACTICE_DIR = BASE_DIR / "practice"
THEORY_JSON = BASE_DIR / "schedule_theory.json"
PRACTICE_JSON = BASE_DIR / "schedule_practice.json"
WARNINGS_LOG = BASE_DIR / "convert_warnings.log"

# Если в книге нет строки «Нач… семестра: дд.мм.гггг».
DEFAULT_START_DATE = date(2026, 9, 1)

# Неделя N начинается в тот же день недели, что и дата начала семестра.
# Формула: START + 7*(N-1) + ((target_weekday - START.weekday()) % 7)
# Для 01.09.2026 (вторник) понедельник 1-й недели — 07.09.2026.
WEEK_MODEL = "anchor"

# Точное совпадение уже нормализованной строки -> замена.
SUBJECT_ALIASES: dict[str, str] = {}
TEACHER_ALIASES: dict[str, str] = {}

# Кладёт исходный текст неоднозначной ячейки в поле raw.
DEBUG_RAW = False

WEEKDAY_CANON = {
    0: "Понедельник",
    1: "Вторник",
    2: "Среда",
    3: "Четверг",
    4: "Пятница",
    5: "Суббота",
    6: "Воскресенье",
}

WEEKDAY_STEMS = (
    ("понедел", 0),
    ("вторник", 1),
    ("сред", 2),
    ("четвер", 3),
    ("пятниц", 4),
    ("суббот", 5),
    ("воскресен", 6),
)

ROMAN_PAIRS = (
    ("VIII", 8),
    ("VII", 7),
    ("VI", 6),
    ("IV", 4),
    ("IX", 9),
    ("V", 5),
    ("III", 3),
    ("II", 2),
    ("I", 1),
)

GROUP_RE = re.compile(
    r"([A-ZА-ЯЁ]{1,8})\s*[-–—]?\s*(\d{1,3})",
    re.IGNORECASE,
)
GROUP_AFTER_WORD_RE = re.compile(
    r"групп[аы]\s+([A-ZА-ЯЁ]{1,8}\s*[-–—]?\s*\d{1,3})",
    re.IGNORECASE,
)
CABINET_RE = re.compile(r"каб\.?\s*№?\s*(\d+)", re.IGNORECASE)
START_DATE_RE = re.compile(
    r"Нач\S*\s+семестр\S*\s*:?\s*(\d{1,2})\.(\d{1,2})\.(\d{4})",
    re.IGNORECASE,
)
ENTRY_RE = re.compile(
    r"(?<![\w.])(?:"
    r"\d{1,2}(?:\s*[,–—\-]\s*\d{1,2})*\s*нед(?:\.|(?![A-Za-zА-Яа-яЁё]))"
    r"|"
    r"\d{1,2}(?:\s*[,–—\-]\s*\d{1,2})+"
    r")",
    re.IGNORECASE,
)
TEACHER_RE = re.compile(
    r"[А-ЯЁ][а-яё]{2,}(?:\s*-\s*[А-ЯЁ][а-яё]+)?\s+[А-ЯЁ]\.\s*[А-ЯЁ]\.?"
)
TEACHER_PARTS_RE = re.compile(
    r"([А-ЯЁ][а-яё]{2,}(?:\s*-\s*[А-ЯЁ][а-яё]+)?)\s+([А-ЯЁ])\.\s*([А-ЯЁ])"
)
SUBGROUP_RE = re.compile(
    r"\(\s*(\d+)\s*п\s*(?:[/\\—–\-]\s*)?(?:дгр|гр|г)\.?\s*\)"
    r"|"
    r"(?<![А-Яа-яA-Za-zЁё])(\d+)\s*п\s*(?:[/\\—–\-]\s*)?(?:дгр|гр|г)\.?",
    re.IGNORECASE,
)
HOUR_RE = re.compile(
    r"\(\s*(\d+)\s*(?:[-–—]\s*)?(?:й|ый|ой|ий)?\s*час[а-я]*\s*\)\.?"
    r"|"
    r"(?<![\w])(\d+)\s*(?:[-–—]\s*)?(?:й|ый|ой|ий)\s*час[а-я]*\.?",
    re.IGNORECASE,
)
TIME_TOKEN_RE = re.compile(r"\d{1,2}\s*[:.]\s*\d{2}")
TRAILING_TIME_RE = re.compile(
    r"\s*\(\s*\d{1,2}\s*[.:]\s*\d{2}\s*[-–—]\s*\d{1,2}\s*[.:]\s*\d{2}\s*\)\s*$"
)
PRACTICE_DATE_RE = re.compile(
    r"((?:понедел|вторник|сред|четвер|пятниц|суббот|воскресен)[а-яё]*)"
    r"\s*(\d{1,2})\.(\d{1,2})"
    r"(?:[^\d]{0,24}(\d+)\s*нед\.?)?",
    re.IGNORECASE,
)
DDMM_RE = re.compile(r"(\d{1,2})\.(\d{1,2})")
LABEL_SHIFT_RE = re.compile(r"(\d+)\s*см\.?$", re.IGNORECASE)
LABEL_SUB_RE = re.compile(
    r"(\d+)\s*п\s*(?:[/\\—–\-]?\s*)?(?:дгр|гр|г)\.?$",
    re.IGNORECASE,
)

LOGGER = logging.getLogger("convert_schedule")


class Stats:
    def __init__(self) -> None:
        self.files_theory = 0
        self.files_practice = 0
        self.sheets_theory = 0
        self.sheets_practice = 0
        self.skipped = 0
        self.warnings = 0
        self.week_checked = 0
        self.week_mismatch = 0


STATS = Stats()


def reset_stats() -> None:
    global STATS
    STATS = Stats()


# ---------------------------------------------------------------------------
# Лог
# ---------------------------------------------------------------------------

def setup_logging(to_file: bool) -> None:
    LOGGER.handlers.clear()
    LOGGER.setLevel(logging.WARNING)
    LOGGER.propagate = False
    formatter = logging.Formatter("%(message)s")
    stream = logging.StreamHandler(sys.stdout)
    stream.setFormatter(formatter)
    LOGGER.addHandler(stream)
    if to_file:
        WARNINGS_LOG.write_text("", encoding="utf-8")
        file_handler = logging.FileHandler(WARNINGS_LOG, encoding="utf-8")
        file_handler.setFormatter(formatter)
        LOGGER.addHandler(file_handler)


def warn(file: str, sheet: str, cell: str, reason: str) -> None:
    STATS.warnings += 1
    LOGGER.warning("[WARN] %s | %s | %s | %s", file or "-", sheet or "-", cell or "-", reason)


def coord(row: int, col: int) -> str:
    return f"{get_column_letter(col)}{row}"


# ---------------------------------------------------------------------------
# Ячейки и объединённые диапазоны
# ---------------------------------------------------------------------------

class SheetView:
    """Значение объединённой ячейки читается из левого верхнего угла."""

    def __init__(self, ws: Worksheet) -> None:
        self.ws = ws
        self.max_row = ws.max_row or 1
        self.max_col = ws.max_column or 1
        self.merges: dict[tuple[int, int], tuple[int, int, int, int]] = {}
        for merged in ws.merged_cells.ranges:
            box = (merged.min_row, merged.min_col, merged.max_row, merged.max_col)
            for row in range(merged.min_row, merged.max_row + 1):
                for col in range(merged.min_col, merged.max_col + 1):
                    self.merges[(row, col)] = box

    def raw(self, row: int, col: int) -> Any:
        if row < 1 or col < 1 or row > self.max_row or col > self.max_col:
            return None
        return self.ws.cell(row, col).value

    def box(self, row: int, col: int) -> tuple[int, int, int, int] | None:
        return self.merges.get((row, col))

    def value(self, row: int, col: int) -> Any:
        box = self.merges.get((row, col))
        if box:
            row, col = box[0], box[1]
        return self.raw(row, col)

    def anchor(self, row: int, col: int) -> tuple[int, int]:
        box = self.merges.get((row, col))
        if box:
            return box[0], box[1]
        return row, col


def cell_str(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, float):
        if value.is_integer():
            return str(int(value))
        return f"{value:.2f}"
    if isinstance(value, int) and not isinstance(value, bool):
        return str(value)
    if isinstance(value, datetime):
        return value.strftime("%d.%m.%Y")
    if isinstance(value, date):
        return value.strftime("%d.%m.%Y")
    return str(value).replace("\xa0", " ").replace("\u200b", "")


def tidy_spaces(text: str) -> str:
    text = text.replace("\xa0", " ").replace("\n", " ").replace("\r", " ")
    text = re.sub(r"[ \t]+", " ", text)
    return text.strip()


# ---------------------------------------------------------------------------
# Нормализация
# ---------------------------------------------------------------------------

def normalize_group(text: Any) -> str | None:
    raw = cell_str(text)
    if not raw:
        return None
    match = GROUP_RE.search(raw)
    if not match:
        return None
    letters = match.group(1).upper().replace("Ё", "Ё")
    number = str(int(match.group(2)))
    return f"{letters}-{number}"


def canonical_day(text: Any) -> tuple[str, int] | None:
    raw = cell_str(text).strip().lower().replace("ё", "е")
    raw = re.sub(r"\s+", "", raw)
    if not raw:
        return None
    for stem, index in WEEKDAY_STEMS:
        if raw.startswith(stem):
            return WEEKDAY_CANON[index], index
    return None


def parse_pair(value: Any) -> int | None:
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, float) and value.is_integer():
        number = int(value)
        return number if 1 <= number <= 8 else None
    if isinstance(value, int):
        return value if 1 <= value <= 8 else None
    text = cell_str(value).strip().upper().replace("І", "I").replace("Х", "X")
    text = re.sub(r"\s+", "", text).rstrip(".")
    if re.fullmatch(r"\d+(?:\.0+)?", text):
        number = int(float(text))
        return number if 1 <= number <= 8 else None
    for roman, number in ROMAN_PAIRS:
        if text == roman:
            return number
    return None


def normalize_time(value: Any) -> str | None:
    text = cell_str(value).strip()
    if not text:
        return None
    source = text.replace("\n", " ").replace("\\", "/").replace("/", ".")
    found = re.findall(r"(\d{1,2})\s*[.:]\s*(\d{2})", source)
    if len(found) >= 2:
        start_h, start_m = found[0]
        end_h, end_m = found[-1]
        try:
            return f"{int(start_h):02d}:{start_m}-{int(end_h):02d}:{end_m}"
        except ValueError:
            pass
    if len(found) == 1:
        hour, minute = found[0]
        try:
            return f"{int(hour):02d}:{minute}"
        except ValueError:
            pass
    collapsed = tidy_spaces(text)
    return collapsed or None


def normalize_room(value: Any) -> str | None:
    if value is None or value == "":
        return None
    if isinstance(value, float) and value.is_integer():
        text = str(int(value))
    elif isinstance(value, int) and not isinstance(value, bool):
        text = str(value)
    else:
        text = cell_str(value)
    text = text.replace("\\", "/").replace("\n", " ").replace("\r", " ")
    text = re.sub(r"[сcСC]\s*/\s*[зЗ3]", "с/з", text, flags=re.IGNORECASE)
    parts = re.split(r"[\s,;]+", text.strip())
    tokens: list[str] = []
    for part in parts:
        if not part:
            continue
        if re.fullmatch(r"\d+\.0+", part):
            tokens.append(str(int(float(part))))
            continue
        if re.fullmatch(r"\d+", part):
            tokens.append(str(int(part)))
            continue
        if part.lower().rstrip(".") == "с/з":
            tokens.append("с/з")
            continue
        cleaned = part.strip(" .")
        if cleaned:
            tokens.append(cleaned)
    if not tokens:
        return None
    return ", ".join(tokens)


def apply_subject_alias(subject: str) -> str:
    return SUBJECT_ALIASES.get(subject, subject)


def canon_teacher_name(raw: str) -> str:
    match = TEACHER_PARTS_RE.search(raw)
    if not match:
        cleaned = tidy_spaces(raw)
        return TEACHER_ALIASES.get(cleaned, cleaned)
    surname, first, second = match.group(1), match.group(2), match.group(3)
    surname = re.sub(r"\s*-\s*", "-", surname)
    surname = TEACHER_ALIASES.get(surname, surname)
    full = f"{surname} {first}.{second}."
    return TEACHER_ALIASES.get(full, full)


def normalize_practice_teacher(value: Any) -> str | None:
    text = tidy_spaces(cell_str(value))
    if not text or text in {"-", "—", "–", "."}:
        return None
    text = TEACHER_ALIASES.get(text, text)
    found = list(TEACHER_RE.finditer(text))
    if not found:
        return text
    names = [canon_teacher_name(item.group(0)) for item in found]
    if len(names) == 1 and found[0].group(0).strip() == text.strip(" ."):
        return names[0]
    if len(names) >= 1 and sum(len(item.group(0)) for item in found) >= len(re.sub(r"[\s./]+", "", text)) - 2:
        joiner = "/" if "/" in text else ", "
        return joiner.join(names)
    return text


def classify_label(value: Any) -> tuple[str, int] | None:
    text = tidy_spaces(cell_str(value)).lower()
    if not text:
        return None
    shift = LABEL_SHIFT_RE.fullmatch(text)
    if shift:
        return ("shift", int(shift.group(1)))
    subgroup = LABEL_SUB_RE.fullmatch(text)
    if subgroup:
        return ("subgroup", int(subgroup.group(1)))
    compact = text.replace(" ", "")
    shift = re.fullmatch(r"(\d+)см\.?", compact)
    if shift:
        return ("shift", int(shift.group(1)))
    subgroup = re.fullmatch(r"(\d+)п(?:[/\\—–\-])?(?:дгр|гр|г)\.?", compact)
    if subgroup:
        return ("subgroup", int(subgroup.group(1)))
    return None


def format_shift(number: int) -> str:
    return f"{number} см"


def format_subgroup(number: int) -> str:
    return f"{number} п/гр"


# ---------------------------------------------------------------------------
# Недели и даты
# ---------------------------------------------------------------------------

def shift_within_week(start: date, weekday: int, model: str = WEEK_MODEL) -> int:
    if model == "anchor":
        return (weekday - start.weekday()) % 7
    raise ValueError(f"неизвестная модель недель: {model}")


def week_to_date(start: date, week: int, weekday: int, model: str = WEEK_MODEL) -> date:
    """Дата занятия: неделя week (с 1), день weekday (пн=0)."""
    return start + timedelta(days=7 * (week - 1) + shift_within_week(start, weekday, model))


def date_to_week(start: date, moment: date, model: str = WEEK_MODEL) -> int:
    offset = shift_within_week(start, moment.weekday(), model)
    week_start = moment - timedelta(days=offset)
    return (week_start - start).days // 7 + 1


def parse_weeks(token: str) -> list[int]:
    """'1-9,11-19' или '1 ,4-18' -> список номеров недель."""
    raw = token.lower().split("нед", 1)[0]
    raw = raw.replace("–", "-").replace("—", "-")
    raw = re.sub(r"\s+", "", raw).strip(".,;")
    if not raw:
        return []
    numbers: list[int] = []
    for part in raw.split(","):
        if not part:
            continue
        try:
            if "-" in part:
                left, right = part.split("-", 1)
                start_n, end_n = int(left), int(right)
                if start_n > end_n:
                    start_n, end_n = end_n, start_n
                if end_n - start_n > 40:
                    continue
                numbers.extend(range(start_n, end_n + 1))
            else:
                numbers.append(int(part))
        except ValueError:
            continue
    result: list[int] = []
    seen: set[int] = set()
    for number in numbers:
        if 1 <= number <= 30 and number not in seen:
            seen.add(number)
            result.append(number)
    return result


def find_start_date(workbook: openpyxl.Workbook) -> date | None:
    for ws in workbook.worksheets:
        for row in ws.iter_rows():
            for cell in row:
                if not isinstance(cell.value, str):
                    continue
                match = START_DATE_RE.search(cell.value)
                if not match:
                    continue
                day_n, month, year = (int(match.group(1)), int(match.group(2)), int(match.group(3)))
                try:
                    return date(year, month, day_n)
                except ValueError:
                    continue
    return None


def year_for_month(month: int, start: date) -> int:
    if month >= 8:
        return start.year
    return start.year + 1


def parse_practice_header_date(text: str, start: date) -> tuple[date, int | None, int | None] | None:
    """Возвращает (дата, номер недели из шапки или None, weekday шапки или None)."""
    match = PRACTICE_DATE_RE.search(text)
    if not match:
        return None
    stem = match.group(1).lower().replace("ё", "е")
    day_n = int(match.group(2))
    month = int(match.group(3))
    week_no = int(match.group(4)) if match.group(4) else None
    weekday = None
    for known, index in WEEKDAY_STEMS:
        if stem.startswith(known):
            weekday = index
            break
    try:
        moment = date(year_for_month(month, start), month, day_n)
    except ValueError:
        return None
    return moment, week_no, weekday


def parse_ddmm(value: Any, start: date) -> date | None:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    text = cell_str(value).strip()
    match = re.fullmatch(r"(\d{1,2})\.(\d{1,2})", text)
    if not match:
        return None
    day_n, month = int(match.group(1)), int(match.group(2))
    if not (1 <= month <= 12 and 1 <= day_n <= 31):
        return None
    try:
        return date(year_for_month(month, start), month, day_n)
    except ValueError:
        return None


# ---------------------------------------------------------------------------
# Разбор текстовой ячейки теории
# ---------------------------------------------------------------------------

def _subgroup_number(match: re.Match[str]) -> int:
    return int(match.group(1) or match.group(2))


def _soft_teacher_gap(text: str, subject_words: set[str] | None = None) -> bool:
    cleaned = SUBGROUP_RE.sub(" ", text)
    if subject_words:
        cleaned = re.sub(
            r"[A-Za-zА-Яа-яЁё]{3,}",
            lambda match: " " if match.group(0).lower().replace("ё", "е") in subject_words else match.group(0),
            cleaned,
        )
    cleaned = re.sub(r"[\s/\\,;.+()\-–—]+", "", cleaned)
    return cleaned == ""


def _teacher_clusters(text: str) -> list[list[re.Match[str]]]:
    matches = list(TEACHER_RE.finditer(text))
    if not matches:
        return []
    prefix_words = {
        word.lower().replace("ё", "е")
        for word in re.findall(r"[A-Za-zА-Яа-яЁё]{3,}", text[: matches[0].start()])
    }
    clusters: list[list[re.Match[str]]] = [[matches[0]]]
    for previous, current in zip(matches, matches[1:]):
        if _soft_teacher_gap(text[previous.end() : current.start()], prefix_words):
            clusters[-1].append(current)
        else:
            clusters.append([current])
    return clusters


def _tidy_subject(text: str) -> str:
    text = text.replace("\xa0", " ")
    text = re.sub(r"_+", " ", text)
    text = re.sub(r"\s+", " ", text)
    text = re.sub(r"\(\s*\)", " ", text)
    text = re.sub(r"\s+([,.;)])", r"\1", text)
    text = re.sub(r"([(])\s+", r"\1", text)
    text = re.sub(r"(?:\s*[-–—/,;]\s*)+$", "", text)
    text = re.sub(r"^(?:\s*[-–—/,;]\s*)+", "", text)
    text = re.sub(r"\s+", " ", text).strip(" ,;")
    return apply_subject_alias(text)


def _cut_spans(text: str, spans: list[tuple[int, int]]) -> str:
    if not spans:
        return text
    spans = sorted(spans)
    chunks: list[str] = []
    cursor = 0
    for start, end in spans:
        if end <= cursor:
            continue
        start = max(start, cursor)
        chunks.append(text[cursor:start])
        cursor = end
    chunks.append(text[cursor:])
    return "".join(chunks)


def _join_teachers(text: str, matches: list[re.Match[str]]) -> str:
    names = [canon_teacher_name(item.group(0)) for item in matches]
    if len(names) == 1:
        return names[0]
    ordered = sorted(matches, key=lambda item: item.start())
    gap = text[ordered[0].end() : ordered[-1].start()]
    if "/" in gap:
        return "/".join(canon_teacher_name(item.group(0)) for item in ordered)
    return ", ".join(canon_teacher_name(item.group(0)) for item in ordered)


def _assign_teachers(
    text: str,
    teachers: list[re.Match[str]],
    subgroups: list[re.Match[str]],
) -> tuple[dict[int, list[re.Match[str]]], list[re.Match[str]]]:
    """Привязывает преподавателя к ближайшей подгруппе, если между ними нет другого текста."""
    assignment: dict[int, list[re.Match[str]]] = {index: [] for index in range(len(subgroups))}
    leftovers: list[re.Match[str]] = []
    for teacher in teachers:
        best: int | None = None
        best_rank: tuple[int, int] | None = None
        for index, subgroup in enumerate(subgroups):
            if teacher.end() <= subgroup.start():
                gap = text[teacher.end() : subgroup.start()]
                distance = subgroup.start() - teacher.end()
                rank = (distance, 0)
            elif subgroup.end() <= teacher.start():
                gap = text[subgroup.end() : teacher.start()]
                distance = teacher.start() - subgroup.end()
                rank = (distance, 1)
            else:
                continue
            if not _soft_teacher_gap(gap):
                continue
            if best_rank is None or rank < best_rank:
                best = index
                best_rank = rank
        if best is None:
            leftovers.append(teacher)
            continue
        if not assignment[best]:
            assignment[best].append(teacher)
            continue
        previous = assignment[best][-1]
        left, right = (previous, teacher) if previous.start() <= teacher.start() else (teacher, previous)
        if _soft_teacher_gap(text[left.end() : right.start()]):
            assignment[best].append(teacher)
        else:
            leftovers.append(teacher)
    return assignment, leftovers


def parse_entry(entry: str, had_ned: bool) -> dict[str, Any]:
    """Одна логическая запись внутри ячейки (ещё без разворота по датам)."""
    leading = ENTRY_RE.match(entry.lstrip())
    body = entry
    if leading and entry.lstrip().startswith(leading.group(0)):
        prefix_len = len(entry) - len(entry.lstrip()) + len(leading.group(0))
        body = entry[prefix_len:]
    weeks = parse_weeks(leading.group(0) if leading else entry)
    warnings: list[str] = []
    if not had_ned:
        warnings.append("список недель без слова «нед»")

    working = body
    trailing = TRAILING_TIME_RE.search(working)
    if trailing:
        working = working[: trailing.start()]
    ambiguous = False
    if TIME_TOKEN_RE.search(working):
        ambiguous = True
        warnings.append("внутри записи есть время, преподаватель не разбирался")
    clusters = _teacher_clusters(working)
    if len(clusters) > 1:
        ambiguous = True
        warnings.append("несколько преподавателей в разных частях записи")

    subgroup_matches = list(SUBGROUP_RE.finditer(working))
    subgroup_numbers = [_subgroup_number(item) for item in subgroup_matches]
    hours: list[str] = []
    hour_spans: list[tuple[int, int]] = []
    for hour in HOUR_RE.finditer(working):
        number = hour.group(1) or hour.group(2)
        hours.append(f"({number}-й час)")
        hour_spans.append(hour.span())

    def with_hours(subject: str) -> str:
        if hours:
            subject = _tidy_subject(f"{subject} {' '.join(hours)}")
        if subject in {"-", "—", "–"}:
            return ""
        return subject

    raw_entry = tidy_spaces(entry.replace("\n", " "))
    teachers = clusters[0] if len(clusters) == 1 else []
    can_split = not ambiguous and len(subgroup_matches) >= 2 and (teachers or len(subgroup_matches) >= 2)
    if can_split and (teachers or len(subgroup_matches) >= 2):
        assignment, leftovers = _assign_teachers(working, teachers, subgroup_matches)
        positions = [item.start() for item in teachers] + [item.start() for item in subgroup_matches]
        prefix = _tidy_subject(_cut_spans(working[: min(positions)], [
            span for span in hour_spans if span[0] < min(positions)
        ])) if positions else ""
        if leftovers or not prefix:
            ambiguous = True
            warnings.append("не удалось разложить подгруппы по преподавателям")
        else:
            splits = []
            for index, subgroup in enumerate(subgroup_matches):
                paired = assignment.get(index) or []
                teacher = _join_teachers(working, paired) if paired else None
                splits.append({"teacher": teacher, "subgroup": format_subgroup(subgroup_numbers[index])})
            return {
                "weeks": weeks,
                "subject": with_hours(prefix),
                "teacher": None,
                "subgroup": None,
                "splits": splits,
                "ambiguous": False,
                "raw": raw_entry,
                "warnings": warnings,
            }

    if ambiguous:
        subject = _tidy_subject(working if not trailing else body)
        only_one = subgroup_numbers[0] if len(set(subgroup_numbers)) == 1 and subgroup_numbers else None
        return {
            "weeks": weeks,
            "subject": subject,
            "teacher": None,
            "subgroup": format_subgroup(only_one) if only_one is not None else None,
            "ambiguous": True,
            "raw": raw_entry,
            "warnings": warnings,
        }

    spans: list[tuple[int, int]] = list(hour_spans)
    for item in subgroup_matches:
        spans.append(item.span())
    teacher: str | None = None
    if teachers:
        spans.append((teachers[0].start(), teachers[-1].end()))
        teacher = _join_teachers(working, teachers)

    subject = with_hours(_tidy_subject(_cut_spans(working, spans)))
    subgroup = None
    if len(set(subgroup_numbers)) == 1 and subgroup_numbers:
        subgroup = format_subgroup(subgroup_numbers[0])
    return {
        "weeks": weeks,
        "subject": subject,
        "teacher": teacher,
        "subgroup": subgroup,
        "ambiguous": False,
        "raw": raw_entry,
        "warnings": warnings,
    }


def split_entries(text: str) -> list[tuple[str, bool]]:
    """Режет ячейку по началу очередного списка недель. Возвращает (текст, было ли «нед»)."""
    if not text or not text.strip():
        return []
    matches = []
    for match in ENTRY_RE.finditer(text):
        token = match.group(0)
        weeks = parse_weeks(token)
        if not weeks:
            continue
        had_ned = "нед" in token.lower()
        if not had_ned and not re.search(r"[,–—\-]", token):
            continue
        matches.append(match)
    entries: list[tuple[str, bool]] = []
    for index, match in enumerate(matches):
        end = matches[index + 1].start() if index + 1 < len(matches) else len(text)
        chunk = text[match.start() : end].strip()
        if chunk:
            entries.append((chunk, "нед" in match.group(0).lower()))
    return entries


def parse_cell(text: Any) -> list[dict[str, Any]]:
    raw = cell_str(text)
    if not raw.strip():
        return []
    parsed: list[dict[str, Any]] = []
    for chunk, had_ned in split_entries(raw):
        item = parse_entry(chunk, had_ned)
        if not item["weeks"] or not item["subject"]:
            continue
        splits = item.get("splits") or [None]
        for index, split in enumerate(splits):
            record = dict(item)
            record.pop("splits", None)
            if index > 0:
                record["warnings"] = []
            else:
                record["warnings"] = list(item.get("warnings") or [])
            if split:
                record["teacher"] = split["teacher"]
                record["subgroup"] = split["subgroup"]
            parsed.append(record)
    return parsed


# ---------------------------------------------------------------------------
# Определение раскладки и группы
# ---------------------------------------------------------------------------

def _header_tokens(grid: SheetView, row: int) -> list[tuple[int, str]]:
    tokens: list[tuple[int, str]] = []
    for col in range(1, grid.max_col + 1):
        text = cell_str(grid.raw(row, col)).strip().lower().replace("ё", "е")
        if text:
            tokens.append((col, text))
    return tokens


def find_theory_header_row(grid: SheetView) -> int | None:
    limit = min(grid.max_row, 25)
    for row in range(1, limit + 1):
        texts = {text.strip(" .:;") for _, text in _header_tokens(grid, row)}
        has_day = any(text == "день" for text in texts)
        has_pair = any(text.startswith("пар") for text in texts)
        has_time = any(text.startswith("врем") for text in texts)
        if has_day and has_pair and has_time:
            return row
    return None


def find_named_column(grid: SheetView, row: int, predicate: Any) -> int | None:
    for col, text in _header_tokens(grid, row):
        if predicate(text.strip(" .:;")):
            return col
    return None


def looks_like_group_header(value: Any) -> str | None:
    text = cell_str(value).strip()
    if not text or len(text) > 40:
        return None
    lowered = text.lower()
    if "расписан" in lowered or "семестр" in lowered or "курс" in lowered:
        return None
    return normalize_group(text)


def sheet_is_elective(ws: Worksheet, grid: SheetView, header_row: int, sub_row: int) -> bool:
    name = ws.title.strip().lower().replace("ё", "е")
    if "факультатив" in name or re.search(r"(^|[^а-я])фак($|[^а-я])", name):
        return True
    for row in (header_row, sub_row):
        for col in range(1, grid.max_col + 1):
            text = cell_str(grid.raw(row, col)).strip().lower().replace("ё", "е")
            if "факультатив" in text and len(text) < 40:
                return True
    return False


def count_date_tokens(grid: SheetView, row: int, start: date) -> int:
    count = 0
    for col in range(1, min(grid.max_col, 40) + 1):
        if parse_ddmm(grid.raw(row, col), start):
            count += 1
    return count


def detect_layout(grid: SheetView, start: date) -> str | None:
    """T1 — несколько групп в строке шапки, T2 — одна группа, T3 — календарная сетка."""
    header_row = find_theory_header_row(grid)
    if header_row:
        groups = 0
        for col in range(1, grid.max_col + 1):
            if looks_like_group_header(grid.raw(header_row, col)):
                groups += 1
        return "T2" if groups <= 1 else "T1"
    for row in range(1, min(grid.max_row, 40) + 1):
        for col in range(1, min(grid.max_col, 6) + 1):
            if "время/дата" in cell_str(grid.raw(row, col)).lower().replace(" ", ""):
                return "T3"
        if count_date_tokens(grid, row, start) >= 4:
            return "T3"
    return None


def nonempty_sample(grid: SheetView) -> int:
    count = 0
    for row in range(1, min(grid.max_row, 15) + 1):
        for col in range(1, min(grid.max_col, 12) + 1):
            if cell_str(grid.raw(row, col)).strip():
                count += 1
    return count


def group_from_sheet_title(grid: SheetView) -> str | None:
    for row in range(1, min(grid.max_row, 15) + 1):
        for col in range(1, min(grid.max_col, 8) + 1):
            text = cell_str(grid.value(row, col))
            if not text:
                continue
            match = GROUP_AFTER_WORD_RE.search(text)
            if match:
                return normalize_group(match.group(1))
    return None


def cabinet_from_sheet(grid: SheetView) -> str | None:
    for row in range(1, min(grid.max_row, 15) + 1):
        for col in range(1, min(grid.max_col, 6) + 1):
            text = cell_str(grid.value(row, col))
            match = CABINET_RE.search(text)
            if match:
                return match.group(1)
    return None


def single_group_from_filename(name: str) -> str | None:
    found = GROUP_RE.findall(name)
    if len(found) != 1:
        return None
    if re.search(r"\d{2,3}\s*[-–—]\s*\d{2,3}", name):
        return None
    letters, number = found[0]
    return f"{letters.upper()}-{int(number)}"


def resolve_group(grid: SheetView, sheet_name: str, file_name: str) -> str | None:
    header = group_from_sheet_title(grid)
    if header:
        return header
    from_sheet = normalize_group(sheet_name)
    if from_sheet and len(sheet_name.strip()) <= 24:
        return from_sheet
    return single_group_from_filename(file_name)


# ---------------------------------------------------------------------------
# Теория T1 / T2
# ---------------------------------------------------------------------------

def _is_aud(text: str) -> bool:
    token = text.strip().lower().rstrip(".")
    return token.startswith("ауд")


def _theory_columns(grid: SheetView, header_row: int, sub_row: int) -> tuple[int, int, int, list[tuple[str, int, int | None]]]:
    day_col = find_named_column(grid, header_row, lambda text: text == "день") or 1
    pair_col = find_named_column(grid, header_row, lambda text: text.startswith("пар")) or 2
    time_col = find_named_column(grid, header_row, lambda text: text.startswith("врем")) or 3
    groups: list[tuple[str, int, int | None]] = []
    col = time_col + 1
    while col <= grid.max_col:
        name = looks_like_group_header(grid.raw(header_row, col))
        if not name:
            col += 1
            continue
        next_group = None
        for probe in range(col + 1, min(grid.max_col, col + 5) + 1):
            if looks_like_group_header(grid.raw(header_row, probe)):
                next_group = probe
                break
        room_col = None
        sub_next = cell_str(grid.raw(sub_row, col + 1)) if col + 1 <= grid.max_col else ""
        if _is_aud(sub_next) or next_group == col + 2:
            room_col = col + 1
        groups.append((name, col, room_col))
        col = (room_col + 1) if room_col else (col + 1)
    return day_col, pair_col, time_col, groups


def _find_sub_row(grid: SheetView, header_row: int) -> int:
    for delta in range(1, 4):
        row = header_row + delta
        if row > grid.max_row:
            break
        blob = " ".join(text for _, text in _header_tokens(grid, row))
        if "ауд" in blob or "предмет" in blob or "факульт" in blob:
            return row
    return header_row + 1


def parse_theory_sheet_t1(
    ws: Worksheet,
    file_name: str,
    start: date,
    grid: SheetView | None = None,
) -> list[dict[str, Any]]:
    grid = grid or SheetView(ws)
    sheet = ws.title.strip()
    header_row = find_theory_header_row(grid)
    if not header_row:
        warn(file_name, sheet, "-", "не найдена шапка «День / Пары / Время»")
        return []
    sub_row = _find_sub_row(grid, header_row)
    day_col, pair_col, time_col, groups = _theory_columns(grid, header_row, sub_row)
    if not groups:
        warn(file_name, sheet, coord(header_row, 1), "в шапке нет названий групп")
        return []
    elective = sheet_is_elective(ws, grid, header_row, sub_row)
    records: list[dict[str, Any]] = []
    current_day: tuple[str, int] | None = None
    for row in range(sub_row + 1, grid.max_row + 1):
        try:
            day_cell = grid.value(row, day_col)
            parsed_day = canonical_day(day_cell)
            if parsed_day:
                current_day = parsed_day
            pair = parse_pair(grid.value(row, pair_col))
            if pair is None:
                continue
            if current_day is None:
                warn(file_name, sheet, coord(row, day_col), "пара без дня недели")
                continue
            day_name, weekday = current_day
            time_value = normalize_time(grid.value(row, time_col))
            row_has_subject = False
            for group, subject_col, room_col in groups:
                try:
                    box = grid.box(row, subject_col)
                    if box and box[0] < row:
                        continue
                    raw_value = grid.raw(row, subject_col)
                    if box and box[2] > box[0] and cell_str(raw_value).strip():
                        warn(
                            file_name,
                            sheet,
                            coord(row, subject_col),
                            "объединённая ячейка охватывает несколько строк пар",
                        )
                    if not cell_str(raw_value).strip():
                        continue
                    row_has_subject = True
                    entries = parse_cell(raw_value)
                    if not entries:
                        if re.search(r"[А-Яа-яA-Za-zЁё]", cell_str(raw_value)):
                            STATS.skipped += 1
                            warn(file_name, sheet, coord(row, subject_col), "не удалось разобрать список недель")
                        continue
                    room = normalize_room(grid.value(row, room_col)) if room_col else None
                    for entry in entries:
                        for message in entry["warnings"]:
                            warn(file_name, sheet, coord(row, subject_col), message)
                        for week in entry["weeks"]:
                            try:
                                moment = week_to_date(start, week, weekday)
                            except Exception as exc:  # noqa: BLE001
                                STATS.skipped += 1
                                warn(file_name, sheet, coord(row, subject_col), f"неделя {week}: {exc}")
                                continue
                            record = {
                                "group": group,
                                "date": moment.isoformat(),
                                "day": day_name,
                                "pair": pair,
                                "time": time_value,
                                "room": room,
                                "subject": entry["subject"],
                                "teacher": entry["teacher"],
                                "subgroup": entry["subgroup"],
                                "elective": elective,
                            }
                            if DEBUG_RAW and entry["ambiguous"]:
                                record["raw"] = entry["raw"]
                            records.append(record)
                except Exception as exc:  # noqa: BLE001
                    STATS.skipped += 1
                    warn(file_name, sheet, coord(row, subject_col), f"{type(exc).__name__}: {exc}")
            if pair and current_day and not row_has_subject:
                continue
        except Exception as exc:  # noqa: BLE001
            warn(file_name, sheet, coord(row, 1), f"строка пропущена: {type(exc).__name__}: {exc}")
    return records


def parse_theory_sheet_t2(
    ws: Worksheet,
    file_name: str,
    start: date,
    grid: SheetView | None = None,
) -> list[dict[str, Any]]:
    return parse_theory_sheet_t1(ws, file_name, start, grid)


def parse_theory_sheet_t3(
    ws: Worksheet,
    file_name: str,
    start: date,
    grid: SheetView | None = None,
) -> list[dict[str, Any]]:
    grid = grid or SheetView(ws)
    sheet = ws.title.strip()
    group = resolve_group(grid, sheet, file_name)
    if not group:
        warn(file_name, sheet, "-", "не удалось определить группу календарной сетки")
        return []
    room = cabinet_from_sheet(grid)
    elective = "факультатив" in sheet.lower()
    records: list[dict[str, Any]] = []
    col_dates: dict[int, date] = {}
    pair_col: int | None = None
    time_col: int | None = None
    day_col = 1
    current_day: tuple[str, int] | None = None

    for row in range(1, grid.max_row + 1):
        try:
            dates_here: dict[int, date] = {}
            for col in range(1, min(grid.max_col, 40) + 1):
                anchor_row, anchor_col = grid.anchor(row, col)
                if (anchor_row, anchor_col) != (row, col):
                    continue
                moment = parse_ddmm(grid.raw(row, col), start)
                if moment:
                    dates_here[col] = moment
            if len(dates_here) >= 4:
                col_dates = dates_here
                pair_col = min(dates_here) - 1
                time_col = pair_col - 1 if pair_col > 1 else None
                parsed_day = canonical_day(grid.value(row, day_col))
                if parsed_day:
                    current_day = parsed_day
                continue
            if not col_dates or not pair_col or pair_col < 1:
                continue
            parsed_day = canonical_day(grid.value(row, day_col))
            if parsed_day:
                current_day = parsed_day
            pair = parse_pair(grid.value(row, pair_col))
            if pair is None:
                continue
            time_value = normalize_time(grid.value(row, time_col)) if time_col else None
            for col, moment in col_dates.items():
                try:
                    box = grid.box(row, col)
                    if box and box[0] < row:
                        continue
                    raw_value = grid.raw(row, col)
                    subject = _tidy_subject(cell_str(raw_value).replace("_", " "))
                    if not subject or not re.search(r"[A-Za-zА-Яа-яЁё]", subject):
                        continue
                    if box and box[2] > box[0]:
                        warn(file_name, sheet, coord(row, col), "объединённая ячейка охватывает несколько пар")
                    actual = moment.weekday()
                    if current_day and current_day[1] != actual:
                        warn(
                            file_name,
                            sheet,
                            coord(row, col),
                            f"день «{current_day[0]}» не совпал с датой {moment.isoformat()}, оставлена дата",
                        )
                    record = {
                        "group": group,
                        "date": moment.isoformat(),
                        "day": WEEKDAY_CANON[actual],
                        "pair": pair,
                        "time": time_value,
                        "room": room,
                        "subject": subject,
                        "teacher": None,
                        "subgroup": None,
                        "elective": elective,
                    }
                    records.append(record)
                except Exception as exc:  # noqa: BLE001
                    STATS.skipped += 1
                    warn(file_name, sheet, coord(row, col), f"{type(exc).__name__}: {exc}")
        except Exception as exc:  # noqa: BLE001
            warn(file_name, sheet, coord(row, 1), f"строка пропущена: {type(exc).__name__}: {exc}")
    return records


# ---------------------------------------------------------------------------
# Практика
# ---------------------------------------------------------------------------

def _practice_date_cells(grid: SheetView, row: int, start: date) -> list[tuple[int, date, int | None, int | None, str]]:
    found = []
    seen: set[tuple[int, int]] = set()
    for col in range(1, grid.max_col + 1):
        anchor = grid.anchor(row, col)
        if anchor in seen:
            continue
        if anchor != (row, col):
            continue
        seen.add(anchor)
        raw = cell_str(grid.raw(row, col))
        parsed = parse_practice_header_date(raw, start)
        if not parsed:
            continue
        moment, week_no, weekday = parsed
        found.append((col, moment, week_no, weekday, raw))
    return found


def _block_end_column(grid: SheetView, row: int, col: int, next_col: int | None) -> int:
    end = (next_col - 1) if next_col else col
    box = grid.box(row, col)
    if box:
        end = max(end, box[3])
    if next_col:
        end = min(end, next_col - 1)
    return max(end, col)


def _row_step(grid: SheetView, row: int) -> tuple[int, int]:
    """Верхняя строка пары (предмет) и сколько строк занять."""
    box = grid.box(row, 1)
    if box and box[0] == row and box[2] > row:
        return row + 1, box[2] - row + 1
    below = grid.raw(row + 1, 1) if row + 1 <= grid.max_row else None
    if not cell_str(below).strip():
        return row + 1, 2
    return row, 1


def parse_practice_block(
    grid: SheetView,
    file_name: str,
    sheet: str,
    group: str,
    start: date,
    date_row: int,
    data_end: int,
) -> list[dict[str, Any]]:
    headers = _practice_date_cells(grid, date_row, start)
    if not headers:
        return []
    sub_row = None
    for probe in range(date_row + 1, min(date_row + 4, data_end)):
        labels = 0
        for col in range(1, grid.max_col + 1):
            if classify_label(grid.raw(probe, col)):
                labels += 1
        if labels >= 2:
            sub_row = probe
            break
    if sub_row is None:
        warn(file_name, sheet, coord(date_row, headers[0][0]), "под шапкой дат нет строки подгрупп или смен")
        return []

    columns: list[tuple[int, int, date, int | None, int | None]] = []
    for index, (col, moment, week_no, weekday, raw_header) in enumerate(headers):
        next_col = headers[index + 1][0] if index + 1 < len(headers) else None
        end_col = _block_end_column(grid, date_row, col, next_col)
        if weekday is not None and weekday != moment.weekday():
            warn(
                file_name,
                sheet,
                coord(date_row, col),
                f"«{raw_header.strip()}»: день недели не совпал с датой {moment.isoformat()}, оставлена дата",
            )
        if week_no is not None:
            STATS.week_checked += 1
            expected = date_to_week(start, moment)
            if expected != week_no:
                STATS.week_mismatch += 1
        for cursor in range(col, end_col + 1):
            columns.append((cursor, end_col, moment, week_no, weekday))

    # Ориентация по большинству подписей под датами.
    votes_sub = 0
    votes_shift = 0
    header_kinds: dict[int, tuple[str, int]] = {}
    for col, _, _, _, _ in columns:
        kind = classify_label(grid.raw(sub_row, col))
        if not kind:
            continue
        header_kinds[col] = kind
        if kind[0] == "subgroup":
            votes_sub += 1
        else:
            votes_shift += 1
    if votes_sub == 0 and votes_shift == 0:
        warn(file_name, sheet, coord(sub_row, 2), "не распознаны подписи под датами")
        return []

    records: list[dict[str, Any]] = []
    row = sub_row + 1
    while row < data_end:
        try:
            anchor_row, _ = grid.anchor(row, 1)
            if anchor_row != row and grid.box(row, 1):
                row += 1
                continue
            label = classify_label(grid.value(row, 1))
            teacher_row, step = _row_step(grid, row)
            if teacher_row >= data_end:
                teacher_row = row
            if label is None:
                row += max(step, 1)
                continue
            for col, _, moment, _, _ in columns:
                if col not in header_kinds and not classify_label(grid.raw(sub_row, col)):
                    # Пустая колонка внутри блока.
                    kind = None
                else:
                    kind = header_kinds.get(col) or classify_label(grid.raw(sub_row, col))
                if kind is None:
                    continue
                try:
                    # Подпись не переименовывается: «3 см.» не становится «3 п/гр».
                    # Если и шапка, и колонка A — смены, смена берётся из строки,
                    # подгруппа остаётся пустой.
                    subgroup = None
                    shift = None
                    if label[0] == "subgroup":
                        subgroup = format_subgroup(label[1])
                    elif label[0] == "shift":
                        shift = format_shift(label[1])
                    if kind[0] == "subgroup" and subgroup is None:
                        subgroup = format_subgroup(kind[1])
                    elif kind[0] == "shift" and shift is None:
                        shift = format_shift(kind[1])

                    box = grid.box(row, col)
                    covers_pair = bool(
                        box and box[0] <= row and box[2] > box[0] and box[2] >= teacher_row and teacher_row != row
                    )
                    raw_subject = grid.raw(row, col)
                    raw_teacher = None if teacher_row == row else grid.raw(teacher_row, col)
                    if covers_pair:
                        text = tidy_spaces(cell_str(grid.value(row, col)))
                        if not text:
                            continue
                        if row == box[0]:
                            warn(
                                file_name,
                                sheet,
                                coord(row, col),
                                "объединённый диапазон охватывает ячейки предмета и преподавателя",
                            )
                        subject = apply_subject_alias(text)
                        teacher = None
                    else:
                        subject_text = cell_str(raw_subject).strip()
                        teacher = normalize_practice_teacher(raw_teacher)
                        if subject_text and not teacher and "\n" in subject_text:
                            lines = [tidy_spaces(line) for line in subject_text.splitlines() if tidy_spaces(line)]
                            if len(lines) >= 2 and TEACHER_RE.search(lines[-1]) and not TEACHER_RE.search(lines[0]):
                                teacher = normalize_practice_teacher(lines[-1])
                                subject_text = " ".join(lines[:-1])
                        subject = apply_subject_alias(tidy_spaces(subject_text)) if subject_text else ""
                        if not subject and teacher:
                            STATS.skipped += 1
                            warn(file_name, sheet, coord(row, col), "преподаватель без предмета, ячейка пропущена")
                            continue
                        if not subject:
                            continue
                    record = {
                        "group": group,
                        "date": moment.isoformat(),
                        "day": WEEKDAY_CANON[moment.weekday()],
                        "subgroup": subgroup,
                        "shift": shift,
                        "subject": subject,
                        "teacher": teacher,
                    }
                    records.append(record)
                except Exception as exc:  # noqa: BLE001
                    STATS.skipped += 1
                    warn(file_name, sheet, coord(row, col), f"{type(exc).__name__}: {exc}")
            row += max(step, 1)
        except Exception as exc:  # noqa: BLE001
            warn(file_name, sheet, coord(row, 1), f"блок строки пропущен: {type(exc).__name__}: {exc}")
            row += 1
    return records


def parse_practice_sheet(
    ws: Worksheet,
    file_name: str,
    start: date,
    grid: SheetView | None = None,
) -> list[dict[str, Any]]:
    grid = grid or SheetView(ws)
    sheet = ws.title.strip()
    group = resolve_group(grid, sheet, file_name)
    date_rows = []
    for row in range(1, grid.max_row + 1):
        if _practice_date_cells(grid, row, start):
            date_rows.append(row)
    if not date_rows:
        if nonempty_sample(grid) >= 8:
            warn(file_name, sheet, "-", "нет заголовков дат практических занятий")
        return []
    if not group:
        warn(file_name, sheet, "-", "не удалось определить группу")
        return []
    records: list[dict[str, Any]] = []
    for index, date_row in enumerate(date_rows):
        data_end = date_rows[index + 1] if index + 1 < len(date_rows) else grid.max_row + 1
        try:
            records.extend(
                parse_practice_block(grid, file_name, sheet, group, start, date_row, data_end)
            )
        except Exception as exc:  # noqa: BLE001
            warn(file_name, sheet, coord(date_row, 1), f"блок пропущен: {type(exc).__name__}: {exc}")
    return records


# ---------------------------------------------------------------------------
# Обход файлов
# ---------------------------------------------------------------------------

def iter_workbooks(folder: Path) -> list[Path]:
    files = [
        path
        for path in folder.rglob("*")
        if path.is_file() and path.suffix.lower() == ".xlsx" and not path.name.startswith("~$")
    ]
    return sorted(files, key=lambda path: str(path).lower())


def _write_json(path: Path, records: list[dict[str, Any]]) -> None:
    path.write_text(
        json.dumps(records, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def _richness(record: dict[str, Any]) -> int:
    score = 0
    for key in ("teacher", "room", "time", "subgroup", "shift", "day"):
        if record.get(key):
            score += 1
    return score


def _sort_and_dedup(records: list[dict[str, Any]], slot: str) -> list[dict[str, Any]]:
    def sort_key(record: dict[str, Any]) -> tuple[Any, ...]:
        slot_value = record.get(slot)
        if isinstance(slot_value, int):
            slot_sort: tuple[int, int | str] = (0, slot_value)
        else:
            match = re.search(r"\d+", str(slot_value or ""))
            slot_sort = (1, int(match.group(0)) if match else 99)
        return (
            record.get("group") or "",
            record.get("date") or "",
            slot_sort,
            record.get("subgroup") or "",
            record.get("subject") or "",
        )

    records = sorted(records, key=sort_key)
    best: dict[tuple[Any, ...], dict[str, Any]] = {}
    order: list[tuple[Any, ...]] = []
    for record in records:
        key = (
            record.get("group"),
            record.get("date"),
            record.get(slot),
            record.get("subgroup"),
            record.get("subject"),
        )
        previous = best.get(key)
        if previous is None:
            best[key] = record
            order.append(key)
        elif _richness(record) > _richness(previous):
            best[key] = record
    return [best[key] for key in order]


def process_theory_file(path: Path) -> list[dict[str, Any]]:
    file_name = path.name
    records: list[dict[str, Any]] = []
    try:
        workbook = openpyxl.load_workbook(path, data_only=True)
    except Exception as exc:  # noqa: BLE001
        warn(file_name, "-", "-", f"не удалось открыть файл: {type(exc).__name__}: {exc}")
        return records
    try:
        STATS.files_theory += 1
        start = find_start_date(workbook)
        if start is None:
            start = DEFAULT_START_DATE
            warn(file_name, "-", "-", f"дата начала семестра не найдена, используется {start.isoformat()}")
        for ws in workbook.worksheets:
            sheet = ws.title.strip()
            try:
                grid = SheetView(ws)
                layout = detect_layout(grid, start)
                if layout is None:
                    if nonempty_sample(grid) >= 8:
                        warn(file_name, sheet, "-", "неизвестная раскладка листа")
                    continue
                STATS.sheets_theory += 1
                if layout == "T3":
                    records.extend(parse_theory_sheet_t3(ws, file_name, start, grid))
                elif layout == "T2":
                    records.extend(parse_theory_sheet_t2(ws, file_name, start, grid))
                else:
                    records.extend(parse_theory_sheet_t1(ws, file_name, start, grid))
            except Exception as exc:  # noqa: BLE001
                warn(file_name, sheet, "-", f"лист пропущен: {type(exc).__name__}: {exc}")
    finally:
        workbook.close()
    return records


def process_practice_file(path: Path) -> list[dict[str, Any]]:
    file_name = path.name
    records: list[dict[str, Any]] = []
    try:
        workbook = openpyxl.load_workbook(path, data_only=True)
    except Exception as exc:  # noqa: BLE001
        warn(file_name, "-", "-", f"не удалось открыть файл: {type(exc).__name__}: {exc}")
        return records
    try:
        STATS.files_practice += 1
        start = find_start_date(workbook)
        if start is None:
            start = DEFAULT_START_DATE
            warn(file_name, "-", "-", f"дата начала семестра не найдена, используется {start.isoformat()}")
        for ws in workbook.worksheets:
            sheet = ws.title.strip()
            try:
                grid = SheetView(ws)
                if not _sheet_has_practice_dates(grid, start) and nonempty_sample(grid) < 8:
                    continue
                STATS.sheets_practice += 1
                records.extend(parse_practice_sheet(ws, file_name, start, grid))
            except Exception as exc:  # noqa: BLE001
                warn(file_name, sheet, "-", f"лист пропущен: {type(exc).__name__}: {exc}")
    finally:
        workbook.close()
    return records


def _sheet_has_practice_dates(grid: SheetView, start: date) -> bool:
    for row in range(1, min(grid.max_row, 80) + 1):
        if _practice_date_cells(grid, row, start):
            return True
    return False


def load_folder(folder: Path, kind: str) -> list[dict[str, Any]]:
    if not folder.exists():
        warn("-", "-", "-", f"папка {folder.name}/ не найдена, записан пустой JSON")
        return []
    records: list[dict[str, Any]] = []
    files = iter_workbooks(folder)
    if not files:
        warn(folder.name, "-", "-", "в папке нет файлов xlsx")
    for path in files:
        try:
            if kind == "theory":
                records.extend(process_theory_file(path))
            else:
                records.extend(process_practice_file(path))
        except Exception as exc:  # noqa: BLE001
            warn(path.name, "-", "-", f"файл пропущен: {type(exc).__name__}: {exc}")
    return records


def convert(theory_dir: Path, practice_dir: Path, out_dir: Path) -> None:
    reset_stats()
    theory_records: list[dict[str, Any]] = []
    practice_records: list[dict[str, Any]] = []
    try:
        theory_records = load_folder(theory_dir, "theory")
    except Exception as exc:  # noqa: BLE001
        warn(theory_dir.name, "-", "-", f"обработка теории прервана: {type(exc).__name__}: {exc}")
    try:
        practice_records = load_folder(practice_dir, "practice")
    except Exception as exc:  # noqa: BLE001
        warn(practice_dir.name, "-", "-", f"обработка практики прервана: {type(exc).__name__}: {exc}")

    theory_records = _sort_and_dedup(theory_records, "pair")
    practice_records = _sort_and_dedup(practice_records, "shift")
    out_dir.mkdir(parents=True, exist_ok=True)
    _write_json(out_dir / THEORY_JSON.name, theory_records)
    _write_json(out_dir / PRACTICE_JSON.name, practice_records)

    print("Итог:")
    print(f"  теория: файлов {STATS.files_theory}, листов {STATS.sheets_theory}, записей {len(theory_records)}")
    print(
        f"  практика: файлов {STATS.files_practice}, листов {STATS.sheets_practice}, "
        f"записей {len(practice_records)}"
    )
    print(f"  ячеек пропущено: {STATS.skipped}")
    print(f"  предупреждений: {STATS.warnings}")
    print(f"  номера недель: {STATS.week_mismatch} расхождений из {STATS.week_checked}")
    print(f"  JSON: {out_dir / THEORY_JSON.name}")
    print(f"        {out_dir / PRACTICE_JSON.name}")


# ---------------------------------------------------------------------------
# Самопроверка
# ---------------------------------------------------------------------------

def _assert_entry(
    text: str,
    index: int,
    weeks: Iterable[int],
    subject: str,
    teacher: str | None,
    subgroup: str | None,
) -> None:
    parsed = parse_cell(text)
    assert index < len(parsed), f"ожидалась запись #{index} в {text!r}, получено {len(parsed)}"
    item = parsed[index]
    assert item["weeks"] == list(weeks), item
    assert item["subject"] == subject, item
    assert item["teacher"] == teacher, item
    assert item["subgroup"] == subgroup, item


def run_selftest() -> None:
    sample_a = (
        "1-9,11-19 нед. Терапия и основы сестринского дела Расолько Н.В.    "
        "10 нед. Общая патология Егорова Т.А. 1 п/гр."
    )
    parsed_a = parse_cell(sample_a)
    assert len(parsed_a) == 2, parsed_a
    assert parsed_a[1]["subgroup"] == "1 п/гр"
    _assert_entry(
        sample_a,
        0,
        list(range(1, 10)) + list(range(11, 20)),
        "Терапия и основы сестринского дела",
        "Расолько Н.В.",
        None,
    )
    _assert_entry(sample_a, 1, [10], "Общая патология", "Егорова Т.А.", "1 п/гр")

    sample_b = (
        "1-11,16,17,18 нед. (2-й час) Физическая культура и здоровье Глушаков И.В./Шарко Г.В.\n"
        "20 нед. Физическая культура и здоровье Глушаков И.В./ Шарко Г.В."
    )
    parsed_b = parse_cell(sample_b)
    assert len(parsed_b) == 2, parsed_b
    _assert_entry(
        sample_b,
        0,
        list(range(1, 12)) + [16, 17, 18],
        "Физическая культура и здоровье (2-й час)",
        "Глушаков И.В./Шарко Г.В.",
        None,
    )
    _assert_entry(
        sample_b,
        1,
        [20],
        "Физическая культура и здоровье",
        "Глушаков И.В./Шарко Г.В.",
        None,
    )

    sample_c = "1,4-18 Психология, медицинская этика и деонтология Катова О.Н."
    parsed_c = parse_cell(sample_c)
    assert len(parsed_c) == 1, parsed_c
    assert any("нед" in message for message in parsed_c[0]["warnings"])
    _assert_entry(
        sample_c,
        0,
        [1] + list(range(4, 19)),
        "Психология, медицинская этика и деонтология",
        "Катова О.Н.",
        None,
    )

    sample_d = "4 нед.Микробиология 1 п/гр Струк М.С."
    _assert_entry(sample_d, 0, [4], "Микробиология", "Струк М.С.", "1 п/гр")

    sample_e = "18 нед. Бел. яз (проф. лексика) Сташкевич А.С."
    _assert_entry(sample_e, 0, [18], "Бел. яз (проф. лексика)", "Сташкевич А.С.", None)

    assert parse_weeks("1-9,11-19") == list(range(1, 10)) + list(range(11, 20))
    assert parse_weeks("1 ,4-18") == [1] + list(range(4, 19))
    assert normalize_group("ЛД - 304") == "ЛД-304"
    assert normalize_group("СД 201") == "СД-201"
    assert normalize_group("Ф11") == "Ф-11"
    assert normalize_group("СД 309 ( Зимбабве)") == "СД-309"
    assert normalize_time("8.00-8.45 8.55-9.40") == "08:00-09:40"
    assert normalize_time("09.50-10.35") == "09:50-10:35"
    assert normalize_time("8/00-8/45 8/55-9/40") == "08:00-09:40"
    assert normalize_room(311.0) == "311"
    assert normalize_room("317\nс/з") == "317, с/з"
    assert normalize_room("311\n303") == "311, 303"
    assert normalize_room("201 317") == "201, 317"
    assert normalize_room("307 102 118 312") == "307, 102, 118, 312"
    assert normalize_room("с\\з 310") == "с/з, 310"
    assert normalize_room("С/З") == "с/з"
    assert normalize_room("315 с/з") == "315, с/з"
    assert normalize_room("317, с/з") == "317, с/з"
    assert normalize_room("") is None
    start = DEFAULT_START_DATE
    assert week_to_date(start, 1, 0) == date(2026, 9, 7)
    assert week_to_date(start, 1, 1) == date(2026, 9, 1)
    assert week_to_date(start, 2, 0) == date(2026, 9, 14)
    assert date_to_week(start, date(2026, 9, 7)) == 1
    assert date_to_week(start, date(2026, 9, 14)) == 2
    assert classify_label("2см.") == ("shift", 2)
    assert classify_label("1 п/г") == ("subgroup", 1)
    assert classify_label("1 пг") == ("subgroup", 1)
    assert classify_label("1 пдгр") == ("subgroup", 1)
    assert format_subgroup(1) == "1 п/гр"
    assert format_shift(2) == "2 см"
    monday = parse_practice_header_date("понедельник 14.09 (2 нед)", start)
    assert monday is not None and monday[0] == date(2026, 9, 14) and monday[1] == 2
    glued = parse_practice_header_date("пятница15.01 (3нед)", start)
    assert glued is not None and glued[0] == date(2027, 1, 15) and glued[1] == 3
    typo = parse_practice_header_date("вторникник 13.10 (6 нед)", start)
    assert typo is not None and typo[0] == date(2026, 10, 13) and typo[2] == 1
    print("selftest: ok")


def main(argv: list[str] | None = None) -> int:
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass
    parser = argparse.ArgumentParser(description="Конвертер Excel-расписания колледжа в JSON")
    parser.add_argument("--selftest", action="store_true", help="прогнать встроенные примеры парсера")
    parser.add_argument("--theory", type=Path, default=THEORY_DIR)
    parser.add_argument("--practice", type=Path, default=PRACTICE_DIR)
    parser.add_argument("--out-dir", type=Path, default=BASE_DIR)
    args = parser.parse_args(argv)
    if args.selftest:
        setup_logging(to_file=False)
        run_selftest()
        return 0
    setup_logging(to_file=True)
    try:
        convert(args.theory, args.practice, args.out_dir)
    except Exception as exc:  # noqa: BLE001
        warn("-", "-", "-", f"критическая ошибка: {type(exc).__name__}: {exc}")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
