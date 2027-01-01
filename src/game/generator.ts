import { DEFAULT_COMPUTER_LEVEL, determineAction } from "./computer";
import { isGameOver, replayHistory } from "./history";
import { MAX_DRAW } from "./logic";
import { Action, COMPUTER_ID, FirebaseGameData, GameHistory, GameState, NewTile, PlacedTile } from "./types";

export function genNewTile(nums: [number, number, number]): NewTile {
  return {
    id: nums.join(","), 
    numbers: nums,
  };
}

export function makeNewTiles(): NewTile[] {
  const newTiles: NewTile[] = [];

  // Make all of the possible triominoes from (0,0,0) to (5,5,5)
  // (0,0,0), (0,0,1), ... (0,0,5), (0,1,1), ... (5,5,5)
  for(let i = 0; i <= 5; i++) {
    for(let j = i; j <= 5; j++) {
      for(let k = j; k <=5 ; k++) {
        newTiles.push( genNewTile([i,j,k]) );
      }
    }
  }

  // Shuffle the tiles (Fisher-Yates, so that every order is equally likely)
  for(let i=newTiles.length-1; i>0; i--) {
    // Pick a random position from the ones not yet settled, including the current one
    const shuffle = Math.floor(Math.random() * (i + 1));
    
    // Swap the current with that position
    [ newTiles[i], newTiles[shuffle] ] = [ newTiles[shuffle], newTiles[i] ];
  }

  return newTiles;
}

// Given a NewBlock, return 3 permutations of As and Bs
export function permuteTile( tile:NewTile ): PlacedTile[] {
  return [{
  // Return the 6 permutations in order as you rotate them 60 degrees clockwise
    orientation: 'up',
    newTileID: tile.id,
    topCenter: tile.numbers[0],
    bottomRight: tile.numbers[1],
    bottomLeft: tile.numbers[2],
  }, {
    orientation: 'down',
    newTileID: tile.id,
    bottomCenter: tile.numbers[1],
    topLeft: tile.numbers[2],
    topRight: tile.numbers[0],
  }, {
    orientation: 'up',
    newTileID: tile.id,
    topCenter: tile.numbers[2],
    bottomRight: tile.numbers[0],
    bottomLeft: tile.numbers[1],
  }, {
    orientation: 'down',
    newTileID: tile.id,
    bottomCenter: tile.numbers[0],
    topLeft: tile.numbers[1],
    topRight: tile.numbers[2],
  }, {
    orientation: 'up',
    newTileID: tile.id,
    topCenter: tile.numbers[1],
    bottomRight: tile.numbers[2],
    bottomLeft: tile.numbers[0],
  }, {
    orientation: 'down',
    newTileID: tile.id,
    bottomCenter: tile.numbers[2],
    topLeft: tile.numbers[0],
    topRight: tile.numbers[1],
  }];
}

// Extract NewTile from PlacedTile
export function placedTileToNewTile(placedTile: PlacedTile): NewTile {
  const numbers = placedTile.newTileID.split(',').map(Number);
  return {
    id: placedTile.newTileID,
    numbers: numbers as [number, number, number],
  };
}

// Someone who joined to watch a game in progress takes over a computer's seat when the next one starts
export function seatPlayers(gameData: FirebaseGameData): FirebaseGameData {
  return {
    ...gameData,
    players: gameData.players.map((player, index) =>
      player.playerType === 'spectator' && index < gameData.numPlayers
        ? { ...player, playerType: 'human' }
        : player
    ),
  };
}

export function initializeNewGameHistory(gameData: FirebaseGameData): GameHistory {
  const numPlayers = gameData.numPlayers;
  const playerNames: string[] = gameData.players.map(player => player.playerName);

  const history: GameHistory = {
    startingDeck: makeNewTiles(),
    actions: [],
  };

  // Generate AddPlayer actions based on FirebaseGameData.players info
  // FOR LATER: Consider how this works with various combos of human/spectator
  // FOR LATER: Should players be able to join a game mid-way and take over computer slot?
  // FOR LATER: Should players be able to join a game in a new round and take over computer slot?
  for (let i = 0; i < numPlayers; i++) {
    if (i < gameData.players.length) {
      history.actions.push({
        actionType: 'add-player',
        playerName: gameData.players[i].playerName,
        playerID: gameData.players[i].localPlayerID,
      });
    } else {
      history.actions.push({
        actionType: 'add-player',
        playerName: "Computer " + `${i + 1 - playerNames.length}`,
        playerID: COMPUTER_ID,
        computerLevel: gameData.computerLevel ?? DEFAULT_COMPUTER_LEVEL,
      });
    }
  }
  // Starting tiles depends on number of players
  //    2 players start with 9 tiles each
  //    3-4 players start with 7 tiles each
  //    5-6 players start with 6 tiles each
  const startingTiles = {
    1: 9,
    2: 9,
    3: 7,
    4: 7,
    5: 6,
    6: 6,
  }[numPlayers]!;

  for(let i = 0; i < numPlayers; i++) {
    for(let j = 0; j < startingTiles; j++) {
      history.actions.push({
        actionType: 'draw',
        playerIndex: i, 
      });
    }
  }

  history.actions.push({actionType: 'init'});

  return history;
}

export function eraseGameHistory(gameHistory: GameHistory): GameHistory {
  const index = gameHistory.actions.findIndex(action => action.actionType === 'init');

  return {
    startingDeck: gameHistory.startingDeck,
    actions: [...gameHistory.actions].slice(0, index+1),
  };
}

// Adds an action, and ends the round if that action finished it
export function appendAction(gameHistory: GameHistory, action: Action): GameHistory {
  const actions = [...gameHistory.actions, action];
  if (action.actionType !== 'end' && isGameOver(replayHistory({ ...gameHistory, actions }))) {
    actions.push({ actionType: 'end' });
  }
  return { ...gameHistory, actions };
}

export function simulateOneAction(gameHistory: GameHistory): GameHistory {
  if (gameHistory.actions[gameHistory.actions.length - 1].actionType === 'end') {
    return gameHistory;
  }

  const gameState: GameState = replayHistory(gameHistory);
  const playerIndex = gameState.activePlayer;

  if (isGameOver(gameState)) {
    return appendAction(gameHistory, { actionType: 'end' });
  }
  // Automatically make a play for computer
  if (gameState.isComputer[playerIndex]) {
    return appendAction(gameHistory, determineAction(gameState, playerIndex));
  }
  // Don't automatically make a play for human. Let them draw up to MAX_DRAW and then pass.
  const canDraw = gameState.tilesDrawnThisTurn < MAX_DRAW && gameState.drawPile.length > 0;
  return appendAction(gameHistory, { actionType: canDraw ? 'draw' : 'pass', playerIndex });
}

// Plays out the rest of the game from current point, making every player's moves for them
export function simulateCompleteGame(gameHistory: GameHistory): GameHistory {
  let simulatedHistory = gameHistory;

  while (simulatedHistory.actions[simulatedHistory.actions.length - 1].actionType !== 'end') {
    const gameState = replayHistory(simulatedHistory);
    simulatedHistory = appendAction(simulatedHistory, determineAction(gameState, gameState.activePlayer));
  }

  return simulatedHistory;
}
