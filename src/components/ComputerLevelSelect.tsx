import { COMPUTER_LEVELS } from '../game/computer';
import { ComputerLevel } from '../game/types';
import './ComputerLevelSelect.css';

export function ComputerLevelSelect(props: {
  level: ComputerLevel;
  onChange: (level: ComputerLevel) => void;
}) {
  return (
    <div className="computer-level-select">
      <label>
        Computer Level:{' '}
        <select
          value={props.level}
          onChange={(e) => props.onChange(e.target.value as ComputerLevel)}
        >
          {COMPUTER_LEVELS.map(({ level, name }) => (
            <option key={level} value={level}>{name}</option>
          ))}
        </select>
      </label>
      <div className="computer-level-description">
        {COMPUTER_LEVELS.find(({ level }) => level === props.level)?.description}
      </div>
    </div>
  );
}
