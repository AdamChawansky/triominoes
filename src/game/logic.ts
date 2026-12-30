import { permuteTile } from "./generator";
import { NewTile, PlacedTile, PlacedTileA, PlacedTileB, Coordinate, GameBoard, PotentialMove, Action, GameState } from "./types";
import { toCoord, toKey } from "./util";

export const MAX_DRAW = 3;

// Look through all hands for the "proper" first play following this order:
//   (5,5,5) --> (4,4,4) --> (3,3,3) --> (2,2,2) --> (1,1,1) --> (0,0,0) --> highest sum
//   If players tie for the highest sum, compare their next highest tiles, and so on
//   First player earns 10 bonus points if they play a triple, 40 total points for playing (0,0,0)
export function determineFirstPlay(gameState: GameState): [number, number] {
  const priorities: number[][] = [
    [5, 5, 5],
    [4, 4, 4],
    [3, 3, 3],
    [2, 2, 2],
    [1, 1, 1],
    [0, 0, 0],
  ];

  for (const priority of priorities) {
    for (let i = 0; i < gameState.hands.length; i++) {
      for (let j = 0; j < gameState.hands[i].length; j++) {
        // Arrays are only === when they are the same object, so compare the numbers instead
        if (priority.every((n, k) => n === gameState.hands[i][j].numbers[k]))
          return [i, j];
      }
    }
  }

  const handSums = gameState.hands.map(hand => hand.map(tileValue));
  const sortedSums = handSums.map(sums => [...sums].sort((a, b) => b - a));

  let startingPlayer = 0;
  for (let i = 1; i < sortedSums.length; i++) {
    const best = sortedSums[startingPlayer];
    const firstDifference = sortedSums[i].findIndex((sum, k) => sum !== best[k]);
    if (firstDifference !== -1 && sortedSums[i][firstDifference] > best[firstDifference]) {
      startingPlayer = i;
    }
  }

  return [startingPlayer, handSums[startingPlayer].indexOf(sortedSums[startingPlayer][0])];
}

// Sum of the three numbers on a tile
export function tileValue(tile: NewTile): number {
  return tile.numbers.reduce((sum, num) => sum + num, 0);
}

// Function to test if tileInHand fits into given space on game board
// Need to check if any of the 3 permutations of tileInHand align
export function doesTileFit( tileInHand: NewTile, coord: Coordinate, gameBoard: GameBoard ): PlacedTile | undefined {
  // Only need to check 3 of the permutations based on space on game board
  // If we assume the tile at (0,0) has PlacedTileA orientation, then
  // all (x,y) where x+y is even will be A, and x+y is odd is B
  let testTiles = permuteTile(tileInHand);
  //console.log(testTiles);
  const validPlays = testTiles.filter( (testTile)=> {
    let tileFits = false;
    // For a tile to fit, it must have an orientation where its edge can align with the target piece
    // AND its other edges must also align with the edges of other peices (when they exist)
    //   If x+y EVEN, then the edges to check would be (x-1, y), (x+1, y), and (x, y-1)
    // AND its opposite corner must also align with the corresponding corner of a piece (when it exists)
    //   If x+y EVEN, then the vertices to check would be
    //                ABOVE: (x-1,y+1), (x,y+1), (x+1,y+1)
    //                DOWN LEFT: (x-2, y), (x-2,y-1), (x-1,y-1)
    //                DOWN RIGHT: (x+2,y), (x+2,y-1), (x+1,y-1)
    if( (coord.x + coord.y) % 2 === 0 && testTile.orientation === 'up' ) {
      const toLeft = gameBoard.get(toKey({ x: coord.x - 1, y: coord.y})) as PlacedTileB | undefined;
      const toRight = gameBoard.get(toKey({ x: coord.x + 1, y: coord.y })) as PlacedTileB | undefined;
      const toBelow = gameBoard.get(toKey({ x: coord.x, y: coord.y - 1})) as PlacedTileB | undefined;

      const upLeft = gameBoard.get(toKey({ x: coord.x - 1, y: coord.y + 1})) as PlacedTileA | undefined;
      const upMiddle = gameBoard.get(toKey({ x: coord.x, y: coord.y + 1})) as PlacedTileB | undefined;
      const upRight = gameBoard.get(toKey({ x: coord.x + 1, y: coord.y + 1})) as PlacedTileA | undefined;

      const leftUp = gameBoard.get(toKey({ x: coord.x - 2, y: coord.y})) as PlacedTileA | undefined;
      const leftMiddle = gameBoard.get(toKey({ x: coord.x - 2, y: coord.y - 1})) as PlacedTileB | undefined;
      const leftDown = gameBoard.get(toKey({ x: coord.x - 1, y: coord.y - 1})) as PlacedTileA | undefined;

      const rightUp = gameBoard.get(toKey({ x: coord.x + 2, y: coord.y})) as PlacedTileA | undefined;
      const rightMiddle = gameBoard.get(toKey({ x: coord.x + 2, y: coord.y - 1})) as PlacedTileB | undefined;
      const rightDown = gameBoard.get(toKey({ x: coord.x + 1, y: coord.y - 1})) as PlacedTileA | undefined;

      tileFits =
      (toLeft === undefined || (testTile.bottomLeft === toLeft.bottomCenter && testTile.topCenter === toLeft.topRight)) &&
      (toRight === undefined || (testTile.bottomRight === toRight.bottomCenter && testTile.topCenter === toRight.topLeft)) &&
      (toBelow === undefined || (testTile.bottomLeft === toBelow.topLeft && testTile.bottomRight === toBelow.topRight)) &&
      (upLeft === undefined || testTile.topCenter === upLeft.bottomRight) &&
      (upMiddle === undefined || testTile.topCenter === upMiddle.bottomCenter) &&
      (upRight === undefined || testTile.topCenter === upRight.bottomLeft) &&
      (leftUp === undefined || testTile.bottomLeft === leftUp.bottomRight) &&
      (leftMiddle === undefined || testTile.bottomLeft === leftMiddle.topRight) &&
      (leftDown == undefined || testTile.bottomLeft === leftDown.topCenter) &&
      (rightUp === undefined || testTile.bottomRight === rightUp.bottomLeft) &&
      (rightMiddle === undefined || testTile.bottomRight === rightMiddle.topLeft) &&
      (rightDown === undefined || testTile.bottomRight === rightDown.topCenter);
    }
    // For a tile to fit, it must have an orientation where its edge can align with the target piece
    // AND its other edges must also align with the edges of other peices (when they exist)
    //   If x+y ODD, then the edges to check would be (x-1, y), (x+1, y), and (x, y+1)
    // AND its opposite corner must also align with the corresponding corner of a piece (when it exists)
    //   If x+y ODD, then the vertices to check would be
    //                BELOW: (x-1, y-1), (x,y-1), (x+1,y-1)
    //                UP LEFT: (x-2,y), (x-2,y+1), (x-1,y+1)
    //                UP RIGHT: (x+1,y+1), (x+2,y+1), (x+2,y)
    else if( Math.abs((coord.x + coord.y)) % 2 === 1 && testTile.orientation === 'down' ) {
      const toLeft = gameBoard.get(toKey({ x: coord.x - 1, y: coord.y})) as PlacedTileA | undefined;
      const toRight = gameBoard.get(toKey({ x: coord.x + 1, y: coord.y })) as PlacedTileA | undefined;
      const toAbove = gameBoard.get(toKey({ x: coord.x, y: coord.y + 1})) as PlacedTileA | undefined;

      const downLeft = gameBoard.get(toKey({ x: coord.x - 1, y: coord.y - 1})) as PlacedTileB | undefined;
      const downMiddle = gameBoard.get(toKey({ x: coord.x, y: coord.y - 1})) as PlacedTileA | undefined;
      const downRight = gameBoard.get(toKey({ x: coord.x + 1, y: coord.y - 1})) as PlacedTileB | undefined;

      const leftDown = gameBoard.get(toKey({ x: coord.x - 2, y: coord.y})) as PlacedTileB | undefined;
      const leftMiddle = gameBoard.get(toKey({ x: coord.x - 2, y: coord.y + 1})) as PlacedTileA | undefined;
      const leftUp = gameBoard.get(toKey({ x: coord.x - 1, y: coord.y + 1})) as PlacedTileB | undefined;

      const rightUp = gameBoard.get(toKey({ x: coord.x + 1, y: coord.y + 1})) as PlacedTileB | undefined;
      const rightMiddle = gameBoard.get(toKey({ x: coord.x + 2, y: coord.y + 1})) as PlacedTileA | undefined;
      const rightDown = gameBoard.get(toKey({ x: coord.x + 2, y: coord.y})) as PlacedTileB | undefined;

      tileFits =
      (toLeft === undefined || (testTile.topLeft === toLeft.topCenter && testTile.bottomCenter === toLeft.bottomRight)) &&
      (toRight === undefined || (testTile.bottomCenter === toRight.bottomLeft && testTile.topRight === toRight.topCenter)) &&
      (toAbove === undefined || (testTile.topLeft === toAbove.bottomLeft && testTile.topRight === toAbove.bottomRight)) &&
      (downLeft === undefined || testTile.bottomCenter === downLeft.topRight) &&
      (downMiddle === undefined || testTile.bottomCenter === downMiddle.topCenter) &&
      (downRight === undefined || testTile.bottomCenter === downRight.topLeft) &&
      (leftDown === undefined || testTile.topLeft === leftDown.topRight) &&
      (leftMiddle === undefined || testTile.topLeft === leftMiddle.bottomRight) &&
      (leftUp == undefined || testTile.topLeft === leftUp.bottomCenter) &&
      (rightUp === undefined || testTile.topRight === rightUp.bottomCenter) &&
      (rightMiddle === undefined || testTile.topRight === rightMiddle.bottomLeft) &&
      (rightDown === undefined || testTile.topRight === rightDown.topLeft);
    }

    return tileFits;
  });
  return validPlays[0];
}

// For each gameboard entry, look at the 3 coordinate spaces around its 3 edges,
// Then return a list of unique coordinates available, meaning:
// 1) the space is empty
// 2) the space is adjacent to the edge of another already PlacedBlock
export function getAvailableCoords(gameBoard: GameBoard): Coordinate[] {
  const availableKeys = new Set<string>();
  gameBoard.forEach((placedTile, key) => {
    const coord = toCoord(key);
    const neighbors: Coordinate[] = [];
    if (placedTile.orientation === 'up') {
      neighbors.push(...[
        { x: coord.x-1, y: coord.y },
        { x: coord.x+1, y: coord.y },
        { x: coord.x, y: coord.y-1 },
      ]);
    } else {
      neighbors.push(...[
        { x: coord.x-1, y: coord.y },
        { x: coord.x+1, y: coord.y },
        { x: coord.x, y: coord.y+1 },
      ]);
    }
    neighbors.forEach(coord => {
      const nkey = toKey(coord);
      // Check if space already filled
      if (!gameBoard.has(nkey)) {
        availableKeys.add(nkey);
      }
    });
  })
  return Array.from(availableKeys.keys()).map(toCoord);
}


// To determine if a tileInHand can be placed, we need to check all gameboard entries
// Then we can loop through those to see if any of the NewTiles in hand fit
export function searchForMoves( tilesInHand: NewTile[], gameBoard: GameBoard ): PotentialMove[] {
  const toReturn: PotentialMove[] = [];
  const availableSpaces = getAvailableCoords(gameBoard);
  tilesInHand.forEach(tile => {
    availableSpaces.forEach(coord => {
      const potentialMove = doesTileFit(tile, coord, gameBoard);
      if( potentialMove ) {
        toReturn.push( {
          coord: coord,
          newTile: tile,
          placedTile: potentialMove,
        });
      }
    });
  });
  return toReturn;
}

// A refactor of the above function that takes a single tile rather than an array
export function searchForMove( tileInHand: NewTile, gameBoard: GameBoard ): PotentialMove[] {
  const toReturn: PotentialMove[] = [];
  const availableSpaces = getAvailableCoords(gameBoard);
  availableSpaces.forEach(coord => {
    const potentialMove = doesTileFit(tileInHand, coord, gameBoard);
    if( potentialMove ) {
      toReturn.push( {
        coord: coord,
        newTile: tileInHand,
        placedTile: potentialMove,
      });
    }
  });
  return toReturn;
}


export function takeTurn( tilesInHand: NewTile[], drawPile: NewTile[], gameBoard: GameBoard ): number {
  let potentialMoves: PotentialMove[] = searchForMoves( tilesInHand, gameBoard );
  let pointsForTurn: number = 0;
  // FOR LATER: Create heuristics to decide which move to prioritize
  // FOR LATER: Implement machine learning to determine best move
  
  if( potentialMoves.length > 0 ) {
    let index = tilesInHand.findIndex(tile => tile.id === potentialMoves[0].newTile.id);
    tilesInHand.splice(index, 1);
    gameBoard.set( toKey(potentialMoves[0].coord), potentialMoves[0].placedTile );
    return pointsForTurn;
  } else {
    // If no move exists for all tiles in hand, then draw (up to MAX_DRAW) new tiles
    // Check whether each new tile can be played before drawing another
    let newTiles: NewTile[] = [];
    for( let i = 0; i < MAX_DRAW; i++ ) {
      if( drawPile.length > 0 ) {
        newTiles.push( drawPile.pop()! );
        pointsForTurn -= 5; // Lose 5 points for drawing a tile
        potentialMoves = searchForMoves( [newTiles[i]], gameBoard );
        if( potentialMoves.length > 0 ) {
          // Play that tile
          let index = newTiles.findIndex(tile => tile.id === potentialMoves[0].newTile.id);
          newTiles.splice(index, 1);
          tilesInHand = tilesInHand.concat(newTiles);

          // console.log("Tile played: " + potentialMoves[0].placedBlock.newBlockID + " at " + toKey(potentialMoves[0].coord));
          gameBoard.set( toKey(potentialMoves[0].coord), potentialMoves[0].placedTile );

          pointsForTurn += pointsFromPlay( potentialMoves[0].placedTile, potentialMoves[0].coord, gameBoard )[0];
          return pointsForTurn;
        }
      } else {
        pointsForTurn -= 10; // If you have no plays, -10 points
        return pointsForTurn; 
      }
    }
  }
  return -5 * MAX_DRAW;
}

export function determineAction( gameState: GameState, playerIndex: number ): Action {
  let tilesInHand = gameState.hands[playerIndex];
  let potentialMoves: PotentialMove[] = searchForMoves( tilesInHand, gameState.gameBoard );
  // FOR LATER: Create heuristics to decide which move to prioritize
  // FOR LATER: Implement machine learning to determine best move

  if( potentialMoves.length > 0 ) {
    return {
      actionType: 'play',
      playerIndex: playerIndex,
      tilePlayed: potentialMoves[0].placedTile,
      coord: potentialMoves[0].coord,
    };
  } else {
    if( gameState.drawPile.length > 0 && gameState.tilesDrawnThisTurn < MAX_DRAW ) {
      return {
        actionType: 'draw',
        playerIndex: playerIndex,
      };
    } else {
      return {
        actionType: 'pass',
        playerIndex: playerIndex,
      };
    }
  }
}


// Function to determine points from placing a tile
// Returns [points, number of hexagons completed, madeBridge]
export function pointsFromPlay( placedTile: PlacedTile, coord: Coordinate, gameBoard: GameBoard ): [number, number, boolean] {
  let points: number = placedTile.newTileID.split(',').map(Number).reduce((sum, num) => sum + num, 0);
  let hexagons: number = 0;
  let madeBridge: boolean = false;

  // console.log("Tile points = " + points);
  // Determine if placedBlock completes one of 3 possible hexagons (50 points per hexagon)
  // Need to check coordinates of hexagon formed around the 3 vertices of placedBlock
  if( placedTile.orientation === 'up' ) {
    // Check Up: (x-1,y), (x+1,y), (x-1,y+1), (x,y+1), (x+1,y+1)
    // Check DownLeft: (x-2,y), (x-1,y), (x-2,y-1), (x-1,y-1), (x,y-1)
    // Check DownRight: (x+1,y), (x+2,y), (x,y-1), (x+1,y-1), (x+2,y-1)
    const hexAbove: boolean =
      gameBoard.has(toKey({ x: coord.x-1, y: coord.y})) &&
      gameBoard.has(toKey({ x: coord.x+1, y: coord.y})) &&
      gameBoard.has(toKey({ x: coord.x-1, y: coord.y+1})) &&
      gameBoard.has(toKey({ x: coord.x,   y: coord.y+1})) &&
      gameBoard.has(toKey({ x: coord.x+1, y: coord.y+1}));
    const hexDownLeft: boolean =
      gameBoard.has(toKey({ x: coord.x-2, y: coord.y})) &&
      gameBoard.has(toKey({ x: coord.x-1, y: coord.y})) &&
      gameBoard.has(toKey({ x: coord.x-2, y: coord.y-1})) &&
      gameBoard.has(toKey({ x: coord.x-1, y: coord.y-1})) &&
      gameBoard.has(toKey({ x: coord.x,   y: coord.y-1}));
    const hexDownRight: boolean =
      gameBoard.has(toKey({ x: coord.x+1, y: coord.y})) &&
      gameBoard.has(toKey({ x: coord.x+2, y: coord.y})) &&
      gameBoard.has(toKey({ x: coord.x,   y: coord.y-1})) &&
      gameBoard.has(toKey({ x: coord.x+1, y: coord.y-1})) &&
      gameBoard.has(toKey({ x: coord.x+2, y: coord.y-1}));

    hexagons = [hexAbove, hexDownLeft, hexDownRight].filter(Boolean).length;
    // console.log("Hexagons" + hexAbove + hexDownLeft + hexDownRight);
  } else {
    // Check Down: (x-1,y), (x+1,y), (x-1,y-1), (x,y-1), (x+1,y-1)
    // Check UpLeft: (x-2,y), (x-1,y), (x-2,y+1), (x-1,y+1), (x,y+1)
    // Check UpRight: (x+1,y), (x+2,y), (x,y+1), (x+1,y+1), (x+2,y+1)
    const hexBelow: boolean =
      gameBoard.has(toKey({ x: coord.x-1, y: coord.y})) &&
      gameBoard.has(toKey({ x: coord.x+1, y: coord.y})) &&
      gameBoard.has(toKey({ x: coord.x-1, y: coord.y-1})) &&
      gameBoard.has(toKey({ x: coord.x,   y: coord.y-1})) &&
      gameBoard.has(toKey({ x: coord.x+1, y: coord.y-1}));
    const hexUpLeft: boolean =
      gameBoard.has(toKey({ x: coord.x-2, y: coord.y})) &&
      gameBoard.has(toKey({ x: coord.x-1, y: coord.y})) &&
      gameBoard.has(toKey({ x: coord.x-2, y: coord.y+1})) &&
      gameBoard.has(toKey({ x: coord.x-1, y: coord.y+1})) &&
      gameBoard.has(toKey({ x: coord.x,   y: coord.y+1}));
    const hexUpRight: boolean =
      gameBoard.has(toKey({ x: coord.x+1, y: coord.y})) &&
      gameBoard.has(toKey({ x: coord.x+2, y: coord.y})) &&
      gameBoard.has(toKey({ x: coord.x,   y: coord.y+1})) &&
      gameBoard.has(toKey({ x: coord.x+1, y: coord.y+1})) &&
      gameBoard.has(toKey({ x: coord.x+2, y: coord.y+1}));

    hexagons = [hexBelow, hexUpLeft, hexUpRight].filter(Boolean).length;
    // console.log("Hexagons" + hexBelow + hexUpLeft + hexUpRight);
  }

  // Determine if placedBlock completes a bridge (40 points per bridge)
  // Assuming all previous moves were legal, you only need to check
  // if matching one edge of a placedBlock with the point DIRECTLY OPPOSITE
  // (Published rules can be read to include tiles touching the point at an angle. We don't count those.)
  // Don't allow players to score bonus points for bridge if scoring for hex
  if( hexagons === 0 ) {
    if( placedTile.orientation === 'up' ) {
      // Check Above: (x,y-1) & (x,y+1)
      // Check DownLeft: (x+1,y) & (x-2,y-1)
      // Check DownRight: (x-1,y) & (x+2,y-1)
      const bridgeAbove: boolean =
        gameBoard.has(toKey({ x: coord.x, y: coord.y-1})) &&
        gameBoard.has(toKey({ x: coord.x, y: coord.y+1}));
      const bridgeDownLeft: boolean =
        gameBoard.has(toKey({ x: coord.x+1, y: coord.y})) &&
        gameBoard.has(toKey({ x: coord.x-2, y: coord.y-1}));
      const bridgeDownRight: boolean =
        gameBoard.has(toKey({ x: coord.x-1, y: coord.y})) &&
        gameBoard.has(toKey({ x: coord.x+2, y: coord.y-1}));

      madeBridge = bridgeAbove || bridgeDownLeft || bridgeDownRight;
      // console.log("Bridges" + bridgeAbove + bridgeDownLeft + bridgeDownRight);
    } else {
      // Check Below: (x,y+1) & (x,y-1)
      // Check UpLeft: (x+1,y) & (x-2,y+1)
      // Check UpRight: (x-1,y) & (x+2,y+1)
      const bridgeBelow: boolean =
        gameBoard.has(toKey({ x: coord.x, y: coord.y+1})) &&
        gameBoard.has(toKey({ x: coord.x, y: coord.y-1}));
      const bridgeUpLeft: boolean =
        gameBoard.has(toKey({ x: coord.x+1, y: coord.y})) &&
        gameBoard.has(toKey({ x: coord.x-2, y: coord.y+1}));
      const bridgeUpRight: boolean =
        gameBoard.has(toKey({ x: coord.x-1, y: coord.y})) &&
        gameBoard.has(toKey({ x: coord.x+2, y: coord.y+1}));

      madeBridge = bridgeBelow || bridgeUpLeft || bridgeUpRight;
      // console.log("Bridges" + bridgeBelow + bridgeUpLeft + bridgeUpRight);
    }
  }
  
  if( hexagons > 0 ) {
    points += 50 * hexagons; // one tile can complete up to 3 hexagons at once
  } else if( madeBridge ) {
    points += 40;
  }

  return [points, hexagons, madeBridge];
}