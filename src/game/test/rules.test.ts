import { describe, expect, test } from 'vitest';
import { appendAction, genNewTile, initializeNewGameHistory, makeNewTiles, seatPlayers, simulateCompleteGame, simulateOneAction } from '../generator';
import { isGameOver, replayHistory } from '../history';
import { determineFirstPlay, pointsFromPlay, searchForMoves } from '../logic';
import { Action, FirebaseGameData, GameBoard, GameHistory, GameState, NewTile, PlacedTile } from '../types';
import { toCoord, toKey } from '../util';

type Nums = [number, number, number];

const tile = (id: string): NewTile => genNewTile(id.split(',').map(Number) as Nums);

function stateWithHands(hands: string[][]): GameState {
  return {
    gameBoard: new Map(),
    playerNames: hands.map((_, i) => `P${i}`),
    isComputer: hands.map(() => false),
    computerLevels: hands.map(() => undefined),
    hands: hands.map(hand => hand.map(tile)),
    scores: hands.map(() => 0),
    drawPile: [],
    gameLog: [],
    activePlayer: 0,
    tilesDrawnThisTurn: 0,
    consecutivePasses: 0,
    lastPlay: { x: 0, y: 0 },
  };
}

// Deals exactly these hands (and leaves exactly this draw pile), then makes the opening play
function dealtGame(hands: string[][], drawPile: string[] = [], actions: Action[] = []): GameHistory {
  const dealt = hands.flat();
  return {
    startingDeck: [...dealt, ...drawPile].reverse().map(tile), // tiles are drawn from the end
    actions: [
      ...hands.map((_, i): Action => ({ actionType: 'add-player', playerName: `P${i}`, playerID: `id-${i}` })),
      ...hands.flatMap((hand, i) => hand.map((): Action => ({ actionType: 'draw', playerIndex: i }))),
      { actionType: 'init' },
      ...actions,
    ],
  };
}

const pass = (playerIndex: number): Action => ({ actionType: 'pass', playerIndex });
const end: Action = { actionType: 'end' };

function gameDataFor(numPlayers: number, players: FirebaseGameData['players'] = []): FirebaseGameData {
  return {
    gameID: 'TEST',
    numPlayers,
    gameHistory: { startingDeck: [], actions: [] },
    players,
    gameInProgress: false,
    messageHistory: { messages: [] },
  };
}

describe('opening play', () => {
  const opener = (hands: string[][]) => {
    const state = stateWithHands(hands);
    const [player, index] = determineFirstPlay(state);
    return [player, state.hands[player][index].id];
  };

  test('a triple beats a non-triple with a higher sum', () => {
    expect(opener([['4,5,5'], ['4,4,4']])).toEqual([1, '4,4,4']);
  });
  test('the largest triple opens', () => {
    expect(opener([['1,1,1', '3,3,3'], ['2,2,2', '4,5,5']])).toEqual([0, '3,3,3']);
  });
  test('triple zero opens when it is the only triple', () => {
    expect(opener([['4,5,5'], ['0,1,2', '0,0,0']])).toEqual([1, '0,0,0']);
  });
  test('without a triple, the highest sum opens', () => {
    expect(opener([['0,1,2', '3,4,4'], ['3,5,5']])).toEqual([1, '3,5,5']);
  });
  test('a tie for the highest sum goes to the player with the next highest tile', () => {
    expect(opener([['3,5,5', '0,0,1'], ['4,4,5', '2,3,4']])).toEqual([1, '4,4,5']);
  });

  test.each([
    ['5,5,5', 25],
    ['4,4,4', 22],
    ['1,1,1', 13],
    ['0,0,0', 40],
    ['2,4,5', 11],
  ])('opening with %s scores %i', (id, points) => {
    expect(replayHistory(dealtGame([[id, '0,0,1'], ['0,0,2']])).scores).toEqual([points, 0]);
  });
});

describe('bonus points', () => {
  // Only the positions matter for bonuses, so every tile here is a 0,0,0
  const blank = (x: number, y: number): PlacedTile => (x + y) % 2 === 0
    ? { newTileID: '0,0,0', orientation: 'up', topCenter: 0, bottomLeft: 0, bottomRight: 0 }
    : { newTileID: '0,0,0', orientation: 'down', bottomCenter: 0, topLeft: 0, topRight: 0 };
  const score = (coord: [number, number], others: [number, number][]) => {
    const board: GameBoard = new Map([coord, ...others].map(([x, y]) => [toKey({ x, y }), blank(x, y)]));
    return pointsFromPlay(blank(...coord), { x: coord[0], y: coord[1] }, board);
  };
  const hexAbove: [number, number][] = [[-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
  const hexDownLeft: [number, number][] = [[-2, 0], [-1, 0], [-2, -1], [-1, -1], [0, -1]];
  const hexDownRight: [number, number][] = [[1, 0], [2, 0], [0, -1], [1, -1], [2, -1]];

  test.each([
    ['above', hexAbove], ['down left', hexDownLeft], ['down right', hexDownRight],
  ])('one hexagon %s is 50, with no extra bridge bonus', (_, others) => {
    expect(score([0, 0], others)).toEqual([50, 1, false]);
  });
  test('two hexagons in one move is 100', () => {
    expect(score([0, 0], [...hexAbove, ...hexDownLeft])).toEqual([100, 2, false]);
  });
  test('three hexagons in one move is 150', () => {
    expect(score([0, 0], [...hexAbove, ...hexDownLeft, ...hexDownRight])).toEqual([150, 3, false]);
  });
  test('two hexagons with a down-pointing tile is 100', () => {
    const flip = ([x, y]: [number, number]): [number, number] => [x, 1 - y];
    expect(score([0, 1], [...hexAbove, ...hexDownLeft].map(flip))).toEqual([100, 2, false]);
  });
  test('a side plus the tile across the opposite point is a 40 point bridge', () => {
    expect(score([0, 0], [[0, -1], [0, 1]])).toEqual([40, 0, true]);
    expect(score([0, 1], [[0, 2], [0, 0]])).toEqual([40, 0, true]);
  });
  test('a tile touching the opposite point at an angle does not make a bridge', () => {
    expect(score([0, 0], [[0, -1], [-1, 1]])).toEqual([0, 0, false]);
    expect(score([0, 1], [[0, 2], [1, 0]])).toEqual([0, 0, false]);
  });
  test('an ordinary placement has no bonus', () => {
    expect(score([0, 0], [[0, -1]])).toEqual([0, 0, false]);
  });
});

describe('drawing penalties', () => {
  test('three failed draws cost 25 points in total', () => {
    const history = dealtGame([['5,5,5', '4,4,4'], ['0,0,0']], ['0,0,1', '0,0,2', '0,0,3'], [
      { actionType: 'draw', playerIndex: 1 },
      { actionType: 'draw', playerIndex: 1 },
      { actionType: 'draw', playerIndex: 1 },
      pass(1),
    ]);
    const state = replayHistory(history);
    expect(state.scores).toEqual([25, -25]);
    expect(state.hands[1].length).toBe(4);
    expect(state.activePlayer).toBe(0);
  });
});

describe('end of the round', () => {
  test('when blocked, only the lowest hand gains, by its difference from each other hand', () => {
    // The example from the How to Play screen: hands of 23, 15 and 27 give B a bonus of 8 + 12 = 20.
    const hands = [
      ['5,5,5', '4,5,5', '0,4,5'],            // opens for 25, left with 23
      ['3,5,5', '0,1,1'],                     // left with 15
      ['3,4,5', '4,4,5', '0,0,2'],            // left with 27
    ];
    const before = replayHistory(dealtGame(hands));
    const after = replayHistory(dealtGame(hands, [], [end]));
    expect(before.scores).toEqual([25, 0, 0]);
    expect(after.scores).toEqual([25, 20, 0]);
  });
  test('when blocked, players tied for the lowest hand each gain', () => {
    const hands = [['5,5,5', '0,1,1'], ['0,0,2'], ['3,4,5']];
    expect(replayHistory(dealtGame(hands, [], [end])).scores).toEqual([35, 10, 0]);
  });
  test('going out earns 25 plus every tile left in other hands', () => {
    const hands = [['5,5,5'], ['0,0,2'], ['3,4,5']];
    expect(replayHistory(dealtGame(hands, [], [end])).scores).toEqual([25 + 25 + 14, 0, 0]);
  });
  test('a tied game names every winner', () => {
    // Opening with 4,5,5 scores 14, then hands of 15 and 1 give the other player a bonus of 14
    const tied = replayHistory(dealtGame([['4,5,5', '3,4,4', '0,0,4'], ['0,0,1']], [], [end]));
    expect(tied.scores).toEqual([14, 14]);
    expect(tied.gameLog[tied.gameLog.length - 1]).toBe('Game over. P0 and P1 tie!');
  });

  test('the round is over once everyone has passed and nobody can play, even with tiles left to draw', () => {
    const history = dealtGame([['5,5,5', '4,4,4'], ['0,0,0']], ['0,0,1'], [pass(1)]);
    expect(isGameOver(replayHistory(history))).toBe(false);
    expect(isGameOver(replayHistory(appendAction(history, pass(0))))).toBe(true);
  });
  test('a solo game continues after a pass until the draw pile is empty', () => {
    const blocked = (drawPile: string[]) => replayHistory(dealtGame([['5,5,5', '0,0,0']], drawPile, [pass(0)]));
    expect(isGameOver(blocked(['0,0,1']))).toBe(false);
    expect(isGameOver(blocked([]))).toBe(true);
  });
  test('passing with a playable tile does not end the round while tiles remain', () => {
    const state = replayHistory(dealtGame([['5,5,5', '4,5,5'], ['0,0,0']], ['0,0,1'], [pass(1), pass(0)]));
    expect(isGameOver(state)).toBe(false);
  });
  test('a player who places their last tile ends the round straight away', () => {
    const history = dealtGame([['5,5,5', '0,0,0'], ['4,5,5']]);
    const move = searchForMoves([tile('4,5,5')], replayHistory(history).gameBoard)[0];
    const next = appendAction(history, { actionType: 'play', playerIndex: 1, tilePlayed: move.placedTile, coord: move.coord });
    expect(next.actions[next.actions.length - 1]).toEqual(end);
    expect(replayHistory(next).scores).toEqual([25, 14 + 25]);
  });
});

describe('invalid and unusual games', () => {
  test('playing a tile the player does not hold is ignored', () => {
    const history = dealtGame([['5,5,5', '0,0,0'], ['0,0,1', '0,0,2']]);
    const move = searchForMoves([tile('4,5,5')], replayHistory(history).gameBoard)[0];
    const state = replayHistory({
      ...history,
      actions: [...history.actions, { actionType: 'play', playerIndex: 1, tilePlayed: move.placedTile, coord: move.coord }],
    });
    expect(state.hands[1].map(t => t.id)).toEqual(['0,0,1', '0,0,2']);
    expect(state.gameBoard.size).toBe(1);
    expect(state.scores).toEqual([25, 0]);
    expect(state.activePlayer).toBe(1);
  });

  test('a person whose name starts with "Computer" is not played automatically', () => {
    const data = gameDataFor(2, [
      { localPlayerID: 'a', playerName: 'Computer Whiz', playerType: 'human' },
    ]);
    const state = replayHistory(initializeNewGameHistory(data));
    expect(state.isComputer).toEqual([false, true]);
  });

  test('someone who watched a game takes a seat in the next one if there is room', () => {
    const players: FirebaseGameData['players'] = [
      { localPlayerID: 'a', playerName: 'A', playerType: 'human' },
      { localPlayerID: 'b', playerName: 'B', playerType: 'spectator' },
      { localPlayerID: 'c', playerName: 'C', playerType: 'spectator' },
    ];
    expect(seatPlayers(gameDataFor(2, players)).players.map(p => p.playerType)).toEqual(['human', 'human', 'spectator']);
  });
});

test('the shuffle does not favor any position', () => {
  const trials = 20000;
  const counts = new Map<string, number>();
  for (let i = 0; i < trials; i++) {
    const id = makeNewTiles()[0].id;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const expected = trials / 56;
  const chiSquared = [...counts.values()].reduce((sum, n) => sum + (n - expected) ** 2 / expected, 0)
    + (56 - counts.size) * expected;
  // 55 degrees of freedom: a fair shuffle exceeds 115 about 4 times in a million
  expect(chiSquared).toBeLessThan(115);
});

// Independent check of the geometry: name each corner of each tile as a point on the
// triangular grid. All tiles meeting at a point must show the same number there.
function corners(x: number, y: number, placed: PlacedTile): [string, number][] {
  return placed.orientation === 'up'
    ? [[`${x},${y + 1}`, placed.topCenter], [`${x - 1},${y}`, placed.bottomLeft], [`${x + 1},${y}`, placed.bottomRight]]
    : [[`${x},${y}`, placed.bottomCenter], [`${x - 1},${y + 1}`, placed.topLeft], [`${x + 1},${y + 1}`, placed.topRight]];
}

describe('complete simulated games', () => {
  test.each([1, 2, 3, 4, 5, 6])('%i player games are legal from start to finish', numPlayers => {
    for (let game = 0; game < 15; game++) {
      const history = simulateCompleteGame(initializeNewGameHistory(gameDataFor(numPlayers)));
      expect(history.actions.filter(a => a.actionType === 'end').length).toBe(1);
      expect(history.actions[history.actions.length - 1].actionType).toBe('end');

      const state = replayHistory(history);
      const ids = [
        ...state.hands.flat().map(t => t.id),
        ...state.drawPile.map(t => t.id),
        ...[...state.gameBoard.values()].map(t => t.newTileID),
      ];
      expect(ids.length).toBe(56);
      expect(new Set(ids).size).toBe(56);

      const points = new Map<string, Set<number>>();
      const tilesAt = new Map<string, number>();
      state.gameBoard.forEach((placed, key) => {
        const { x, y } = toCoord(key);
        expect(placed.orientation).toBe((x + y) % 2 === 0 ? 'up' : 'down');
        corners(x, y, placed).forEach(([point, n]) => {
          points.set(point, (points.get(point) ?? new Set()).add(n));
          tilesAt.set(point, (tilesAt.get(point) ?? 0) + 1);
        });
      });
      points.forEach(numbers => expect(numbers.size).toBe(1));

      // Every point surrounded by six tiles is one hexagon, and each must have been scored once
      const board: GameBoard = new Map();
      let hexagons = 0;
      const replayed = replayHistory({ ...history, actions: history.actions.slice(0, history.actions.findIndex(a => a.actionType === 'init') + 1) });
      replayed.gameBoard.forEach((placed, key) => board.set(key, placed));
      history.actions.forEach(action => {
        if (action.actionType === 'play') {
          board.set(toKey(action.coord), action.tilePlayed);
          hexagons += pointsFromPlay(action.tilePlayed, action.coord, board)[1];
        }
      });
      expect(hexagons).toBe([...tilesAt.values()].filter(n => n === 6).length);
    }
  });

  test('stepping one action at a time also finishes, with people drawing and passing', () => {
    const data = gameDataFor(3, [{ localPlayerID: 'a', playerName: 'A', playerType: 'human' }]);
    for (let game = 0; game < 15; game++) {
      let history = initializeNewGameHistory(data);
      for (let i = 0; i < 500 && history.actions[history.actions.length - 1].actionType !== 'end'; i++) {
        history = simulateOneAction(history);
      }
      expect(history.actions[history.actions.length - 1].actionType).toBe('end');
      expect(simulateOneAction(history).actions).toEqual(history.actions);
    }
  });
});
