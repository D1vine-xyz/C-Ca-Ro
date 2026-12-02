"""Core rules for two-player Caro matches."""

BOARD_SIZE = 15
WIN_LENGTH = 5
DIRECTIONS = ((0, 1), (1, 0), (1, 1), (1, -1))


def winning_line(board, row, column):
    """Return the winning line through the last move, or an empty list."""
    mark = board[row][column]
    if mark not in ('X', 'O'):
        return []

    for row_step, column_step in DIRECTIONS:
        line = [(row, column)]
        for sign in (-1, 1):
            current_row = row + sign * row_step
            current_column = column + sign * column_step
            side = []
            while (
                0 <= current_row < BOARD_SIZE
                and 0 <= current_column < BOARD_SIZE
                and board[current_row][current_column] == mark
            ):
                side.append((current_row, current_column))
                current_row += sign * row_step
                current_column += sign * column_step
            if sign < 0:
                line = side[::-1] + line
            else:
                line.extend(side)
        if len(line) >= WIN_LENGTH:
            return line
    return []
