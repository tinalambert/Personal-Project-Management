import sqlite3

DEFAULT_COLUMNS = ["Backlog", "Discovery", "In Progress", "Review", "Done"]


def create_board(
    connection: sqlite3.Connection, owner_id: int, title: str, description: str = ""
) -> int:
    board_id = connection.execute(
        "INSERT INTO boards (owner_id, title, description) VALUES (?, ?, ?)",
        (owner_id, title, description),
    ).lastrowid
    connection.executemany(
        """
        INSERT INTO "columns" (board_id, title, position, is_done)
        VALUES (?, ?, ?, ?)
        """,
        [
            (board_id, column, position, column == "Done")
            for position, column in enumerate(DEFAULT_COLUMNS)
        ],
    )
    return board_id


def fetch_boards(connection: sqlite3.Connection, user_id: int) -> list[dict]:
    rows = connection.execute(
        """
        SELECT boards.id, boards.title, boards.description,
            users.display_name AS owner,
            CASE WHEN boards.owner_id = :user THEN 'owner' ELSE board_members.role END
                AS role,
            COUNT(cards.id) AS card_count,
            COALESCE(SUM("columns".is_done AND cards.id IS NOT NULL), 0) AS done_count
        FROM boards
        JOIN users ON users.id = boards.owner_id
        LEFT JOIN board_members
            ON board_members.board_id = boards.id AND board_members.user_id = :user
        LEFT JOIN "columns" ON "columns".board_id = boards.id
        LEFT JOIN cards ON cards.column_id = "columns".id
        WHERE boards.owner_id = :user OR board_members.user_id = :user
        GROUP BY boards.id
        ORDER BY boards.id
        """,
        {"user": user_id},
    ).fetchall()
    return [
        {
            "id": str(row["id"]),
            "title": row["title"],
            "description": row["description"],
            "owner": row["owner"],
            "role": row["role"],
            "cardCount": row["card_count"],
            "doneCount": row["done_count"],
        }
        for row in rows
    ]


def fetch_board_payload(
    connection: sqlite3.Connection, board_id: int, role: str
) -> dict:
    board = connection.execute(
        "SELECT id, title, description FROM boards WHERE id = ?", (board_id,)
    ).fetchone()
    column_rows = connection.execute(
        """
        SELECT id, title, position, is_done FROM "columns"
        WHERE board_id = ? ORDER BY position
        """,
        (board_id,),
    ).fetchall()
    card_rows = connection.execute(
        """
        SELECT cards.*,
            (SELECT COUNT(*) FROM comments WHERE card_id = cards.id) AS comment_count,
            (SELECT COUNT(*) FROM checklist_items WHERE card_id = cards.id)
                AS checklist_total,
            (SELECT COUNT(*) FROM checklist_items WHERE card_id = cards.id AND done)
                AS checklist_done
        FROM cards
        JOIN "columns" ON "columns".id = cards.column_id
        WHERE "columns".board_id = ?
        ORDER BY cards.column_id, cards.position
        """,
        (board_id,),
    ).fetchall()
    label_rows = connection.execute(
        "SELECT id, name, color FROM labels WHERE board_id = ? ORDER BY name",
        (board_id,),
    ).fetchall()
    card_label_rows = connection.execute(
        """
        SELECT card_labels.card_id, card_labels.label_id
        FROM card_labels
        JOIN labels ON labels.id = card_labels.label_id
        WHERE labels.board_id = ?
        ORDER BY labels.name
        """,
        (board_id,),
    ).fetchall()
    member_rows = connection.execute(
        """
        SELECT users.id, users.username, users.display_name, 'owner' AS role
        FROM boards JOIN users ON users.id = boards.owner_id
        WHERE boards.id = :board
        UNION ALL
        SELECT users.id, users.username, users.display_name, board_members.role
        FROM board_members JOIN users ON users.id = board_members.user_id
        WHERE board_members.board_id = :board
        """,
        {"board": board_id},
    ).fetchall()

    cards = {
        str(row["id"]): {
            "id": str(row["id"]),
            "title": row["title"],
            "details": row["details"],
            "priority": row["priority"],
            "dueDate": row["due_date"],
            "assigneeId": str(row["assignee_id"]) if row["assignee_id"] else None,
            "labelIds": [],
            "commentCount": row["comment_count"],
            "checklistTotal": row["checklist_total"],
            "checklistDone": row["checklist_done"],
        }
        for row in card_rows
    }
    for row in card_label_rows:
        cards[str(row["card_id"])]["labelIds"].append(str(row["label_id"]))
    cards_by_column: dict[int, list[str]] = {row["id"]: [] for row in column_rows}
    for row in card_rows:
        cards_by_column[row["column_id"]].append(str(row["id"]))

    return {
        "board": {
            "id": str(board["id"]),
            "title": board["title"],
            "description": board["description"],
            "role": role,
        },
        "columns": [
            {
                "id": str(row["id"]),
                "title": row["title"],
                "position": row["position"],
                "isDone": bool(row["is_done"]),
                "cardIds": cards_by_column[row["id"]],
            }
            for row in column_rows
        ],
        "cards": cards,
        "labels": [
            {"id": str(row["id"]), "name": row["name"], "color": row["color"]}
            for row in label_rows
        ],
        "members": [
            {
                "id": str(row["id"]),
                "username": row["username"],
                "displayName": row["display_name"],
                "role": row["role"],
            }
            for row in member_rows
        ],
    }
