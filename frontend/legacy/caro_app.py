"""Native Tk desktop client for the Caro server."""

import json
import tkinter as tk
from concurrent.futures import ThreadPoolExecutor
from tkinter import ttk
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from backend.legacy.caro_game import BOARD_SIZE

INK = '#172822'
PAPER = '#f4f1e9'
GREEN = '#245b45'
RUST = '#9e3e2d'


class RequestError(Exception):
    def __init__(self, message, status=None):
        super().__init__(message)
        self.status = status


def request(base, path, data=None, token=None):
    headers = {'Accept': 'application/json'}
    if data is not None:
        headers['Content-Type'] = 'application/json'
    if token:
        headers['Authorization'] = 'Bearer ' + token
    body = None if data is None else json.dumps(data).encode('utf-8')
    try:
        with urlopen(Request(base + path, data=body, headers=headers), timeout=5) as response:
            return json.load(response)
    except HTTPError as error:
        with error:
            try:
                message = json.load(error)['error']
            except (ValueError, KeyError, TypeError):
                message = 'Máy chủ báo lỗi.'
        raise RequestError(message, error.code) from None
    except (URLError, TimeoutError, OSError, ValueError) as error:
        raise RequestError('Không kết nối được với máy chủ Caro.') from error


class CaroApp:
    def __init__(self, window):
        self.window = window
        self.window.title('Caro · Chơi qua mạng')
        self.window.geometry('650x760')
        self.window.minsize(380, 500)
        self.window.configure(background=PAPER)
        self.worker = ThreadPoolExecutor(max_workers=1)
        self.future = None
        self.game = None
        self.token = None
        self.base = ''
        self.next_poll = None
        self.grid_bounds = None
        self.last_paint = None
        self.connection_lost = False
        self.notice = tk.StringVar()
        self.server_input = tk.StringVar(value='http://127.0.0.1:8000')
        self.code_input = tk.StringVar()
        self.room_label = tk.StringVar()
        self.status = tk.StringVar()

        style = ttk.Style()
        style.configure('Caro.TFrame', background=PAPER)
        style.configure('Caro.TLabel', background=PAPER, foreground=INK)
        style.configure('Title.Caro.TLabel', font=('Georgia', 31, 'bold'))
        style.configure('Status.Caro.TLabel', font=('Segoe UI', 14, 'bold'))
        style.configure('Notice.Caro.TLabel', foreground=RUST)

        body = ttk.Frame(window, padding=20, style='Caro.TFrame')
        body.pack(fill='both', expand=True)
        ttk.Label(body, text='Caro.', style='Title.Caro.TLabel').pack(anchor='w')
        ttk.Label(body, textvariable=self.notice, style='Notice.Caro.TLabel', wraplength=330).pack(
            side='bottom', anchor='w', pady=(8, 0)
        )

        self.lobby = ttk.Frame(body, style='Caro.TFrame', padding=(0, 20))
        ttk.Label(self.lobby, text='Địa chỉ máy chủ', style='Caro.TLabel').pack(anchor='w')
        ttk.Entry(self.lobby, textvariable=self.server_input).pack(fill='x', pady=(4, 12))
        self.create_button = ttk.Button(
            self.lobby, text='Tạo phòng', command=lambda: self.enter('/api/rooms', {})
        )
        self.create_button.pack(anchor='w', pady=(0, 16))
        ttk.Label(self.lobby, text='Mã phòng', style='Caro.TLabel').pack(anchor='w')
        join_row = ttk.Frame(self.lobby, style='Caro.TFrame')
        join_row.pack(fill='x', pady=(4, 0))
        code_entry = ttk.Entry(join_row, textvariable=self.code_input, width=18)
        code_entry.pack(side='left', padx=(0, 8))
        code_entry.bind('<Return>', lambda _event: self.join())
        self.join_button = ttk.Button(join_row, text='Tham gia', command=self.join)
        self.join_button.pack(side='left')

        self.match = ttk.Frame(body, style='Caro.TFrame')
        controls = ttk.Frame(self.match, style='Caro.TFrame')
        controls.pack(fill='x', pady=(8, 4))
        ttk.Button(controls, text='← Sảnh', command=self.leave).pack(side='left', padx=(0, 12))
        ttk.Label(controls, textvariable=self.room_label, style='Caro.TLabel').pack(side='left')
        self.rematch_button = ttk.Button(
            controls, text='Chơi lại', command=lambda: self.action('rematch', {})
        )
        ttk.Label(self.match, textvariable=self.status, style='Status.Caro.TLabel').pack(
            anchor='w', pady=4
        )
        self.canvas = tk.Canvas(self.match, background=PAPER, highlightthickness=0)
        self.canvas.pack(fill='both', expand=True)
        self.canvas.bind('<Configure>', lambda _event: self.draw())
        self.canvas.bind('<Button-1>', self.play)
        self.lobby.pack(fill='both', expand=True)
        self.window.protocol('WM_DELETE_WINDOW', self.close)

    def join(self):
        self.enter('/api/join', {'code': self.code_input.get().strip().upper()})

    def enter(self, path, data):
        if self.future is not None:
            return
        base = self.server_input.get().strip().rstrip('/')
        try:
            parsed = urlsplit(base)
            if (
                parsed.scheme not in ('http', 'https') or not parsed.hostname
                or parsed.username or parsed.password or parsed.path
                or parsed.query or parsed.fragment or parsed.port == 0
            ):
                raise ValueError
        except ValueError:
            self.notice.set('Nhập địa chỉ dạng http://127.0.0.1:8000.')
            return
        self.base = base
        self.notice.set('')
        self.submit('enter', path, data)

    def leave(self, message=''):
        self.stop_poll()
        self.token = None
        self.game = None
        self.connection_lost = False
        self.notice.set(message)
        self.match.pack_forget()
        self.lobby.pack(fill='both', expand=True)

    def stop_poll(self):
        if self.next_poll is not None:
            self.window.after_cancel(self.next_poll)
            self.next_poll = None

    def schedule_poll(self):
        self.stop_poll()
        if self.game:
            self.next_poll = self.window.after(800, self.poll)

    def poll(self):
        self.next_poll = None
        self.action('state')

    def action(self, action, data=None):
        if not self.game or self.future is not None:
            return
        path = '/api/rooms/' + self.game['code'] + '/' + action
        self.submit(action, path, data, self.token)

    def submit(self, action, path, data, token=None):
        self.stop_poll()
        self.future = self.worker.submit(request, self.base, path, data, token)
        self.update_buttons()
        self.window.after(30, self.read_result, action, token)

    def read_result(self, action, token):
        if not self.future.done():
            self.window.after(30, self.read_result, action, token)
            return
        future, self.future = self.future, None
        if action != 'enter' and self.token != token:
            self.update_buttons()
            return

        try:
            result = future.result()
        except RequestError as error:
            if action != 'enter' and error.status in (403, 404):
                self.leave(str(error))
            else:
                self.connection_lost = error.status is None
                self.notice.set(str(error))
        else:
            if action == 'enter':
                self.token = result['token']
                self.game = result['game']
                self.lobby.pack_forget()
                self.match.pack(fill='both', expand=True)
            else:
                self.game = result
            if action != 'state' or self.connection_lost:
                self.notice.set('')
            self.connection_lost = False

        self.render()
        self.schedule_poll()

    def update_buttons(self):
        state = 'disabled' if self.future is not None else 'normal'
        self.create_button.configure(state=state)
        self.join_button.configure(state=state)
        if self.game and self.game['you'] in self.game['rematch']:
            state = 'disabled'
        self.rematch_button.configure(state=state)

    def render(self):
        self.update_buttons()
        if not self.game:
            return
        game = self.game
        self.room_label.set(f"Mã phòng {game['code']}   ·   Bạn cầm {game['you']}")
        messages = {
            'waiting': 'Chờ người thứ hai',
            'playing': 'Đến lượt bạn' if game['turn'] == game['you'] else 'Đến lượt đối thủ',
            'won': 'Bạn thắng!' if game['winner'] == game['you'] else 'Đối thủ thắng',
            'draw': 'Hòa',
        }
        self.status.set(messages[game['status']])
        if game['status'] in ('won', 'draw'):
            waited = game['you'] in game['rematch']
            self.rematch_button.configure(text='Chờ đối thủ' if waited else 'Chơi lại')
            self.rematch_button.pack(side='right')
        else:
            self.rematch_button.pack_forget()
        self.draw()

    def draw(self):
        canvas = self.canvas
        if self.game is None:
            canvas.delete('all')
            self.last_paint = None
            return
        width, height = canvas.winfo_width(), canvas.winfo_height()
        board = self.game['board']
        line = self.game['winningLine']
        last = self.game['lastMove']
        paint = (width, height, board, line, last)
        if paint == self.last_paint:
            return
        length = min(width, height) - 4
        if length <= 0:
            return
        canvas.delete('all')
        self.last_paint = paint
        cell = length / BOARD_SIZE
        left, top = (width - length) / 2, (height - length) / 2
        self.grid_bounds = (left, top, cell)
        winning = {tuple(coordinates) for coordinates in line}
        for row, line in enumerate(board):
            for column, mark in enumerate(line):
                x, y = left + column * cell, top + row * cell
                fill = '#eef0e3' if (row + column) % 2 == 0 else '#e7ebdc'
                if (row, column) in winning:
                    fill = '#c0dc9c'
                outline = '#557962' if last == [row, column] else '#a9b6a4'
                canvas.create_rectangle(x, y, x + cell, y + cell, fill=fill, outline=outline)
                if mark:
                    canvas.create_text(
                        x + cell / 2, y + cell / 2, text='×' if mark == 'X' else '○',
                        fill=GREEN if mark == 'X' else RUST,
                        font=('Georgia', max(8, int(cell * .58)), 'bold'),
                    )

    def play(self, event):
        game = self.game
        if (
            not game or not self.grid_bounds or game['status'] != 'playing'
            or game['you'] != game['turn'] or self.future is not None
        ):
            return
        left, top, cell = self.grid_bounds
        column = int((event.x - left) // cell)
        row = int((event.y - top) // cell)
        if 0 <= row < BOARD_SIZE and 0 <= column < BOARD_SIZE and not game['board'][row][column]:
            self.action('move', {'row': row, 'column': column})

    def close(self):
        self.stop_poll()
        self.worker.shutdown(wait=False, cancel_futures=True)
        self.window.destroy()


if __name__ == '__main__':
    root = tk.Tk()
    CaroApp(root)
    root.mainloop()
