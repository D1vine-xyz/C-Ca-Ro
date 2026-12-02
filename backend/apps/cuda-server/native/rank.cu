// Jobs are packed as six int32 values: offset, height, width, move, side, flags.
struct Job {
  int offset, height, width, move, side, flags;
};

constexpr int allowOverline = 1;
constexpr int blockBothEnds = 2;
constexpr int wall = 4;
constexpr int inspectReplies = 8;
constexpr int expanding = 16;
constexpr int mate = 1000000;
constexpr int blockSize = 128;

__device__ int at(const unsigned char* board, const Job& job, int row, int col, int reply) {
  if (row < 0 || row >= job.height || col < 0 || col >= job.width) return -1;
  int index = row * job.width + col;
  return index == reply ? 3 - job.side : board[index];
}

__device__ bool win_on_axis(
    const unsigned char* board, const Job& job, int row, int col, int side,
    int dr, int dc, int reply, bool wall_blocks) {
  int start = -1, end = 1;
  while (at(board, job, row + dr * start, col + dc * start, reply) == side) --start;
  while (at(board, job, row + dr * end, col + dc * end, reply) == side) ++end;
  const int length = end - start - 1;
  if (length < 5 || (length > 5 && !(job.flags & allowOverline))) return false;
  if (!(job.flags & blockBothEnds)) return true;
  const int before = at(board, job, row + dr * start, col + dc * start, reply);
  const int after = at(board, job, row + dr * end, col + dc * end, reply);
  const int opponent = 3 - side;
  return !((before == opponent || (before < 0 && wall_blocks)) &&
           (after == opponent || (after < 0 && wall_blocks)));
}

__device__ int evaluate(const unsigned char* board, const Job& job, int move, int side, int reply) {
  const int row = move / job.width, col = move % job.width;
  const int axes[4][2] = {{0, 1}, {1, 0}, {1, 1}, {1, -1}};
  int score = 0;
  const bool wall_blocks = (job.flags & wall) && !(reply >= 0 && (job.flags & expanding));
  for (int axis = 0; axis < 4; ++axis) {
    const int dr = axes[axis][0], dc = axes[axis][1];
    if (win_on_axis(board, job, row, col, side, dr, dc, reply, wall_blocks)) return mate;
    int best = 0;
    for (int start = -4; start <= 0; ++start) {
      int count = 0, empty = 0;
      for (int pos = start; pos < start + 5; ++pos) {
        const int cell = at(board, job, row + pos * dr, col + pos * dc, reply);
        count += cell == side;
        empty += cell == 0;
      }
      if (count + empty != 5) continue;
      const int before = at(board, job, row + (start - 1) * dr, col + (start - 1) * dc, reply);
      const int after = at(board, job, row + (start + 5) * dr, col + (start + 5) * dc, reply);
      const int openings = (before == 0) + (after == 0);
      const int weight = count == 4 ? 2300 : count == 3 ? 480 : count == 2 ? 62 : 6;
      const int value = weight + openings * weight / 3;
      if (value > best) best = value;
    }
    score += best;
  }
  return score;
}

extern "C" __global__ void rank_moves(const unsigned char* packed, const Job* jobs, int* results) {
  const Job job = jobs[blockIdx.x];
  const int tile_start = blockIdx.y * blockSize;
  if (tile_start >= job.height * job.width || (!(job.flags & inspectReplies) && blockIdx.y > 0)) return;
  const unsigned char* board = packed + job.offset;
  __shared__ int candidates[blockSize];
  __shared__ int opening;
  if (threadIdx.x == 0) opening = evaluate(board, job, job.move, job.side, -1);
  __syncthreads();

  if (opening == mate || !(job.flags & inspectReplies)) {
    if (threadIdx.x == 0) atomicMin(&results[blockIdx.x], opening);
    return;
  }

  int worst = 2 * mate;
  const int reply = tile_start + threadIdx.x;
  if (reply < job.height * job.width && board[reply] == 0) {
    const int enemy = evaluate(board, job, reply, 3 - job.side, reply);
    const int score = enemy == mate ? -mate : evaluate(board, job, job.move, job.side, reply) - enemy;
    if (score < worst) worst = score;
  }
  candidates[threadIdx.x] = worst;
  __syncthreads();
  for (int stride = blockSize / 2; stride > 0; stride /= 2) {
    if (threadIdx.x < stride && candidates[threadIdx.x + stride] < candidates[threadIdx.x]) {
      candidates[threadIdx.x] = candidates[threadIdx.x + stride];
    }
    __syncthreads();
  }
  if (threadIdx.x == 0) atomicMin(&results[blockIdx.x], candidates[0]);
}
