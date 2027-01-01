import { describe, expect, test } from 'vitest';
import { COMPUTER_LEVELS, DEFAULT_COMPUTER_LEVEL, chooseMove, determineAction, viewForPlayer } from '../computer';
import { appendAction, initializeNewGameHistory, makeNewTiles, simulateCompleteGame } from '../generator';
import { replayHistory } from '../history';
import { pointsFromPlay, searchForMoves } from '../logic';
import { Simulator, TILE_IDS, seededRandom, tileIndex, toCell } from '../simulator';
import { ComputerLevel, GameHistory, GameState } from '../types';

const levels = COMPUTER_LEVELS.map(({ level }) => level);

function newGame(numPlayers: number, computerLevel?: ComputerLevel): GameHistory {
  return initializeNewGameHistory({
    gameID: 'TEST',
    numPlayers,
    gameHistory: { startingDeck: [], actions: [] },
    players: [],
    gameInProgress: true,
    ...(computerLevel && { computerLevel }),
    messageHistory: { messages: [] },
  });
}

// The state before each action of a finished game, from the opening tile on
function statesOf(history: GameHistory): GameState[] {
  const start = history.actions.findIndex(action => action.actionType === 'init') + 1;
  return history.actions.slice(start).map((_, i) =>
    replayHistory({ ...history, actions: history.actions.slice(0, start + i) }));
}

const choices = (state: GameState) => searchForMoves(state.hands[state.activePlayer], state.gameBoard);
const pointsFor = (state: GameState, move: ReturnType<typeof choices>[number]) =>
  pointsFromPlay(move.placedTile, move.coord, state.gameBoard)[0];

describe('the fast simulator follows the same rules as the game', () => {
  const placements = (simulator: Simulator) => {
    const found: string[] = [];
    simulator.forEachPlacement((cell, tile, points) => found.push(`${cell} ${TILE_IDS[tile]} ${points}`));
    return found.sort();
  };

  test('it finds the same moves and points, and taking a tile back restores the board', () => {
    const allTiles = makeNewTiles();
    for (let game = 0; game < 5; game++) {
      const states = statesOf(simulateCompleteGame(newGame(2)));
      states.forEach((state, i) => {
        const simulator = new Simulator(state.gameBoard);
        const moves = searchForMoves(allTiles, state.gameBoard);
        const expected = moves.map(move => `${toCell(move.coord)} ${move.newTile.id} ${pointsFor(state, move)}`).sort();
        expect(placements(simulator)).toEqual(expected);

        const move = moves[i % moves.length];
        simulator.place(toCell(move.coord), tileIndex(move.newTile.id));
        expect(placements(simulator)).toEqual(
          placements(new Simulator(new Map([...state.gameBoard, [`${move.coord.x},${move.coord.y}`, move.placedTile]]))));
        simulator.takeBack(toCell(move.coord));
        expect(placements(simulator)).toEqual(expected);
      });
    }
  });

  // While each turn has a single best move, playing out the round must match the real game exactly
  test.each([2, 3, 4, 6])('it reaches the same final scores with %i players', numPlayers => {
    let compared = 0;
    for (let game = 0; game < 25; game++) {
      const history = simulateCompleteGame(newGame(numPlayers, 'medium'));
      const finalScores = replayHistory(history).scores;
      const states = statesOf(history).slice(0, -1); // the last action only adds the end bonus
      for (const state of states.reverse()) {
        const points = choices(state).map(move => pointsFor(state, move));
        if (points.filter(p => p === Math.max(...points)).length > 1) break;
        if (state.tilesDrawnThisTurn > 0) continue;

        const owner = new Int8Array(56).fill(-1);
        state.hands.forEach((hand, player) => hand.forEach(tile => { owner[tileIndex(tile.id)] = player; }));
        const drawPile = state.drawPile.map(tile => tileIndex(tile.id)).reverse();
        const scores = [...state.scores];
        new Simulator(state.gameBoard).playOut(owner, drawPile, scores, state.activePlayer, seededRandom(1));
        if (state.consecutivePasses === 0) {
          expect(scores).toEqual(finalScores);
          compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(20);
  });
});

describe('computer levels', () => {
  const positions = Array.from({ length: 3 }, () => statesOf(simulateCompleteGame(newGame(3))))
    .flat()
    .filter(state => choices(state).length > 1);

  test.each(levels)('%s never uses tiles it could not see', level => {
    positions.forEach(state => {
      const me = state.activePlayer;
      // Deal the hidden tiles again: same number in each hand, but different tiles
      const hidden = [...state.hands.filter((_, i) => i !== me).flat(), ...state.drawPile].reverse();
      const hands = state.hands.map((hand, i) => i === me ? hand : hidden.splice(0, hand.length));
      const redealt: GameState = { ...state, hands, drawPile: hidden };
      const withLevel = (s: GameState) => ({ ...s, computerLevels: s.hands.map(() => level) });
      expect(determineAction(withLevel(redealt), me)).toEqual(determineAction(withLevel(state), me));
    });
  });

  test('medium always takes the most points', () => {
    positions.forEach(state => {
      const move = chooseMove(viewForPlayer(state, state.activePlayer), 'medium')!;
      expect(pointsFor(state, move)).toBe(Math.max(...choices(state).map(choice => pointsFor(state, choice))));
    });
  });

  test.each(levels.flatMap(level => [1, 2, 4, 6].map(n => [level, n] as const)))(
    '%s plays a legal game with %i players', (level, numPlayers) => {
      let history = newGame(numPlayers, level);
      while (history.actions[history.actions.length - 1].actionType !== 'end') {
        const state = replayHistory(history);
        const action = determineAction(state, state.activePlayer);
        if (action.actionType === 'play') {
          expect(choices(state).map(move => [move.coord, move.placedTile])).toContainEqual([action.coord, action.tilePlayed]);
        } else {
          expect(choices(state)).toEqual([]);
        }
        history = appendAction(history, action);
      }
    });

  test('the chosen level is saved with the game, and games without one use the default', () => {
    expect(replayHistory(newGame(2, 'expert')).computerLevels).toEqual(['expert', 'expert']);
    const old = newGame(2, 'expert');
    old.actions.forEach(action => { if (action.actionType === 'add-player') delete action.computerLevel; });
    expect(replayHistory(old).computerLevels).toEqual([DEFAULT_COMPUTER_LEVEL, DEFAULT_COMPUTER_LEVEL]);
  });
});
