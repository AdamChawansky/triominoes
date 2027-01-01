import { ReactNode } from "react";
import { COMPUTER_LEVELS } from "../game/computer";
import { GameState } from "../game/types";
import './DisplayScores.css';
import activePlayerGIF from '../../public/active-player.gif'

export const playerColors = [
  'player-color-red',
  'player-color-blue',
  'player-color-green',
  'player-color-purple',
  'player-color-brown',
  'player-color-orange',
];

export function DisplayScores(props: { gameState: GameState, children?: ReactNode }) {
  // console.log(props.gameState);
  return (
    <div className="player-scores">
      {props.gameState.scores.map((score, index) => (
        <div
          key={index}
          className={`player-score-item ${props.gameState.activePlayer === index ? "active" : ""}`}
          data-tiles={props.gameState.hands[index].length}
        >
          <div className="player-score-details">
            <div className="player-active-box">
              {props.gameState.activePlayer === index && (
                <img src={activePlayerGIF} 
                alt="Active Player"
                className="active-player-gif" />
              )}
            </div>
            <div className={`player-name ${playerColors[index]}`}>
              {props.gameState.playerNames[index]}
              {props.gameState.computerLevels[index] && (
                <span className="player-level">
                  {COMPUTER_LEVELS.find(({ level }) => level === props.gameState.computerLevels[index])?.name}
                </span>
              )}
            </div>
            <div className="player-score">{score} points</div>
          </div>
        </div>
      ))}
      {props.children}
    </div>
  );
}