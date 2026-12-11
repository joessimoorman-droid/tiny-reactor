import { MAIN_CYCLES, type SaveData } from '../game';
import { City } from './City';
import { Icon } from './icons';
import { Reactor } from './Reactor';

interface HomeProps {
  save: SaveData;
  hasRun: boolean;
  onPlay: () => void;
  onNavigate: (screen: 'research' | 'stats' | 'help') => void;
}

const IDLE_SLOTS = [null, null, null, null, null, null];

export function Home({ save, hasRun, onPlay, onNavigate }: HomeProps) {
  // The title-screen skyline shows the furthest the player has grown the city.
  const cityStage = Math.max(4, Math.min(MAIN_CYCLES, save.stats.highestCycle));
  return (
    <div className="home">
      <City stage={cityStage} light={0.7} mood="idle" />
      <div className="home-reactor" aria-hidden="true">
        <Reactor intensity={0.42} slots={IDLE_SLOTS} pulse={0} mood="idle" />
      </div>
      <div className="home-menu">
        <h1 className="logo">
          <span>Tiny</span>
          <span>Reactor</span>
        </h1>
        <p className="tagline">
          One small reactor, one growing town. Meet its power demand for {MAIN_CYCLES} stages as the hamlet becomes a city.
        </p>
        <nav className="menu">
          <button type="button" className="btn primary big" onClick={onPlay} data-action="play" autoFocus>
            <Icon name="play" size={18} /> {hasRun ? 'Continue run' : 'Start run'}
          </button>
          <button type="button" className="btn" onClick={() => onNavigate('research')} data-action="research">
            Research <span className="rp-chip">{save.rp} RP</span>
          </button>
          <button type="button" className="btn" onClick={() => onNavigate('stats')} data-action="stats">
            Stats
          </button>
          <button type="button" className="btn" onClick={() => onNavigate('help')} data-action="help">
            How to play
          </button>
        </nav>
        {save.stats.totalRuns > 0 && (
          <p className="home-foot muted">
            {save.stats.totalRuns} runs · {save.stats.victories} victories · best stage {save.stats.highestCycle}
          </p>
        )}
      </div>
    </div>
  );
}
