import { MAX_DRAW, pointsFromPlay, searchForMoves } from "./logic";
import { Random, Simulator, TILE_COUNT, TILE_VALUES, seededRandom, tileIndex, toCell } from "./simulator";
import { Action, ComputerLevel, GameBoard, GameState, NewTile, PotentialMove } from "./types";

export const COMPUTER_LEVELS: { level: ComputerLevel, name: string, description: string }[] = [
  { level: 'easy', name: 'Easy', description: 'Plays any tile that fits.' },
  { level: 'medium', name: 'Medium', description: 'Takes the most points it can right now.' },
  { level: 'hard', name: 'Hard', description: 'Also thinks one turn ahead.' },
  { level: 'expert', name: 'Expert', description: 'Imagines many ways the game could go.' },
];

export const DEFAULT_COMPUTER_LEVEL: ComputerLevel = 'medium';

// Everything a person sitting in this seat could see. Computer players choose from this and never from
// the full GameState, which also holds the other hands and the order of the draw pile.
export type PlayerView = {
  gameBoard: GameBoard;
  hand: NewTile[];
  playerIndex: number;
  tilesHeld: number[]; // how many tiles each player has
  scores: number[];
}

type ScoredMove = PotentialMove & { points: number };

export function viewForPlayer(gameState: GameState, playerIndex: number): PlayerView {
  return {
    gameBoard: gameState.gameBoard,
    hand: gameState.hands[playerIndex],
    playerIndex,
    tilesHeld: gameState.hands.map(hand => hand.length),
    scores: gameState.scores,
  };
}

// The computer's next step: play if anything fits, otherwise draw, otherwise pass
export function determineAction(gameState: GameState, playerIndex: number): Action {
  const level = gameState.computerLevels[playerIndex] ?? DEFAULT_COMPUTER_LEVEL;
  const move = chooseMove(viewForPlayer(gameState, playerIndex), level);
  if (move) {
    return { actionType: 'play', playerIndex, tilePlayed: move.placedTile, coord: move.coord };
  }
  const canDraw = gameState.drawPile.length > 0 && gameState.tilesDrawnThisTurn < MAX_DRAW;
  return { actionType: canDraw ? 'draw' : 'pass', playerIndex };
}

// Picks a move, or undefined if nothing in the hand fits.
// Every browser in a game makes the computer's moves, so they all have to pick the same one. That's why
// the randomness comes from the view, and why the expert has a fixed amount of work instead of a time limit.
export function chooseMove(view: PlayerView, level: ComputerLevel): PotentialMove | undefined {
  const moves: ScoredMove[] = searchForMoves(view.hand, view.gameBoard).map(move => ({
    ...move,
    points: pointsFromPlay(move.placedTile, move.coord, view.gameBoard)[0],
  }));
  if (moves.length <= 1) return moves[0];

  const random = seededRandom(seedFor(view));
  switch (level) {
    case 'easy': return moves[Math.floor(random() * moves.length)];
    case 'medium': return highest(moves, moves.map(move => move.points), random);
    case 'hard': return highest(moves, lookAhead(view, moves), random);
    case 'expert': return imagineGames(view, moves, random);
  }
}

function seedFor(view: PlayerView): number {
  const text = [
    view.playerIndex,
    ...view.scores,
    ...view.hand.map(tile => tile.id),
    ...[...view.gameBoard].map(([key, placed]) => `${key}:${placed.newTileID}`),
  ].join(' ');
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  }
  return hash;
}

// The move with the highest value, choosing at random between equals
function highest(moves: ScoredMove[], values: number[], random: Random): ScoredMove {
  const best = Math.max(...values);
  const equals = moves.filter((_, i) => values[i] === best);
  return equals[Math.floor(random() * equals.length)];
}

// Tiles that are not on the board or in this player's hand
function unseenTiles(view: PlayerView): number[] {
  const seen = new Set([
    ...view.hand.map(tile => tile.id),
    ...[...view.gameBoard.values()].map(placed => placed.newTileID),
  ].map(tileIndex));
  return TILE_VALUES.map((_, tile) => tile).filter(tile => !seen.has(tile));
}

// ---- Hard ----

const CANNOT_PLAY = -18; // roughly what a turn with no move costs in draws and passes
const REPLY_WEIGHT = 0.9;
const NEXT_TURN_WEIGHT = 0.35; // our own next move counts for less, because the board will have changed

// Points now, minus what the next player is likely to score in reply, plus some of what we could play next
function lookAhead(view: PlayerView, moves: ScoredMove[]): number[] {
  const simulator = new Simulator(view.gameBoard);
  const unseen = unseenTiles(view);
  const numPlayers = view.tilesHeld.length;
  const nextPlayerTiles = numPlayers > 1 ? view.tilesHeld[(view.playerIndex + 1) % numPlayers] : 0;

  return moves.map(move => {
    const cell = toCell(move.coord);
    const played = tileIndex(move.newTile.id);
    simulator.place(cell, played);
    const best = new Array(TILE_COUNT).fill(-1); // the most each tile could score next
    simulator.forEachPlacement((_, tile, points) => {
      if (points > best[tile]) best[tile] = points;
    });
    simulator.takeBack(cell);

    const rest = view.hand.map(tile => tileIndex(tile.id)).filter(tile => tile !== played);
    const wentOut = rest.length === 0;
    const reply = wentOut || nextPlayerTiles === 0 ? 0 : expectedReply(unseen, nextPlayerTiles, best);
    const nextTurn = wentOut ? 25 : Math.max(CANNOT_PLAY, ...rest.map(tile => best[tile]).filter(points => points >= 0));
    return move.points - REPLY_WEIGHT * reply + NEXT_TURN_WEIGHT * nextTurn;
  });
}

// The average best score for someone holding a random handful of the unseen tiles.
// Go through the tiles from most points to least: each one is the best only if they hold it and none before it.
function expectedReply(unseen: number[], tilesHeld: number, best: number[]): number {
  const playable = unseen.map(tile => best[tile]).filter(points => points >= 0).sort((a, b) => b - a);
  let expected = 0;
  let chanceOfNoneSoFar = 1;
  playable.forEach((points, i) => {
    const chanceHeld = Math.min(1, tilesHeld / (unseen.length - i));
    expected += chanceOfNoneSoFar * chanceHeld * points;
    chanceOfNoneSoFar *= 1 - chanceHeld;
  });
  return expected + chanceOfNoneSoFar * CANNOT_PLAY;
}

// ---- Expert ----

// How many games to imagine per move. In tests, 3000 played no better than 1000 and took three times as long.
const IMAGINED_GAMES = 1000;

// Deals the unseen tiles at random and plays the round out after each possible move, many times over.
// Moves that do worse are dropped along the way so the better ones get a closer look.
function imagineGames(view: PlayerView, moves: ScoredMove[], random: Random): ScoredMove {
  const simulator = new Simulator(view.gameBoard);
  const unseen = unseenTiles(view);
  const me = view.playerIndex;
  const numPlayers = view.tilesHeld.length;
  const candidates = moves.map(move => ({
    move,
    cell: toCell(move.coord),
    tile: tileIndex(move.newTile.id),
    total: 0,
  }));
  const rounds = Math.ceil(Math.log2(moves.length));
  const gamesPerRound = IMAGINED_GAMES / rounds;

  while (candidates.length > 1) {
    for (let deal = Math.ceil(gamesPerRound / candidates.length); deal > 0; deal--) {
      shuffle(unseen, random);
      const dealt = new Int8Array(TILE_COUNT).fill(-1);
      view.hand.forEach(tile => { dealt[tileIndex(tile.id)] = me; });
      let next = 0;
      view.tilesHeld.forEach((count, player) => {
        if (player === me) return;
        for (let i = 0; i < count; i++) dealt[unseen[next++]] = player;
      });
      const drawPile = unseen.slice(next);
      const seed = Math.floor(random() * 2 ** 32);

      // Every move is tried against the same deal, so that luck of the draw affects them all alike
      for (const candidate of candidates) {
        const owner = dealt.slice();
        const scores = [...view.scores];
        owner[candidate.tile] = -1;
        scores[me] += candidate.move.points;
        simulator.place(candidate.cell, candidate.tile);
        simulator.playOut(owner, drawPile, scores, (me + 1) % numPlayers, seededRandom(seed));
        simulator.takeBack(candidate.cell);
        candidate.total += howGood(scores, me);
      }
    }
    candidates.sort((a, b) => b.total - a.total);
    candidates.length = Math.ceil(candidates.length / 2);
  }
  return candidates[0].move;
}

// Winning is what matters, so each extra point is worth less the further ahead or behind we are
function howGood(scores: number[], me: number): number {
  const others = scores.filter((_, player) => player !== me);
  const lead = scores[me] - (others.length > 0 ? Math.max(...others) : 0);
  return lead / (Math.abs(lead) + 60);
}

function shuffle(items: number[], random: Random) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
}
