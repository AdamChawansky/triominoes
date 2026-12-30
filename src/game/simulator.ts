// A compact copy of the board that can place and take back tiles very quickly, so a computer player
// can imagine thousands of games before it moves. The rules themselves live in logic.ts and history.ts.
// computer.test.ts checks that the two agree.
import { MAX_DRAW } from "./logic";
import { Coordinate, GameBoard } from "./types";
import { toCoord } from "./util";

const SIZE = 128; // 56 tiles in a straight line still fit on either side of the center
const NOBODY = -1;

// Tiles are numbered 0 to 55 here, in the order (0,0,0), (0,0,1), ... (5,5,5)
export const TILE_IDS: string[] = [];
export const TILE_VALUES: number[] = [];
// The tile showing a, b, c clockwise is TILE_SHOWING[36a + 6b + c], or -1 if there isn't one
const TILE_SHOWING = new Int8Array(216).fill(-1);

for (let i = 0; i <= 5; i++) {
  for (let j = i; j <= 5; j++) {
    for (let k = j; k <= 5; k++) {
      const tile = TILE_IDS.length;
      TILE_IDS.push([i, j, k].join(','));
      TILE_VALUES.push(i + j + k);
      TILE_SHOWING[36 * i + 6 * j + k] = tile;
      TILE_SHOWING[36 * j + 6 * k + i] = tile;
      TILE_SHOWING[36 * k + 6 * i + j] = tile;
    }
  }
}

export const TILE_COUNT = TILE_IDS.length;
const TILE_INDEX = new Map(TILE_IDS.map((id, index) => [id, index]));

export function tileIndex(id: string): number {
  return TILE_INDEX.get(id)!;
}

export function toCell(coord: Coordinate): number {
  return (coord.y + SIZE / 2) * SIZE + coord.x + SIZE / 2;
}

export type Random = () => number; // 0 <= n < 1, like Math.random

// The same seed always gives the same numbers (mulberry32)
export function seededRandom(seed: number): Random {
  let state = seed | 0;
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// From a cell to the row its single point faces: SIZE for a tile that points up, -SIZE for one that points down
const TOWARD_POINT = new Int16Array(SIZE * SIZE);
for (let cell = 0; cell < SIZE * SIZE; cell++) {
  TOWARD_POINT[cell] = (cell % SIZE + Math.floor(cell / SIZE)) % 2 === 0 ? SIZE : -SIZE;
}

// The three points of a cell going clockwise from its single point, numbered like the cells.
// Up:   (x, y+1), (x+1, y), (x-1, y)
// Down: (x, y), (x-1, y+1), (x+1, y+1)
const POINT_1 = new Int16Array(SIZE * SIZE);
const POINT_2 = new Int16Array(SIZE * SIZE);
const POINT_3 = new Int16Array(SIZE * SIZE);
for (let cell = 0; cell < SIZE * SIZE; cell++) {
  const up = TOWARD_POINT[cell] === SIZE;
  POINT_1[cell] = up ? cell + SIZE : cell;
  POINT_2[cell] = up ? cell + 1 : cell + SIZE - 1;
  POINT_3[cell] = up ? cell - 1 : cell + SIZE + 1;
}

export class Simulator {
  // The number showing at each point of the triangular grid (-1 if none), and how many tiles touch it
  private numbers = new Int8Array(SIZE * SIZE).fill(-1);
  private touching = new Uint8Array(SIZE * SIZE);
  private filled = new Uint8Array(SIZE * SIZE);
  // Empty cells next to a tile, and where each one is in that list (-1 if it isn't)
  private open: number[] = [];
  private openIndex = new Int16Array(SIZE * SIZE).fill(-1);

  // Set by findBestMove
  bestCell = -1;
  bestTile = -1;
  bestPoints = -1;

  constructor(gameBoard: GameBoard) {
    gameBoard.forEach((placed, key) => {
      const cell = toCell(toCoord(key));
      if (placed.orientation === 'up') {
        this.fill(cell, placed.topCenter, placed.bottomRight, placed.bottomLeft);
      } else {
        this.fill(cell, placed.bottomCenter, placed.topLeft, placed.topRight);
      }
    });
  }

  private openIfEmpty(cell: number) {
    if (this.filled[cell] === 0 && this.openIndex[cell] === -1) {
      this.openIndex[cell] = this.open.length;
      this.open.push(cell);
    }
  }

  private removeOpen(cell: number) {
    const index = this.openIndex[cell];
    if (index === -1) return;
    const last = this.open.pop()!;
    if (last !== cell) {
      this.open[index] = last;
      this.openIndex[last] = index;
    }
    this.openIndex[cell] = -1;
  }

  private closeIfAlone(cell: number) {
    if (!this.hasNeighbor(cell)) this.removeOpen(cell);
  }

  private hasNeighbor(cell: number): boolean {
    return (this.filled[cell - 1] | this.filled[cell + 1] | this.filled[cell - TOWARD_POINT[cell]]) === 1;
  }

  private fill(cell: number, a: number, b: number, c: number) {
    const point1 = POINT_1[cell], point2 = POINT_2[cell], point3 = POINT_3[cell];
    this.numbers[point1] = a;
    this.numbers[point2] = b;
    this.numbers[point3] = c;
    this.touching[point1]++;
    this.touching[point2]++;
    this.touching[point3]++;
    this.filled[cell] = 1;
    this.removeOpen(cell);
    this.openIfEmpty(cell - 1);
    this.openIfEmpty(cell + 1);
    this.openIfEmpty(cell - TOWARD_POINT[cell]);
  }

  // Place a tile that is known to fit
  place(cell: number, tile: number) {
    let a = this.numbers[POINT_1[cell]], b = this.numbers[POINT_2[cell]], c = this.numbers[POINT_3[cell]];
    if (a < 0) {
      a = 0;
      while (TILE_SHOWING[36 * a + 6 * b + c] !== tile) a++;
    } else if (b < 0) {
      b = 0;
      while (TILE_SHOWING[36 * a + 6 * b + c] !== tile) b++;
    } else if (c < 0) {
      c = 0;
      while (TILE_SHOWING[36 * a + 6 * b + c] !== tile) c++;
    }
    this.fill(cell, a, b, c);
  }

  // Take back a tile. Tiles must come off in the reverse of the order they went on.
  takeBack(cell: number) {
    const point1 = POINT_1[cell], point2 = POINT_2[cell], point3 = POINT_3[cell];
    if (--this.touching[point1] === 0) this.numbers[point1] = -1;
    if (--this.touching[point2] === 0) this.numbers[point2] = -1;
    if (--this.touching[point3] === 0) this.numbers[point3] = -1;
    this.filled[cell] = 0;
    this.closeIfAlone(cell - 1);
    this.closeIfAlone(cell + 1);
    this.closeIfAlone(cell - TOWARD_POINT[cell]);
    if (this.hasNeighbor(cell)) this.openIfEmpty(cell);
  }

  // 50 for each hexagon completed, or 40 for a bridge
  private bonus(cell: number): number {
    const f = this.filled;
    const v = TOWARD_POINT[cell];
    const left = f[cell - 1], right = f[cell + 1], base = f[cell - v];
    const hexagons =
      (left & right & f[cell + v - 1] & f[cell + v] & f[cell + v + 1]) +
      (left & base & f[cell - 2] & f[cell - v - 2] & f[cell - v - 1]) +
      (right & base & f[cell + 2] & f[cell - v + 1] & f[cell - v + 2]);
    if (hexagons > 0) return 50 * hexagons;
    return (base & f[cell + v]) | (right & f[cell - v - 2]) | (left & f[cell - v + 2]) ? 40 : 0;
  }

  // Calls visit for every tile that could be placed somewhere, whoever has it
  forEachPlacement(visit: (cell: number, tile: number, points: number) => void) {
    for (const cell of this.open) {
      const a = this.numbers[POINT_1[cell]], b = this.numbers[POINT_2[cell]], c = this.numbers[POINT_3[cell]];
      // A cell next to a tile has at least two numbers already. If the third is missing, any number can go there.
      const step = a < 0 ? 36 : b < 0 ? 6 : c < 0 ? 1 : 0;
      let index = 36 * (a < 0 ? 0 : a) + 6 * (b < 0 ? 0 : b) + (c < 0 ? 0 : c);
      let bonus = -1;
      for (let n = step ? 6 : 1; n > 0; n--, index += step) {
        const tile = TILE_SHOWING[index];
        if (tile === -1) continue;
        if (bonus === -1) bonus = this.bonus(cell);
        visit(cell, tile, TILE_VALUES[tile] + bonus);
      }
    }
  }

  // Finds the move worth the most points right now, choosing at random between equals.
  // This is forEachPlacement written out in full, because nearly all of the time goes here.
  private findBestMove(owner: Int8Array, player: number, random: Random): boolean {
    this.bestPoints = -1;
    let equals = 0;
    for (let i = 0; i < this.open.length; i++) {
      const cell = this.open[i];
      const a = this.numbers[POINT_1[cell]], b = this.numbers[POINT_2[cell]], c = this.numbers[POINT_3[cell]];
      const step = a < 0 ? 36 : b < 0 ? 6 : c < 0 ? 1 : 0;
      let index = 36 * (a < 0 ? 0 : a) + 6 * (b < 0 ? 0 : b) + (c < 0 ? 0 : c);
      let bonus = -1;
      for (let n = step ? 6 : 1; n > 0; n--, index += step) {
        const tile = TILE_SHOWING[index];
        if (tile === -1 || owner[tile] !== player) continue;
        if (bonus === -1) bonus = this.bonus(cell);
        const worth = TILE_VALUES[tile] + bonus;
        if (worth > this.bestPoints) {
          this.bestPoints = worth;
          this.bestCell = cell;
          this.bestTile = tile;
          equals = 1;
        } else if (worth === this.bestPoints && random() * ++equals < 1) {
          this.bestCell = cell;
          this.bestTile = tile;
        }
      }
    }
    return this.bestPoints >= 0;
  }

  // Plays the round to its end with everyone taking the most points they can each turn, adds the points
  // to scores, and puts the board back as it was. owner says who holds each tile and is used up.
  // drawPile is only read.
  playOut(owner: Int8Array, drawPile: number[], scores: number[], firstPlayer: number, random: Random) {
    const numPlayers = scores.length;
    const tilesHeld = new Array(numPlayers).fill(0);
    const pointsHeld = new Array(numPlayers).fill(0);
    for (let tile = 0; tile < TILE_COUNT; tile++) {
      if (owner[tile] !== NOBODY) {
        tilesHeld[owner[tile]]++;
        pointsHeld[owner[tile]] += TILE_VALUES[tile];
      }
    }

    const placed: number[] = [];
    let drawn = 0;
    let passes = 0;
    let wentOut = tilesHeld.indexOf(0);
    // Once everyone passes in a row nobody can play, because the board hasn't changed
    for (let player = firstPlayer; wentOut === -1 && passes < numPlayers; player = (player + 1) % numPlayers) {
      let canPlay = this.findBestMove(owner, player, random);
      for (let draws = 0; !canPlay && draws < MAX_DRAW && drawn < drawPile.length; draws++) {
        const tile = drawPile[drawn++];
        owner[tile] = player;
        tilesHeld[player]++;
        pointsHeld[player] += TILE_VALUES[tile];
        scores[player] -= 5;
        canPlay = this.findBestMove(owner, player, random);
      }
      if (canPlay) {
        const tile = this.bestTile;
        this.place(this.bestCell, tile);
        placed.push(this.bestCell);
        owner[tile] = NOBODY;
        pointsHeld[player] -= TILE_VALUES[tile];
        scores[player] += this.bestPoints;
        passes = 0;
        if (--tilesHeld[player] === 0) wentOut = player;
      } else {
        scores[player] -= 10;
        passes++;
      }
    }

    const lowest = Math.min(...pointsHeld);
    const total = pointsHeld.reduce((sum, points) => sum + points, 0);
    for (let player = 0; player < numPlayers; player++) {
      if (wentOut !== -1) {
        if (player === wentOut) scores[player] += 25 + total;
      } else if (pointsHeld[player] === lowest) {
        scores[player] += total - lowest * numPlayers;
      }
    }

    while (placed.length > 0) this.takeBack(placed.pop()!);
  }
}
