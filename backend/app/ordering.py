import sqlite3

# Cards are ordered within a column, and columns within a board. Both have a UNIQUE
# (parent, position) constraint. Call these functions inside write_transaction.
PARENTS = {"cards": "column_id", "columns": "board_id"}


def ordered_ids(connection: sqlite3.Connection, table: str, parent_id: int) -> list[int]:
    rows = connection.execute(
        f'SELECT id FROM "{table}" WHERE {PARENTS[table]} = ? ORDER BY position',
        (parent_id,),
    ).fetchall()
    return [row["id"] for row in rows]


def next_position(connection: sqlite3.Connection, table: str, parent_id: int) -> int:
    return connection.execute(
        f"""
        SELECT COALESCE(MAX(position), -1) + 1 FROM "{table}"
        WHERE {PARENTS[table]} = ?
        """,
        (parent_id,),
    ).fetchone()[0]


def _set_order(
    connection: sqlite3.Connection, table: str, parent_id: int, ids: list[int]
) -> None:
    # Shift every row clear of the final range first, so that no update breaks the
    # UNIQUE constraint.
    offset = next_position(connection, table, parent_id) + len(ids)
    connection.execute(
        f'UPDATE "{table}" SET position = position + ? WHERE {PARENTS[table]} = ?',
        (offset, parent_id),
    )
    connection.executemany(
        f'UPDATE "{table}" SET position = ? WHERE id = ?', list(enumerate(ids))
    )


def close_gaps(connection: sqlite3.Connection, table: str, parent_id: int) -> None:
    _set_order(connection, table, parent_id, ordered_ids(connection, table, parent_id))


def place(
    connection: sqlite3.Connection,
    table: str,
    parent_id: int,
    row_id: int,
    position: int | None,
) -> None:
    ids = ordered_ids(connection, table, parent_id)
    ids.remove(row_id)
    ids.insert(len(ids) if position is None else position, row_id)
    _set_order(connection, table, parent_id, ids)
