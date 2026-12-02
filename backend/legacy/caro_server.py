"""Run the Caro HTTP/JSON server and serve the browser client."""

import argparse
import json
import secrets
import threading
import time
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from .caro_game import BOARD_SIZE, winning_line

WEB_ROOT = Path(__file__).resolve().parents[2] / 'frontend' / 'legacy' / 'web'
ASSETS = {
    '/': ('index.html', 'text/html; charset=utf-8'),
    '/style.css': ('style.css', 'text/css; charset=utf-8'),
    '/app.js': ('app.js', 'text/javascript; charset=utf-8'),
}
ROOM_LIFETIME = 6 * 60 * 60
PRUNE_INTERVAL = 60
MAX_ROOMS = 500
ROOM_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'


class ApiError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


class Room:
    def __init__(self, code):
        self.code = code
        self.players = {}
        self.last_active = time.monotonic()
        self.reset()

    def reset(self):
        self.board = [[''] * BOARD_SIZE for _ in range(BOARD_SIZE)]
        self.turn = 'X'
        self.winner = None
        self.line = []
        self.moves = 0
        self.last_move = None
        self.rematch = set()

    @property
    def status(self):
        if len(self.players) < 2:
            return 'waiting'
        if self.winner:
            return 'won'
        if self.moves == BOARD_SIZE ** 2:
            return 'draw'
        return 'playing'

    def add_player(self):
        if len(self.players) == 2:
            raise ApiError(409, 'Phòng đã đủ hai người.')
        mark = 'X' if not self.players else 'O'
        token = secrets.token_urlsafe(24)
        self.players[token] = mark
        self.last_active = time.monotonic()
        return token

    def move(self, player, row, column):
        if (
            type(row) is not int or type(column) is not int
            or not 0 <= row < BOARD_SIZE or not 0 <= column < BOARD_SIZE
        ):
            raise ApiError(400, 'Ô cờ không hợp lệ.')
        if self.status != 'playing':
            raise ApiError(409, 'Ván cờ chưa bắt đầu hoặc đã kết thúc.')
        if self.turn != player:
            raise ApiError(409, 'Chưa đến lượt bạn.')
        if self.board[row][column]:
            raise ApiError(409, 'Ô này đã có quân.')

        self.board[row][column] = player
        self.moves += 1
        self.last_move = (row, column)
        self.line = winning_line(self.board, row, column)
        if self.line:
            self.winner = player
        elif self.status == 'playing':
            self.turn = 'O' if player == 'X' else 'X'

    def vote_rematch(self, player):
        if self.status not in ('won', 'draw'):
            raise ApiError(409, 'Có thể chơi lại sau khi ván kết thúc.')
        self.rematch.add(player)
        if len(self.rematch) == 2:
            self.reset()

    def view(self, token):
        return {
            'code': self.code,
            'you': self.players[token],
            'board': self.board,
            'turn': self.turn,
            'status': self.status,
            'winner': self.winner,
            'winningLine': self.line,
            'lastMove': self.last_move,
            'rematch': sorted(self.rematch),
        }


class CaroServer(ThreadingHTTPServer):
    def __init__(self, address):
        super().__init__(address, Handler)
        self.rooms = {}
        self.lock = threading.Lock()
        self.next_prune = 0.0

    def room(self, code):
        room = self.rooms.get(code)
        if room is not None and room.last_active < time.monotonic() - ROOM_LIFETIME:
            del self.rooms[code]
            room = None
        if room is None:
            raise ApiError(404, 'Không tìm thấy phòng. Hãy kiểm tra mã phòng.')
        return room

    def prune(self, force=False):
        now = time.monotonic()
        if not force and now < self.next_prune:
            return
        self.next_prune = now + PRUNE_INTERVAL
        cutoff = now - ROOM_LIFETIME
        for code in list(self.rooms):
            if self.rooms[code].last_active < cutoff:
                del self.rooms[code]

    def create_room(self):
        if len(self.rooms) >= MAX_ROOMS:
            self.prune(force=True)
        if len(self.rooms) >= MAX_ROOMS:
            raise ApiError(503, 'Máy chủ đang có quá nhiều phòng.')
        while True:
            code = ''.join(secrets.choice(ROOM_ALPHABET) for _ in range(6))
            if code not in self.rooms:
                room = self.rooms[code] = Room(code)
                return room


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.handle_request('GET')

    def do_POST(self):
        self.handle_request('POST')

    def handle_request(self, method):
        try:
            path = urlsplit(self.path).path
            if method == 'GET' and path in ASSETS:
                filename, content_type = ASSETS[path]
                self.send_payload(200, content_type, (WEB_ROOT / filename).read_bytes())
                return

            data = self.read_json() if method == 'POST' else {}
            with self.server.lock:
                self.server.prune()
                status, result = self.api(method, path, data)
                payload = self.encode(result)
            self.send_payload(status, 'application/json; charset=utf-8', payload)
        except ApiError as error:
            self.send_payload(
                error.status, 'application/json; charset=utf-8',
                self.encode({'error': str(error)}),
            )
        except FileNotFoundError:
            self.send_error(HTTPStatus.NOT_FOUND)
        except (BrokenPipeError, ConnectionResetError):
            return

    def api(self, method, path, data):
        if method == 'POST' and path in ('/api/rooms', '/api/join'):
            if path == '/api/rooms':
                room = self.server.create_room()
            else:
                code = data.get('code')
                if not isinstance(code, str):
                    raise ApiError(400, 'Hãy nhập mã phòng.')
                room = self.server.room(code.strip().upper())
            token = room.add_player()
            return 201, {'token': token, 'game': room.view(token)}

        parts = path.split('/')
        if len(parts) != 5 or parts[1:3] != ['api', 'rooms']:
            raise ApiError(404, 'Đường dẫn không tồn tại.')
        code, action = parts[3:]
        if (method, action) not in {('GET', 'state'), ('POST', 'move'), ('POST', 'rematch')}:
            raise ApiError(404, 'Đường dẫn không tồn tại.')

        room = self.server.room(code)
        auth = self.headers.get('Authorization', '')
        token = auth.removeprefix('Bearer ') if auth.startswith('Bearer ') else ''
        if token not in room.players:
            raise ApiError(403, 'Phiên chơi không hợp lệ.')
        player = room.players[token]
        room.last_active = time.monotonic()

        if action == 'move':
            room.move(player, data.get('row'), data.get('column'))
        elif action == 'rematch':
            room.vote_rematch(player)
        return 200, room.view(token)

    def read_json(self):
        if self.headers.get_content_type() != 'application/json':
            raise ApiError(415, 'Yêu cầu phải có nội dung JSON.')
        try:
            length = int(self.headers.get('Content-Length', ''))
            if not 0 < length <= 4096:
                raise ValueError
            self.connection.settimeout(5)
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict):
                raise ValueError
            return data
        except (ValueError, TimeoutError, RecursionError):
            raise ApiError(400, 'Dữ liệu JSON không hợp lệ.') from None

    @staticmethod
    def encode(data):
        return json.dumps(data, ensure_ascii=False).encode('utf-8')

    def send_payload(self, status, content_type, payload):
        self.send_response(status)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(payload)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.end_headers()
        self.wfile.write(payload)

    def log_request(self, code='-', size='-'):
        if not self.path.endswith('/state') or code != 200:
            super().log_request(code, size)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=8000)
    options = parser.parse_args()
    with CaroServer((options.host, options.port)) as server:
        print(f'Caro server: {server.server_address[0]}:{server.server_port}', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
