import { useCallback, useEffect, useRef, useState } from 'react';
import {
  loadSave,
  markHintSeen,
  purchaseUpgrade,
  randomSeed,
  recordRun,
  runConfigFromUpgrades,
  runSummary,
  startRun,
  writeSave,
  type RunState,
  type SaveData,
  type UpgradeId,
} from './game';
import { devHook, seedFromUrl } from './ui/devHook';
import { GameScreen, type Speed } from './ui/GameScreen';
import { Home } from './ui/Home';
import { HowTo } from './ui/HowTo';
import { Research } from './ui/Research';
import { loadRun, storeRun } from './ui/runStorage';
import { Stats } from './ui/Stats';

type Screen = 'title' | 'game' | 'research' | 'stats' | 'help';

const urlSeed = seedFromUrl();
let runCount = 0;
const nextSeed = () => (urlSeed === null ? randomSeed() : (urlSeed + runCount++) >>> 0);

export default function App() {
  const [save, setSave] = useState<SaveData>(loadSave);
  const saveRef = useRef(save);
  const [screen, setScreen] = useState<Screen>('title');
  const [run, setRun] = useState<RunState | null>(loadRun);
  const [gameKey, setGameKey] = useState(0);
  const [speed, setSpeed] = useState<Speed>(1);

  const updateSave = useCallback((fn: (s: SaveData) => SaveData) => {
    const next = fn(saveRef.current);
    if (next === saveRef.current) return;
    saveRef.current = next;
    setSave(next);
    writeSave(next);
  }, []);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    devHook.save = () => saveRef.current;
  }, []);

  const newRun = useCallback(() => {
    const fresh = startRun(runConfigFromUpgrades(saveRef.current.upgrades), nextSeed());
    storeRun(fresh);
    setRun(fresh);
    setGameKey((k) => k + 1);
    setScreen('game');
  }, []);

  const onRunOver = useCallback(
    (finished: RunState) => {
      let earned = 0;
      updateSave((s) => {
        const r = recordRun(s, runSummary(finished));
        earned = r.rpEarned;
        return r.save;
      });
      return earned;
    },
    [updateSave],
  );

  const exitGame = useCallback(() => {
    setRun(loadRun());
    setScreen('title');
  }, []);

  const onHintSeen = useCallback((id: string) => updateSave((s) => markHintSeen(s, id)), [updateSave]);

  const play = () => {
    const stored = loadRun();
    if (stored) {
      setRun(stored);
      setGameKey((k) => k + 1);
      setScreen('game');
    } else newRun();
  };

  if (screen === 'game' && run) {
    return (
      <GameScreen
        key={gameKey}
        initialRun={run}
        save={save}
        speed={speed}
        onSpeed={setSpeed}
        onHintSeen={onHintSeen}
        onRunOver={onRunOver}
        onNewRun={newRun}
        onExit={exitGame}
      />
    );
  }
  const back = () => setScreen('title');
  if (screen === 'research') {
    return <Research save={save} runActive={run !== null} onBuy={(id: UpgradeId) => updateSave((s) => purchaseUpgrade(s, id))} onBack={back} />;
  }
  if (screen === 'stats') return <Stats save={save} onBack={back} />;
  if (screen === 'help') return <HowTo save={save} onBack={back} />;
  return <Home save={save} hasRun={run !== null} onPlay={play} onNavigate={setScreen} />;
}
