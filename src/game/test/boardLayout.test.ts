import { describe, expect, test } from 'vitest';
import { fitBoard, tilePosition, TileSize } from '../boardLayout';
import { getAvailableCoords } from '../logic';
import { GameBoard, PlacedTile } from '../types';
import { toCoord, toKey } from '../util';

const tile: TileSize = { width: 100, height: 86.6, stepX: 48, stepY: 84.48 };

function boardWithTilesAt(...coords: [number, number][]): GameBoard {
  return new Map(coords.map(([x, y]): [string, PlacedTile] => [
    toKey({ x, y }),
    (x + y) % 2 === 0
      ? { newTileID: '0,0,0', orientation: 'up', topCenter: 0, bottomLeft: 0, bottomRight: 0 }
      : { newTileID: '0,0,0', orientation: 'down', bottomCenter: 0, topLeft: 0, topRight: 0 },
  ]));
}

// Edges of everything that could be drawn on the board, in pixels from the bottom left of the space
function edges(board: GameBoard, space: { width: number, height: number }) {
  const view = fitBoard(board, tile, space);
  const corners = [...Array.from(board.keys()).map(toCoord), ...getAvailableCoords(board)]
    .map(coord => tilePosition(coord, tile));
  return {
    left: Math.min(...corners.map(c => view.x + view.scale * c.left)),
    right: Math.max(...corners.map(c => view.x + view.scale * (c.left + tile.width))),
    bottom: Math.min(...corners.map(c => view.y + view.scale * c.bottom)),
    top: Math.max(...corners.map(c => view.y + view.scale * (c.bottom + tile.height))),
  };
}

const longRow = Array.from({ length: 30 }, (_, i): [number, number] => [i - 5, 0]);
const tallColumn = Array.from({ length: 12 }, (_, i): [number, number][] => [[0, i - 9], [1, i - 9]]).flat();

describe('fitBoard', () => {
  test('keeps a small board at full size, in the center', () => {
    const space = { width: 800, height: 500 };
    const board = boardWithTilesAt([0, 0], [1, 0]);
    expect(fitBoard(board, tile, space).scale).toBe(1);
    const { left, right, bottom, top } = edges(board, space);
    expect((left + right) / 2).toBeCloseTo(400);
    expect((bottom + top) / 2).toBeCloseTo(250);
  });

  test.each([
    ['wide', longRow],
    ['tall', tallColumn],
  ])('zooms out until a %s board and its open spots fit', (_, coords) => {
    const space = { width: 370, height: 400 };
    const board = boardWithTilesAt(...coords);
    expect(fitBoard(board, tile, space).scale).toBeLessThan(1);
    const { left, right, bottom, top } = edges(board, space);
    expect(left).toBeGreaterThanOrEqual(0);
    expect(bottom).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(space.width);
    expect(top).toBeLessThanOrEqual(space.height);
  });

  test('handles an empty board and a space with no room', () => {
    expect(fitBoard(new Map(), tile, { width: 800, height: 500 }).scale).toBe(1);
    expect(fitBoard(boardWithTilesAt([0, 0]), tile, { width: 0, height: 0 }).scale).toBe(0);
  });
});
