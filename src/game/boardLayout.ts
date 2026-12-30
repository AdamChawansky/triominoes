import { getAvailableCoords } from './logic';
import { Coordinate, GameBoard } from './types';
import { toCoord } from './util';

export type Size = {
  width: number;
  height: number;
}

// The size of one tile at full zoom, and the distance between neighboring tiles
export type TileSize = Size & {
  stepX: number;
  stepY: number;
}

// Where the origin of the board goes, in pixels from the bottom left of the space, and how far to zoom out
export type BoardView = {
  scale: number;
  x: number;
  y: number;
}

// Gap to leave between the outermost tiles and the edge of the space
const MARGIN = 4;

// Bottom left corner of a tile at full zoom, measured from the origin of the board
export function tilePosition(coord: Coordinate, tile: TileSize): { left: number, bottom: number } {
  return {
    left: coord.x * tile.stepX,
    bottom: coord.y * tile.stepY,
  };
}

// Centers the board in its space, zooming out only when it's too big to fit at full size.
// Leaves room for every open spot around the tiles, so selecting a tile never moves the board.
export function fitBoard(gameBoard: GameBoard, tile: TileSize, space: Size): BoardView {
  const coords = [...Array.from(gameBoard.keys()).map(toCoord), ...getAvailableCoords(gameBoard)];
  if (coords.length === 0) {
    return { scale: 1, x: 0, y: 0 };
  }

  const corners = coords.map(coord => tilePosition(coord, tile));
  const left = Math.min(...corners.map(corner => corner.left));
  const right = Math.max(...corners.map(corner => corner.left)) + tile.width;
  const bottom = Math.min(...corners.map(corner => corner.bottom));
  const top = Math.max(...corners.map(corner => corner.bottom)) + tile.height;

  const scale = Math.max(0, Math.min(
    1,
    (space.width - 2 * MARGIN) / (right - left),
    (space.height - 2 * MARGIN) / (top - bottom),
  ));

  return {
    scale,
    x: space.width / 2 - scale * (left + right) / 2,
    y: space.height / 2 - scale * (bottom + top) / 2,
  };
}
