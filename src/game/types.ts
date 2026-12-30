// These components are used with the firebase
export const QueryParam = {
  gameID: 'gameID',
} as const;

// The playerID given to computer players
export const COMPUTER_ID = 'null';

export type ComputerLevel = 'easy' | 'medium' | 'hard' | 'expert';

export interface FirebaseGameData {
  gameID: string;
  numPlayers: number;
  gameHistory: GameHistory;
  players: {
    localPlayerID: string; // unique identifier
    playerName: string; // human player name for score, log, and chat
    playerType: 'human' | 'computer' | 'spectator';
  }[];
  gameInProgress: boolean;
  computerLevel?: ComputerLevel; // for the next game that starts. Older games don't have one.
  messageHistory: MessageHistory;
}

export type PlacedTileA = {
  newTileID: string;
  orientation: 'up';
  topCenter: number;
  bottomLeft: number;
  bottomRight: number;
}

export type PlacedTileB = {
  newTileID: string;
  orientation: 'down';
  bottomCenter: number;
  topLeft: number;
  topRight: number;
}

export type PlacedTile = PlacedTileA | PlacedTileB;

// clockwise
export type NewTile = {
  id: string;
  numbers: [number, number, number];
}

export type Coordinate = {
  x: number;
  y: number;
}

// Treat game board  as a hash table with (0,0) as the origin. Keys are (x,y) coordinates.
export type GameBoard = Map<string, PlacedTile>;

export type PotentialMove = {
  coord: Coordinate;
  newTile: NewTile;
  placedTile: PlacedTile;
}

export type GameState = {
  gameBoard: GameBoard;
  playerNames: string[];
  isComputer: boolean[];
  computerLevels: (ComputerLevel | undefined)[]; // undefined for people
  hands: NewTile[][];
  scores: number[];
  drawPile: NewTile[];
  gameLog: String[];
  activePlayer: number;
  tilesDrawnThisTurn: number;
  consecutivePasses: number;
  lastPlay: Coordinate;
}

export type GameHistory = {
  startingDeck: NewTile[];
  actions: Action[]; 
}

export type Action = 
  | AddPlayerAction
  | InitialTileAction
  | PlayAction
  | DrawAction
  | PassAction
  | EndGameAction;

export type AddPlayerAction = {
  actionType: 'add-player';
  playerName: string;
  playerID: string; // the UUID we generate in App.tsx, or COMPUTER_ID
  computerLevel?: ComputerLevel; // only for computers
}

export type PlayAction = {
  actionType: 'play';
  playerIndex: number;
  tilePlayed: PlacedTile;
  coord: Coordinate;
}

export type DrawAction = {
  actionType: 'draw';
  playerIndex: number;
}

export type PassAction = {
  actionType: 'pass';
  playerIndex: number;
}

export type InitialTileAction = {
  actionType: 'init';
}

export type EndGameAction = {
  actionType: 'end';
}

export type ActionPusher = (action: Action) => void;

export interface Message {
  playerName: string;
  playerIndex: number;
  content: string;
}

export interface MessageHistory {
  messages: Message[];
}