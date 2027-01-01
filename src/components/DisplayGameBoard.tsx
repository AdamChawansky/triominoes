import { fitBoard, Size, tilePosition, TileSize } from '../game/boardLayout.ts';
import { searchForMove } from '../game/logic.ts';
import { ActionPusher, Coordinate, GameState, NewTile, PlayAction } from '../game/types.ts';
import { toCoord, toKey } from '../game/util.ts';
import { TileOnBoard } from './TileOnBoard.tsx';
import './DisplayGameBoard.css';
import { useLayoutEffect, useRef, useState } from 'react';

// Full-size tiles, matching the sizes in DisplayGameBoard.css. They sit slightly closer together than they are wide.
const DESKTOP_TILE: TileSize = { width: 100, height: 86.6, stepX: 48, stepY: 84.48 };
const MOBILE_TILE: TileSize = { width: 60, height: 51.96, stepX: 28.8, stepY: 50.688 };

// Phones, upright or sideways. Matches the small tile sizes in the CSS for the board and the hand.
const SMALL_SCREEN = '(max-width: 767px), (max-height: 500px)';

export function GameBoardView(props: {
  gameState: GameState,
  tileInHand: NewTile | undefined,
  setTileInHand: (b: NewTile | undefined) => void,
  pushAction: ActionPusher,
  isActivePlayer: boolean,
  moveHighlightingEnabled: boolean,
}) {
  // aka const gameState = props.gameState;
  const { gameState, tileInHand, pushAction, setTileInHand, isActivePlayer, moveHighlightingEnabled } = props;

  // Track how much room there is for the board. It changes with the window, and when the hand wraps to more rows.
  const gameBoardRef = useRef<HTMLDivElement>(null);
  const [space, setSpace] = useState<Size>();
  const [isMobile, setIsMobile] = useState(false);

  useLayoutEffect(() => {
    const gameBoard = gameBoardRef.current!;
    const measure = () => {
      setSpace({ width: gameBoard.clientWidth, height: gameBoard.clientHeight });
      setIsMobile(window.matchMedia(SMALL_SCREEN).matches);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(gameBoard);
    return () => observer.disconnect();
  }, []);

  // Center the board, zooming out if it's grown too big for the space
  const tileSize = isMobile ? MOBILE_TILE : DESKTOP_TILE;
  const view = space && fitBoard(gameState.gameBoard, tileSize, space);

  // Allow players to place tiles in available spaces based on selected tileInHand
  function onBlockClick(coord: Coordinate) {
    if( isActivePlayer && tileInHand ) {
      const potentialMoves = searchForMove(tileInHand, gameState.gameBoard);
      const clickedMove = potentialMoves.find(move => move.coord.x === coord.x && move.coord.y === coord.y);

      if(clickedMove) {
        const playTile: PlayAction = {
          actionType: 'play',
          playerIndex: gameState.activePlayer,
          tilePlayed: clickedMove.placedTile,
          coord: clickedMove.coord,
        }
        pushAction(playTile);
        setTileInHand(undefined);
      }
    }
  }

  // Allow players to place tiles in available spaces by dragging and dropping
  function onBlockDrop(event: React.DragEvent<HTMLDivElement>, coord: Coordinate) {
    if( isActivePlayer ) {
      event.preventDefault();
      const tileData = event.dataTransfer.getData('text/plain');
      // console.log('Tile Data: ', tileData);
      const droppedTile: NewTile = JSON.parse(tileData);
      // console.log('Dropped Tile: ', droppedTile);

      const potentialMoves = searchForMove(droppedTile, gameState.gameBoard);
      // console.log('Potential Moves: ', potentialMoves);
      const droppedMove = potentialMoves.find(move => move.coord.x === coord.x && move.coord.y === coord.y);
      // console.log('Dropped Move: ', droppedMove);

      if(droppedMove) {
        const playTile: PlayAction = {
          actionType: 'play',
          playerIndex: gameState.activePlayer,
          tilePlayed: droppedMove.placedTile,
          coord: droppedMove.coord,
        }
        pushAction(playTile);
        setTileInHand(undefined);
      }
    }
  }

  return (
    <div className="game-board" ref={gameBoardRef}>
      {view && (
        <div
          className="game-board-tiles"
          style={{ transform: `translate(${view.x}px, ${-view.y}px) scale(${view.scale})` }}
        >
          {Array.from(gameState.gameBoard.entries()).map(([coord, placedBlock]) => (
            <TileOnBoard
              key = {coord}
              coord = {toCoord(coord)}
              placedTile = {placedBlock}
              tileStyle={toKey(gameState.lastPlay) === coord ? 'most-recent' : ''}
              // onClick={() => onBlockClick(toCoord(coord))}
              position={tilePosition(toCoord(coord), tileSize)}
            />
          ))}
          {tileInHand ? searchForMove(tileInHand, gameState.gameBoard).map(potentialMove => (
            <TileOnBoard
              key = {toKey(potentialMove.coord)}
              coord = {potentialMove.coord}
              placedTile = {potentialMove.placedTile}
              tileStyle = {moveHighlightingEnabled ? 'playable-visible' : 'playable-hidden'}
              onClick = {() => onBlockClick(potentialMove.coord)}
              onDragOver = {(event) => event.preventDefault()}
              onDrop = {(event) => onBlockDrop(event, potentialMove.coord)}
              position = {tilePosition(potentialMove.coord, tileSize)}
            />
          )) : null}
        </div>
      )}
    </div>
  );
}