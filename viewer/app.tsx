import { Viewer } from './board/viewer';
import { useSystemScheme } from './board/use-system-scheme';

export function App() {
  useSystemScheme();
  return <Viewer />;
}
