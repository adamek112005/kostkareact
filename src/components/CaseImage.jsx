import { useState } from 'react';
import { buildVisualCubeUrl, renderOllSvg, renderPllSvg, renderF2lDiagramSvg } from '../domain/diagrams.js';

function CaseImage({ set, item, instant = false }) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  if (item.id === 'other') return <div className="case-image-placeholder" aria-label="Other cases">?</div>;
  if (set === 'F2L' && item.setup) {
    return <span role="img" aria-label={item.advanced ? `Advanced F2L ${item.name}` : `F2L ${item.id}`} dangerouslySetInnerHTML={{ __html: renderF2lDiagramSvg(item.id, 90, item) }} />;
  }
  const localOnly = failed || !item.algs.length || !navigator.onLine;
  const preview = () => {
    const svg = set === 'OLL' ? renderOllSvg(item.id, 90) : set === 'PLL' ? renderPllSvg(item.id, 90) : renderF2lDiagramSvg(item.id, 90, item);
    return <span role="img" aria-label={`${set} ${item.id}`} dangerouslySetInnerHTML={{ __html: svg }} />;
  };
  if (localOnly) return preview();
  const pending = instant && !loaded;
  return <>
    {pending && preview()}
    <img width="90" height="90" loading="lazy" decoding="async" src={buildVisualCubeUrl(set, item.diagramAlg || item.algs[0], 90, item.id)}
      style={pending ? { opacity:0, position:'absolute', inset:0 } : undefined} aria-hidden={pending}
      alt={`${set} ${item.id}`} onLoad={instant ? () => setLoaded(true) : undefined} onError={() => setFailed(true)} />
  </>;
}


export default CaseImage;
