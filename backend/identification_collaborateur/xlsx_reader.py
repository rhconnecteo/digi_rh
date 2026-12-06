from __future__ import annotations

from io import BytesIO
from pathlib import PurePosixPath
import re
import zlib
from zipfile import BadZipFile, ZipFile
from xml.etree import ElementTree

MAX_ARCHIVE_BYTES = 10 * 1024 * 1024
MAX_UNCOMPRESSED_BYTES = 25 * 1024 * 1024
MAX_ARCHIVE_FILES = 100
MAX_ROWS = 5001
CELL_REFERENCE = re.compile(r"([A-Z]+)\d+", re.IGNORECASE)


def _local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _parse_xml(content: bytes) -> ElementTree.Element:
    normalized_content = content.replace(b"\x00", b"").upper()
    if b"<!DOCTYPE" in normalized_content or b"<!ENTITY" in normalized_content:
        raise ValueError("Les déclarations XML ne sont pas autorisées dans le fichier Excel.")
    return ElementTree.fromstring(content)


def _column_index(reference: str) -> int:
    match = CELL_REFERENCE.fullmatch(reference)
    if not match:
        raise ValueError("Le fichier Excel contient une référence de cellule invalide.")
    result = 0
    for character in match.group(1).upper():
        result = result * 26 + ord(character) - ord("A") + 1
    return result - 1


def _shared_strings(archive: ZipFile) -> list[str]:
    try:
        content = archive.read("xl/sharedStrings.xml")
    except KeyError:
        return []
    root = _parse_xml(content)
    return [
        "".join(node.text or "" for node in item.iter() if _local_name(node.tag) == "t")
        for item in root
        if _local_name(item.tag) == "si"
    ]


def _first_worksheet_path(archive: ZipFile) -> str:
    workbook = _parse_xml(archive.read("xl/workbook.xml"))
    first_sheet = next(
        (element for element in workbook.iter() if _local_name(element.tag) == "sheet"),
        None,
    )
    if first_sheet is None:
        raise ValueError("Le fichier Excel ne contient aucune feuille.")

    relationship_id = next(
        (value for key, value in first_sheet.attrib.items() if _local_name(key) == "id"),
        None,
    )
    if not relationship_id:
        raise ValueError("La première feuille Excel ne possède pas de référence valide.")

    relationships = _parse_xml(archive.read("xl/_rels/workbook.xml.rels"))
    target = next(
        (
            element.attrib.get("Target")
            for element in relationships
            if _local_name(element.tag) == "Relationship"
            and element.attrib.get("Id") == relationship_id
        ),
        None,
    )
    if not target:
        raise ValueError("Impossible de trouver le contenu de la première feuille Excel.")

    if target.startswith("/"):
        worksheet_path = target.lstrip("/")
    else:
        worksheet_path = str(PurePosixPath("xl") / target)
    normalized = str(PurePosixPath(worksheet_path))
    if not normalized.startswith("xl/") or ".." in PurePosixPath(normalized).parts:
        raise ValueError("Le chemin de la feuille Excel est invalide.")
    return normalized


def _cell_text(cell: ElementTree.Element, shared_strings: list[str]) -> str:
    cell_type = cell.attrib.get("t")
    if cell_type == "inlineStr":
        inline = next((node for node in cell if _local_name(node.tag) == "is"), None)
        if inline is None:
            return ""
        return "".join(node.text or "" for node in inline.iter() if _local_name(node.tag) == "t")

    value = next((node for node in cell if _local_name(node.tag) == "v"), None)
    if value is None or value.text is None:
        return ""
    if cell_type == "s":
        try:
            return shared_strings[int(value.text)]
        except (ValueError, IndexError) as error:
            raise ValueError("Le fichier Excel référence une chaîne partagée invalide.") from error
    if cell_type == "b":
        return "TRUE" if value.text == "1" else "FALSE"
    return value.text.strip()


def read_xlsx_rows(content: bytes) -> list[list[str]]:
    if not content:
        raise ValueError("Le fichier Excel est vide.")
    if len(content) > MAX_ARCHIVE_BYTES:
        raise ValueError("Le fichier Excel dépasse la limite de 10 Mo.")

    try:
        with ZipFile(BytesIO(content)) as archive:
            entries = archive.infolist()
            if len(entries) > MAX_ARCHIVE_FILES:
                raise ValueError("Le fichier Excel contient trop d’éléments.")
            if sum(entry.file_size for entry in entries) > MAX_UNCOMPRESSED_BYTES:
                raise ValueError("Le contenu décompressé du fichier Excel est trop volumineux.")
            shared_strings = _shared_strings(archive)
            worksheet = _parse_xml(archive.read(_first_worksheet_path(archive)))
            row_nodes = [node for node in worksheet.iter() if _local_name(node.tag) == "row"]
            if len(row_nodes) > MAX_ROWS:
                raise ValueError("Le fichier Excel ne peut pas dépasser 5 000 lignes de données.")

            rows: list[list[str]] = []
            for row_node in row_nodes:
                cells: dict[int, str] = {}
                for cell in row_node:
                    if _local_name(cell.tag) != "c":
                        continue
                    reference = cell.attrib.get("r")
                    if not reference:
                        raise ValueError("Le fichier Excel contient une cellule sans adresse.")
                    cells[_column_index(reference)] = _cell_text(cell, shared_strings)
                if cells:
                    rows.append([cells.get(index, "") for index in range(max(cells) + 1)])
            return rows
    except BadZipFile as error:
        raise ValueError("Le fichier fourni n’est pas un classeur .xlsx valide.") from error
    except KeyError as error:
        raise ValueError("Le fichier Excel est incomplet ou mal formé.") from error
    except ElementTree.ParseError as error:
        raise ValueError("Le fichier Excel contient un XML invalide.") from error
    except (EOFError, NotImplementedError, RuntimeError, zlib.error) as error:
        raise ValueError("Le fichier Excel utilise un format de compression non pris en charge.") from error
